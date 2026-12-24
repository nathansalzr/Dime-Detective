import mongoose from 'mongoose';

// Wrong passwords in a row for one account (services/loginAttempts.js). The _id is a keyed
// hash, so no email is stored here.
const loginAttemptSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  fails: { type: Number, required: true },
  waitUntil: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
});

// MongoDB forgets the count a day after the last try.
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('LoginAttempt', loginAttemptSchema);
