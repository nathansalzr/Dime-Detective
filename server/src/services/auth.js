import bcrypt from 'bcryptjs';
import User, { THEMES } from '../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { encryptField } from './fieldCrypto.js';
import { clearAttempts, countAttempt } from './loginAttempts.js';

// Each extra round doubles the hashing time. 12 takes a fraction of a second for
// one login but makes guessing millions of passwords from a stolen hash very slow.
const ROUNDS = 12;
// Long rather than complicated: a few words are easier to remember and harder to guess.
// Must match client/src/lib/passwords.js.
const MIN_PASSWORD_LENGTH = 15;
// bcrypt only uses the first 72 bytes of a password and ignores the rest
const MAX_PASSWORD_BYTES = 72;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export async function signup(body, { isLeakedPassword = neverLeaked } = {}) {
  const { name, email, password } = body ?? {};

  const validName = cleanName(name);
  const address = cleanEmail(email);
  if (!address) {
    throw new HttpError(400, 'email must be a valid email address');
  }
  checkNewPassword(password);
  await refuseLeaked(password, isLeakedPassword);

  try {
    return await User.create({
      name: validName,
      email: address,
      passwordHash: await bcrypt.hash(password, ROUNDS),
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
  const attempts = limits && address ? `login:${address}` : null;
  if (attempts) await countAttempt(attempts);
  const user = address ? await User.findByEmail(address) : null;

  const ok = await passwordMatches(typeof password === 'string' ? password : '', user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw invalidLogin();
  if (attempts) await clearAttempts(attempts);
  return user;
}

// Is the password this user was just checked with still the one on the account?
export async function isCurrentPassword(user) {
  return (await User.exists({ _id: user._id, passwordHash: user.passwordHash })) !== null;
}

export function findUser(userId) {
  return User.findById(userId);
}

// US-10 Settings: change the name and/or the theme. Only these two fields are read from
// the body, so a request can't sneak in an email or passwordHash change.
export async function updateProfile(userId, body) {
  const changes = {};
  if (body?.name !== undefined) changes.nameEncrypted = encryptField(cleanName(body.name), `${userId}:name`);
  if (body?.theme !== undefined) {
    if (!THEMES.includes(body.theme)) throw new HttpError(400, `theme must be one of: ${THEMES.join(', ')}`);
    changes.theme = body.theme;
  }
  if (Object.keys(changes).length === 0) throw new HttpError(400, 'Send a name or a theme to update');

  return User.findByIdAndUpdate(userId, { $set: changes }, { returnDocument: 'after', runValidators: true });
}

// US-10 Settings: change the password. The current password is checked first, so someone
// at a logged-in computer that was left unlocked can't lock the owner out. A wrong one is
// a 400, not a 401: 401 means "your session ended" in this API, and the client sends the
// user to the login page on a 401 from this route. A typo shouldn't log anyone out.
export async function changePassword(userId, body, { limits = true, isLeakedPassword = neverLeaked } = {}) {
  const { currentPassword, newPassword } = body ?? {};
  if (typeof currentPassword !== 'string' || currentPassword === '') throw new HttpError(400, 'Enter your current password');
  checkNewPassword(newPassword);

  const attempts = `password:${userId}`;
  if (limits) await countAttempt(attempts);
  const user = await User.findById(userId);
  const incorrect = new HttpError(400, 'Current password is incorrect');
  if (!user || !(await passwordMatches(currentPassword, user.passwordHash))) throw incorrect;
  if (limits) await clearAttempts(attempts);
  await refuseLeaked(newPassword, isLeakedPassword);

  // Only if the password is still the one checked above: of two changes at once, one wins.
  const passwordHash = await bcrypt.hash(newPassword, ROUNDS);
  const changed = await User.findOneAndUpdate(
    { _id: user._id, passwordHash: user.passwordHash },
    { $set: { passwordHash } },
    { returnDocument: 'after' },
  );
  if (!changed) throw incorrect;
  return changed;
}
