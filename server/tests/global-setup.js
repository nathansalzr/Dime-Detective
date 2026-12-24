import { MongoMemoryServer } from 'mongodb-memory-server';

// Runs once before all test files. The first run downloads a MongoDB program, and the
// files run in parallel: if they all try to download it at once, some of them fail.
export default async function setup() {
  const mongod = await MongoMemoryServer.create();
  await mongod.stop();
}
