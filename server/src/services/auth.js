import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';

// Each extra round doubles the hashing time. 12 takes a fraction of a second for
// one login but makes guessing millions of passwords from a stolen hash very slow.
const ROUNDS = 12;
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
  return EMAIL.test(email) && email.length <= 254 ? email : null;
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

export async function signup(body) {
  const { name, email, password } = body ?? {};

  const cleanName = text(name);
  if (cleanName.length === 0 || cleanName.length > 50) {
    throw new HttpError(400, 'name is required (max 50 characters)');
  }
  const address = cleanEmail(email);
  if (!address) {
    throw new HttpError(400, 'email must be a valid email address');
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    throw new HttpError(400, 'password must be 8 to 72 characters');
  }

  try {
    return await User.create({
      name: cleanName,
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

export async function login(body) {
  const { email, password } = body ?? {};
  const address = cleanEmail(email);
  const user = address ? await User.findOne({ email: address }) : null;

  const ok = await passwordMatches(typeof password === 'string' ? password : '', user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    throw new HttpError(401, INVALID_LOGIN);
  }
  return user;
}

export function findUser(userId) {
  return User.findById(userId);
}
