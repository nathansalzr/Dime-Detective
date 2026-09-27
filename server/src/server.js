// Entry point: load env → connect to MongoDB → start listening.
// Anything with side effects (DB, cron jobs, listen) starts here, not in app.js.
import { loadEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

async function main() {
  const env = loadEnv();
  await connectDB(env.mongodbUri);

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
