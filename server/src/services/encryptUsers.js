import User from '../models/User.js';
import { decryptField, emailLookup, encryptField } from './fieldCrypto.js';

// Accounts from before names and emails were encrypted have plain `name` and `email`
// fields. This uses the raw collection, because the User model doesn't know those any more.
const OLD_INDEX = 'email_1';
const NAMESPACE_NOT_FOUND = 26; // no users collection yet

const WRONG_KEYS = 'FIELD_KEY and LOOKUP_KEY are not the ones this database was saved with.';
const isFilled = (value) => typeof value === 'string' && value.trim() !== '';

async function hasOldIndex() {
  try {
    return (await User.collection.indexes()).some((index) => index.name === OLD_INDEX);
  } catch (err) {
    if (err.code === NAMESPACE_NOT_FOUND) return false;
    throw err;
  }
}

function isReadable(user) {
  try {
    decryptField(user.nameEncrypted, `${user._id}:name`);
    return emailLookup(decryptField(user.emailEncrypted, `${user._id}:email`)) === user.emailLookup;
  } catch {
    return false;
  }
}

// Sorts every account without changing any. Problems name an account only by its id.
//   old         still completely plain
//   renamed     encrypted, but an old copy of the app has since saved a plain name
//   unreadable  encrypted, but not with these keys, or damaged
//   problems    what has to be fixed by hand before anything can be encrypted
async function inspect() {
  const result = { old: [], renamed: [], unreadable: [], problems: [], encrypted: 0 };
  const seen = new Map();

  for await (const user of User.collection.find({}, { projection: { passwordHash: 0 } })) {
    const isEncrypted = user.emailLookup !== undefined;
    if (isEncrypted) {
      result.encrypted += 1;
      if (!isReadable(user)) result.unreadable.push(user._id);
      if (isFilled(user.name)) result.renamed.push(user);
    } else if (isFilled(user.name) && isFilled(user.email)) {
      result.old.push(user);
    } else {
      result.problems.push(`${user._id} has no name or no email`);
      continue;
    }

    const lookup = isEncrypted ? user.emailLookup : emailLookup(user.email);
    if (seen.has(lookup)) result.problems.push(`${user._id} has the same email as ${seen.get(lookup)}`);
    seen.set(lookup, user._id);
  }
  return result;
}

const allUnreadable = ({ unreadable, encrypted }) => encrypted > 0 && unreadable.length === encrypted;

function encrypted(text, owner) {
  const stored = encryptField(text, owner);
  if (decryptField(stored, owner) !== text) throw new Error('Encrypting an account failed its check. That account was not changed.');
  return stored;
}

// Encrypts the old accounts (scripts/encrypt-users.js). Without `apply` it only counts them.
// It looks at every account first and refuses if any would go wrong. Each account changes
// in one step, so stopping halfway or running it twice does no harm.
export async function encryptUsers({ apply = false } = {}) {
  const found = await inspect();
  if (allUnreadable(found)) throw new Error(WRONG_KEYS);
  const problems = [...found.unreadable.map((id) => `${id} can't be read with these keys`), ...found.problems];
  if (problems.length > 0) throw new Error(`Nothing was changed. Fix these accounts first:\n  ${problems.join('\n  ')}`);

  const total = found.old.length + found.renamed.length;
  if (!apply) return { found: total, converted: 0 };

  // First, because an encrypted account has no `email`, and to this index two of those are
  // duplicates. It would also refuse the second new sign-up afterwards.
  if (await hasOldIndex()) await User.collection.dropIndex(OLD_INDEX);

  let converted = 0;
  for (const { _id, name, email } of found.old) {
    const result = await User.collection.updateOne(
      { _id, name, email },
      {
        $set: {
          nameEncrypted: encrypted(name, `${_id}:name`),
          emailEncrypted: encrypted(email, `${_id}:email`),
          emailLookup: emailLookup(email),
        },
        $unset: { name: '', email: '' },
      },
    );
    converted += result.modifiedCount;
  }
  for (const { _id, name } of found.renamed) {
    const result = await User.collection.updateOne(
      { _id, name },
      { $set: { nameEncrypted: encrypted(name, `${_id}:name`) }, $unset: { name: '' } },
    );
    converted += result.modifiedCount;
  }

  await User.createIndexes();
  return { found: total, converted };
}

// Called before the server starts. Starting anyway would lock people out, or let someone
// sign up again with an email that already has an account.
export async function checkUsers() {
  const found = await inspect();
  if (allUnreadable(found)) throw new Error(WRONG_KEYS);
  if (found.old.length + found.renamed.length + found.problems.length > 0 || (await hasOldIndex())) {
    throw new Error(
      'This database has accounts with names or emails that are not encrypted. ' +
        'Run "npm run encrypt-users -w server" to see what to do. It changes nothing by itself.',
    );
  }
  // One damaged record shouldn't close the site for everyone else.
  if (found.unreadable.length > 0) console.warn(`Accounts that can't be decrypted: ${found.unreadable.join(', ')}`);

  await User.createIndexes(); // one account per email depends on it
}
