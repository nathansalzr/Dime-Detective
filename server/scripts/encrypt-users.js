// Encrypts the names and emails of accounts saved before the app did that itself.
// Without --apply it only says what it would do.
import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { encryptUsers } from '../src/services/encryptUsers.js';
import { useKeys } from '../src/services/fieldCrypto.js';

const BEFORE_APPLYING = `Nothing was changed. Before you encrypt them:
  1. Check with everyone who shares this database. They need the same FIELD_KEY and
     LOOKUP_KEY, and an older copy of the app won't work with it any more.
  2. Save both keys in a password manager. Without FIELD_KEY, names and emails are lost.
  3. Stop every running copy of the server.
  4. Back up the database. The backup has readable names and emails, so keep it private
     and delete it once everything works.
Then run:  npm run encrypt-users -w server -- --apply`;

const apply = process.argv.includes('--apply');

try {
  const env = loadEnv();
  useKeys(env);
  await mongoose.connect(env.mongodbUri, { autoIndex: false });
  console.log(`Database: ${mongoose.connection.name} on ${mongoose.connection.host}`);
  const { found, converted } = await encryptUsers({ apply });
  console.log(`Accounts to encrypt: ${found}`);
  if (apply) console.log(`Encrypted: ${converted}`);
  else if (found > 0) console.log(BEFORE_APPLYING);
} catch (err) {
  console.error('Failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
