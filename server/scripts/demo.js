// Runs the app on made-up data in a throwaway in-memory database:
//   node server/scripts/demo.js           starts the API on http://127.0.0.1:5055
//   node server/scripts/demo.js --check   checks the findings on fixed dates, then exits (CI)
//
// It never imports config/env.js, never reads server/.env, and stops if the database it is
// connected to is not on this computer (127.0.0.1).
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Bill from '../src/models/Bill.js';
import Budget from '../src/models/Budget.js';
import Goal from '../src/models/Goal.js';
import Transaction from '../src/models/Transaction.js';
import { demoData } from './demoData.js';

const HOST = '127.0.0.1';
const PORT = 5055;

const KINDS = ['bill-upcoming', 'category-high', 'unusual-charge', 'possible-duplicate', 'recurring-price-up', 'recurring-untracked'];
const CHECKS = [
  { today: '2026-12-01', forecast: true },
  { today: '2026-12-15', forecast: true },
  // the last day of a month has no forecast, by design
  { today: '2027-01-31', forecast: false },
  { today: '2027-02-28', forecast: false },
];

// Throws unless the address is this computer's. Called before connecting and again after.
export function assertLocalHost(host) {
  if (host !== HOST) throw new Error(`The demo only uses a database on ${HOST}, not ${host}`);
}

export async function connectDemoDB(uri) {
  const { protocol, hostname } = new URL(uri);
  if (protocol !== 'mongodb:') throw new Error(`The demo only uses a mongodb:// address on ${HOST}`);
  assertLocalHost(hostname);
  await mongoose.connect(uri);
  assertLocalHost(mongoose.connection.host);
}

async function seed(userId, { transactions, bills, goals, budgets }) {
  const own = (rows) => rows.map((row) => ({ ...row, userId }));
  await Promise.all([
    Transaction.insertMany(own(transactions)),
    Bill.insertMany(own(bills)),
    Goal.insertMany(own(goals)),
    Budget.insertMany(own(budgets)),
  ]);
}

async function serve() {
  const { createApp } = await import('../src/app.js');
  const { createSessionStore } = await import('../src/config/session.js');
  const { addUser } = await import('../src/services/auth.js');
  const { useKeys } = await import('../src/services/fieldCrypto.js');
  useKeys({ fieldKey: randomBytes(32), lookupKey: randomBytes(32) });

  const accounts = demoData(new Date().toISOString().slice(0, 10));
  for (const account of accounts) {
    const user = await addUser(account);
    await seed(user.id, account);
  }

  const app = createApp({
    sessionSecret: randomBytes(32).toString('hex'),
    sessionStore: createSessionStore(mongoose.connection.getClient()),
    siteUrl: 'http://127.0.0.1:5273',
  });
  const server = app.listen(PORT, HOST);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  console.log(`Demo API on http://${HOST}:${PORT} (made-up data, gone when you stop it)\n`);
  for (const { email, password, about } of accounts) console.log(`  ${email.padEnd(16)} ${password}   ${about}`);
  console.log('\nNow start the pages:  cd client && npx vite --config vite.demo.config.js');
  console.log('Then open             http://127.0.0.1:5273   (not localhost)');
  return server;
}

// Lists what is wrong for one date, or nothing if it is all fine.
function problems({ full, empty }, expected) {
  const found = [];
  const kinds = new Set(full.findings.map((f) => f.kind));
  for (const kind of KINDS) if (!kinds.has(kind)) found.push(`full account has no ${kind}`);
  for (const { id, evidence, confidence } of full.findings) {
    if (!evidence?.length) found.push(`${id} has no evidence`);
    if (!confidence?.level) found.push(`${id} has no confidence level`);
  }
  if (Boolean(full.forecast) !== expected.forecast) found.push(`forecast should be ${expected.forecast ? 'present' : 'null'}`);
  if (empty.findings.length > 0) found.push(`empty account has ${empty.findings.length} findings`);
  if (empty.forecast) found.push('empty account has a forecast');
  return found;
}

async function check() {
  const { getFindings } = await import('../src/services/caseFiles/index.js');
  let failed = false;
  for (const expected of CHECKS) {
    const { today } = expected;
    await mongoose.connection.dropDatabase();
    const result = {};
    for (const account of demoData(today)) {
      const userId = new mongoose.Types.ObjectId().toString();
      await seed(userId, account);
      result[account.key] = await getFindings(userId, { month: today.slice(0, 7) }, { today });
    }
    const wrong = problems(result, expected);
    console.log(`${today}: ${wrong.length === 0 ? `ok, ${result.full.findings.length} findings` : `FAILED\n  ${wrong.join('\n  ')}`}`);
    if (wrong.length > 0) failed = true;
  }
  if (failed) process.exitCode = 1;
}

async function main() {
  const mongod = await MongoMemoryServer.create({ instance: { ip: HOST } });
  const stop = async () => {
    await mongoose.disconnect();
    await mongod.stop();
  };
  try {
    await connectDemoDB(mongod.getUri());
    if (process.argv.includes('--check')) {
      await check();
      await stop();
      return;
    }
    const server = await serve();
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => {
        server.close();
        server.closeAllConnections();
        stop().finally(() => process.exit(0));
      });
    }
  } catch (err) {
    await stop();
    throw err;
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error('Demo failed:', err.message);
    process.exit(1);
  });
}
