import mongoose from 'mongoose';

export async function connectDB(uri) {
  // Nothing is created yet: checkUsers may still refuse this database, and a new index could
  // get in the way of an older copy of the app that uses it.
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  console.log(`MongoDB connected (${mongoose.connection.name})`);
  return mongoose.connection;
}

// The indexes in the models. Called once the database is accepted.
export async function createIndexes() {
  for (const model of Object.values(mongoose.models)) {
    await model.createIndexes().catch((err) => console.error(`Could not create an index for ${model.modelName}: ${err.codeName ?? err.name}`));
  }
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
