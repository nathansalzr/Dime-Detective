// Entry point: load env → connect to MongoDB → start listening.
// Anything with side effects (DB, listen) starts here, not in app.js.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import MongoStore from 'connect-mongo';
import { loadEnv } from './config/env.js';
import { startOptions } from './config/start.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { stopServer } from './shutdown.js';

const CLIENT_DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

async function main() {
  const env = loadEnv();
  const options = startOptions(env, CLIENT_DIST);
  if (options.app.clientDir && !existsSync(join(options.app.clientDir, 'index.html'))) {
    throw new Error('No built client in client/dist. Run "npm run build" first.');
  }
  const connection = await connectDB(env.mongodbUri);

  // Sessions live in a "sessions" collection, reusing the Mongoose connection.
  // MongoDB deletes each one automatically when it expires.
  const sessionStore = MongoStore.create({ client: connection.getClient() });

  const app = createApp({ ...options.app, sessionStore });
  const server = app.listen({ port: env.port, host: options.host }, (err) => {
    if (err) {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    }
    console.log(`API listening on port ${env.port} (${env.nodeEnv})`);
  });

  // The host sends SIGTERM before it replaces this copy; Ctrl+C sends SIGINT.
  // A second signal changes nothing: the first one is already stopping the server.
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      stopServer(server, disconnectDB).then(
        () => process.exit(0),
        (err) => {
          console.error('Failed to stop cleanly:', err.message);
          process.exit(1);
        },
      );
    });
  }
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
