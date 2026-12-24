import mongoose from 'mongoose';
import AuthToken from '../models/AuthToken.js';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { checkOwnPassword } from './auth.js';
import { accountDeletedEmail } from './email.js';
import { emailLookup } from './fieldCrypto.js';

// Every model with a userId, so a model that is added later is included by itself.
async function deleteRecords(userId, lookup) {
  const owned = Object.values(mongoose.models).filter((Model) => Model.schema.path('userId'));
  const results = await Promise.allSettled([
    ...owned.map((Model) => Model.deleteMany({ userId })),
    AuthToken.deleteMany({ emailLookup: lookup }), // a sign-up link has only the address
  ]);
  const failed = results.find((result) => result.reason);
  if (failed) throw failed.reason;
}

const TRIES = 3;

// Again, for a login or a request that was still running. The account is gone either way, so
// a failure here is only logged.
async function lastRound(userId, lookup, endSessions) {
  for (let i = 1; i <= TRIES; i += 1) {
    const results = await Promise.allSettled([endSessions(userId), deleteRecords(userId, lookup)]);
    const failed = results.find((result) => result.reason);
    if (!failed) return;
    console.error(`After deleting an account (try ${i} of ${TRIES}):`, failed.reason.message);
  }
}

// Deletes the account and everything in it. The user goes last: after a failure halfway,
// the person can log in and try again. Returns the address, to say goodbye.
export async function deleteAccount(userId, body, { limits, endSessions }) {
  // The page may be an old tab, and this browser logged in as someone else since.
  if (body?.userId !== undefined && body.userId !== userId) {
    throw new HttpError(400, 'This browser is now logged in to another account. Reload the page.');
  }
  const user = await checkOwnPassword(userId, body?.password, {
    limits,
    missing: 'Enter your password',
    incorrect: 'Password is incorrect',
  });
  const { email } = user;
  const lookup = emailLookup(email);

  await endSessions(userId);
  await deleteRecords(userId, lookup);
  await User.deleteOne({ _id: userId });
  await lastRound(userId, lookup, endSessions);
  return email;
}

export async function sendAccountDeleted(email, { sendEmail, contactEmail }) {
  await sendEmail({ to: email, ...accountDeletedEmail(contactEmail) });
}
