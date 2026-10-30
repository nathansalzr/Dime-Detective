// Entry point: load env → connect to MongoDB → start listening.
// Anything with side effects (DB, cron jobs, listen) starts here, not in app.js.
import MongoStore from 'connect-mongo';
import { loadEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

async function main() {
  const env = loadEnv();
  const connection = await connectDB(env.mongodbUri);

  // Sessions live in a "sessions" collection, reusing the Mongoose connection.
  // MongoDB deletes each one automatically when it expires.
  const sessionStore = MongoStore.create({ client: connection.getClient() });

  const app = createApp({
    sessionSecret: env.sessionSecret,
    sessionStore,
    secureCookies: env.nodeEnv === 'production',
  });
  app.listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
