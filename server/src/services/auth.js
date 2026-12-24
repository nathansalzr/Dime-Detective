import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import User, { ONBOARDING_STAGES, THEMES } from '../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { alreadyRegisteredEmail, passwordChangedEmail, resetEmail, signupEmail, verifyEmail as verifyEmailText } from './email.js';
import { clearEmailCount, countEmail } from './emailLimit.js';
import { encryptField } from './fieldCrypto.js';
import { clearAttempts, countAttempt } from './loginAttempts.js';
import { createToken, deleteTokens, findToken, useToken } from './tokens.js';

// Each extra round doubles the hashing time. 12 takes a fraction of a second for
// one login but makes guessing millions of passwords from a stolen hash very slow.
const ROUNDS = 12;
// Long rather than complicated: a few words are easier to remember and harder to guess.
// Must match client/src/lib/passwords.js.
const MIN_PASSWORD_LENGTH = 15;
// bcrypt only uses the first 72 bytes of a password and ignores the rest
const MAX_PASSWORD_BYTES = 72;
// Also refuses the characters of forms like `a<dana@example.com>`. Those reach the same inbox
// as the plain address, so they would get around the limits and make a second account.
const EMAIL = /^[^\s@<>()[\]\\,;:"\p{Cc}]+@[^\s@<>()[\]\\,;:"\p{Cc}]+\.[^\s@<>()[\]\\,;:"\p{Cc}]+$/u;

// Compared against when the email doesn't exist, so a wrong email takes as long
// as a wrong password and response times don't reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('no-such-user', ROUNDS);

const INVALID_LOGIN = 'Invalid email or password';

// Only plain strings get through, so an object like { "$gt": "" } can never
// reach a database query.
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanEmail(value) {
  const email = text(value).toLowerCase();
  // Length first: the pattern is very slow on a huge value, which would freeze the server.
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

// Fails closed: if the check itself throws (corrupt hash, bad input), the answer
// is "no match", so an error can never let someone in.
async function passwordMatches(password, hash) {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

// Shared by sign-up and Settings, so a name or password can't be changed to something
// sign-up would have refused.
function cleanName(value) {
  const name = text(value);
  if (name.length === 0 || name.length > 50) throw new HttpError(400, 'name is required (max 50 characters)');
  return name;
}

function checkNewPassword(password) {
  if (typeof password !== 'string' || [...password].length < MIN_PASSWORD_LENGTH || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    throw new HttpError(400, 'password must be 15 to 72 characters');
  }
}

async function refuseLeaked(password, isLeakedPassword) {
  if (await isLeakedPassword(password)) {
    throw new HttpError(400, 'This password has appeared in a data leak. Choose a different one.');
  }
}

const neverLeaked = async () => false;
const noSessions = async () => {};

const loginKey = (email) => `login:${email}`;
const badLink = () => new HttpError(400, 'This link has expired or was already used. Ask for a new one.');

// Compares hashes, which always have the same length, so the time taken says nothing about
// how much of a guess was right.
function sameText(a, b) {
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

// Signing up, step 1: the email. Nothing here may depend on whether the address already
// has an account; that is only looked up after the answer, in sendSignupLink.
export async function checkSignupRequest(body, { inviteCode, limits = true } = {}) {
  if (inviteCode && !sameText(text(body?.inviteCode), inviteCode)) {
    throw new HttpError(403, "That invite code isn't right");
  }
  const email = cleanEmail(body?.email);
  if (!email) throw new HttpError(400, 'email must be a valid email address');
  if (limits) await countEmail('signup', email);
  return email;
}

export async function sendSignupLink(email, { sendEmail, siteUrl }) {
  const message = (await User.findByEmail(email))
    ? alreadyRegisteredEmail(siteUrl)
    : signupEmail(siteUrl, await createToken('signup', { email }));
  await sendEmail({ to: email, ...message });
}

// Step 2, from the link: the name and password. Everything that can be refused is checked
// before the link is used up.
export async function finishSignup(body, { isLeakedPassword = neverLeaked } = {}) {
  const { token, name, password } = body ?? {};
  if (!(await findToken('signup', token))) throw badLink();
  const validName = cleanName(name);
  checkNewPassword(password);
  await refuseLeaked(password, isLeakedPassword);

  const link = await useToken('signup', token);
  if (!link) throw badLink();
  return addUser({ name: validName, email: link.email, password, onboarding: ONBOARDING_STAGES[0] });
}

// Saves an account whose email is known to be real. Also used by the demo.
export async function addUser({ name, email, password, onboarding }) {
  try {
    return await User.create({
      name,
      email,
      emailVerifiedAt: new Date(),
      passwordHash: await bcrypt.hash(password, ROUNDS),
      onboarding,
    });
  } catch (err) {
    // 11000 is MongoDB's duplicate-key error from the unique email index
    if (err.code === 11000) {
      throw new HttpError(409, 'An account with this email already exists');
    }
    throw err;
  }
}

export const invalidLogin = () => new HttpError(401, INVALID_LOGIN);

export async function login(body, { limits = true } = {}) {
  const { email, password } = body ?? {};
  const address = cleanEmail(email);
  // Counted before looking for the account, so an email without one gets the same answers.
  const attempts = limits && address ? loginKey(address) : null;
  if (attempts) await countAttempt(attempts);
  const user = address ? await User.findByEmail(address) : null;

  const ok = await passwordMatches(typeof password === 'string' ? password : '', user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw invalidLogin();
  if (attempts) await clearAttempts(attempts);
  return user;
}

// For an account from before emails were verified. Called after a right password.
export async function sendVerifyLink(user, { sendEmail, siteUrl, limits = true }) {
  try {
    if (limits) await countEmail('verify', user.email);
  } catch (err) {
    if (err.status === 429) return; // a link was sent just now
    throw err;
  }
  const token = await createToken('verify', { email: user.email, userId: user._id });
  await sendEmail({ to: user.email, ...verifyEmailText(siteUrl, token) });
}

export async function verifyEmail(body) {
  const link = await useToken('verify', body?.token);
  if (!link) throw badLink();
  await User.updateOne({ _id: link.userId }, { $set: { emailVerifiedAt: new Date() } });
}

// Forgot password, step 1. As at sign-up, whether there is an account is only looked up
// after the answer, in sendResetLink.
export async function checkResetRequest(body, { limits = true } = {}) {
  const email = cleanEmail(body?.email);
  if (!email) throw new HttpError(400, 'email must be a valid email address');
  if (limits) await countEmail('reset', email);
  return email;
}

export async function sendResetLink(email, { sendEmail, siteUrl }) {
  const user = await User.findByEmail(email);
  if (!user) return;
  await sendEmail({ to: email, ...resetEmail(siteUrl, await createToken('reset', { email, userId: user._id })) });
}

// Call after a new password is saved. The password has changed whatever happens here, so a
// failure is only logged.
async function tidyUp(user, endSessions, ...more) {
  const { email } = user;
  const results = await Promise.allSettled([
    endSessions(user.id), // again, for a session opened since the first time
    deleteTokens('reset', email), // a link asked for earlier must not undo this
    clearEmailCount('reset', email), // so nobody can stop the owner from asking for a new one
    ...more,
  ]);
  for (const { reason } of results) if (reason) console.error('After a password change:', reason.message);
}

// Step 2, from the link. The link was sent to the address, so it also proves the email.
//
// Everyone is logged out before anything changes. If that fails, the old password and the
// link still work and the person can try again. The other way round, a failure would leave
// an intruder logged in after the owner had changed the password.
export async function resetPassword(body, { isLeakedPassword = neverLeaked, endSessions = noSessions } = {}) {
  const { token, password } = body ?? {};
  const found = await findToken('reset', token);
  if (!found) throw badLink();
  checkNewPassword(password);
  await refuseLeaked(password, isLeakedPassword);
  const passwordHash = await bcrypt.hash(password, ROUNDS);
  await endSessions(String(found.userId));

  const link = await useToken('reset', token);
  if (!link) throw badLink();
  const user = await User.findByIdAndUpdate(
    link.userId,
    { $set: { passwordHash, emailVerifiedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!user) throw badLink();
  await tidyUp(user, endSessions, clearAttempts(loginKey(link.email)));
  return user;
}

export async function sendPasswordChanged(user, { sendEmail, siteUrl }) {
  await sendEmail({ to: user.email, ...passwordChangedEmail(siteUrl) });
}

// Is the password this user was just checked with still the one on the account?
export async function isCurrentPassword(user) {
  return (await User.exists({ _id: user._id, passwordHash: user.passwordHash })) !== null;
}

export function findUser(userId) {
  return User.findById(userId);
}

// US-10 Settings: change the name and/or the theme. The first-run guide also saves how far
// it got here. Only these fields are read from the body, so a request can't sneak in an email or passwordHash change.
export async function updateProfile(userId, body) {
  const changes = {};
  if (body?.name !== undefined) changes.nameEncrypted = encryptField(cleanName(body.name), `${userId}:name`);
  if (body?.theme !== undefined) {
    if (!THEMES.includes(body.theme)) throw new HttpError(400, `theme must be one of: ${THEMES.join(', ')}`);
    changes.theme = body.theme;
  }
  if (body?.onboarding !== undefined) {
    if (!ONBOARDING_STAGES.includes(body.onboarding)) throw new HttpError(400, `onboarding must be one of: ${ONBOARDING_STAGES.join(', ')}`);
    changes.onboarding = body.onboarding;
  }
  if (Object.keys(changes).length === 0) throw new HttpError(400, 'Send a name, a theme or an onboarding stage to update');

  return User.findByIdAndUpdate(userId, { $set: changes }, { returnDocument: 'after', runValidators: true });
}

// Asks for the password again before something serious, in case someone else is at a
// computer that was left logged in. A wrong one is a 400, not a 401: 401 means "your session
// ended" in this API, and the client then goes to the login page. A typo shouldn't log
// anyone out.
export async function checkOwnPassword(userId, password, { limits = true, missing, incorrect }) {
  if (typeof password !== 'string' || password === '') throw new HttpError(400, missing);
  const attempts = `password:${userId}`;
  if (limits) await countAttempt(attempts);
  const user = await User.findById(userId);
  if (!user || !(await passwordMatches(password, user.passwordHash))) throw new HttpError(400, incorrect);
  if (limits) await clearAttempts(attempts);
  return user;
}

// US-10 Settings: change the password.
export async function changePassword(
  userId,
  body,
  { limits = true, isLeakedPassword = neverLeaked, endSessions = noSessions } = {},
) {
  const { currentPassword, newPassword } = body ?? {};
  const missing = 'Enter your current password';
  const incorrect = 'Current password is incorrect';
  if (typeof currentPassword !== 'string' || currentPassword === '') throw new HttpError(400, missing);
  checkNewPassword(newPassword);
  const user = await checkOwnPassword(userId, currentPassword, { limits, missing, incorrect });
  await refuseLeaked(newPassword, isLeakedPassword);

  // Only if the password is still the one checked above: of two changes at once, one wins.
  // Logs everyone out first, for the reason given at resetPassword.
  const passwordHash = await bcrypt.hash(newPassword, ROUNDS);
  await endSessions(userId);
  const changed = await User.findOneAndUpdate(
    { _id: user._id, passwordHash: user.passwordHash },
    { $set: { passwordHash } },
    { returnDocument: 'after' },
  );
  if (!changed) throw new HttpError(400, incorrect);
  await tidyUp(changed, endSessions);
  return changed;
}
