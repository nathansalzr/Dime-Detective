import { createHash, randomBytes } from 'node:crypto';
import AuthToken from '../models/AuthToken.js';
import { dropIfOwnerGone } from './ownerCheck.js';
import { decryptField, emailLookup, encryptField } from './fieldCrypto.js';

const HOUR_MS = 60 * 60 * 1000;
const LIFETIME_MS = { signup: 24 * HOUR_MS, verify: 24 * HOUR_MS, reset: HOUR_MS / 2 };

// A plain hash is enough here: the token is random, so there is nothing to guess.
const hash = (token) => createHash('sha256').update(token).digest('hex');
const owner = (id) => `${id}:email`;

export const deleteTokens = (kind, email) => AuthToken.deleteMany({ kind, emailLookup: emailLookup(email) });

// Makes the secret part of a link. Older links of the same kind for that address stop working.
export async function createToken(kind, { email, userId }) {
  const token = randomBytes(32).toString('base64url');
  const _id = hash(token);
  await deleteTokens(kind, email);
  await AuthToken.create({
    _id,
    kind,
    userId,
    emailLookup: emailLookup(email),
    emailEncrypted: encryptField(email, owner(_id)),
    expiresAt: new Date(Date.now() + LIFETIME_MS[kind]),
  });
  if (userId) await dropIfOwnerGone(AuthToken, { _id, userId });
  return token;
}

const valid = (kind, token) => ({ _id: hash(token), kind, expiresAt: { $gt: new Date() } });
const read = (found) => found && { userId: found.userId, email: decryptField(found.emailEncrypted, owner(found._id)) };

// Is the link good? It can still be used afterwards.
export async function findToken(kind, token) {
  return typeof token === 'string' ? read(await AuthToken.findOne(valid(kind, token))) : null;
}

// Uses the link up. Finding and deleting is one step, so it works once even if two
// requests arrive together.
export async function useToken(kind, token) {
  return typeof token === 'string' ? read(await AuthToken.findOneAndDelete(valid(kind, token))) : null;
}
