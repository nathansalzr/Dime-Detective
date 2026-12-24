import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

// Encrypts names and emails before they reach the database, so a copy of the database alone
// doesn't show them. The keys come from the settings (config/env.js), never the database.
const VERSION = 'v1.'; // in front of every value, so the method or key can change later
const IV_BYTES = 12;
const TAG_BYTES = 16;

let keys;

// server.js calls this once at the start. Without it, everything below throws.
export function useKeys({ fieldKey, lookupKey }) {
  keys = { fieldKey, lookupKey };
}

// AES-256-GCM: random, so the same name looks different every time, and it notices any
// change. `owner` says which record and field the value belongs to. It isn't stored, but
// decrypting needs the same one, so a value can't be moved to another user's record.
export function encryptField(text, owner) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keys.fieldKey, iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(owner));
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return VERSION + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function decryptField(stored, owner) {
  try {
    if (!stored.startsWith(VERSION)) throw new Error('unknown version');
    const bytes = Buffer.from(stored.slice(VERSION.length), 'base64url');
    const iv = bytes.subarray(0, IV_BYTES);
    const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', keys.fieldKey, iv, { authTagLength: TAG_BYTES })
      .setAAD(Buffer.from(owner))
      .setAuthTag(tag);
    return decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES), undefined, 'utf8') + decipher.final('utf8');
  } catch {
    throw new Error('Could not decrypt a stored value'); // the reason could contain the value
  }
}

// A fingerprint that is always the same for the same text, to find a record without storing
// the text. It needs the key: a plain hash could be checked against a list of known emails.
export const keyedHash = (text) => createHmac('sha256', keys.lookupKey).update(text).digest('hex');

export const emailLookup = (email) => keyedHash(`email:${email.trim().toLowerCase()}`);
