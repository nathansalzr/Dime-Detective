import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { useKeys } from '../src/services/fieldCrypto.js';

let mongod;

export async function connectTestDB() {
  useKeys({ fieldKey: randomBytes(32), lookupKey: randomBytes(32) });
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}

export async function clearTestDB() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export async function closeTestDB() {
  await mongoose.disconnect();
  await mongod.stop();
}
