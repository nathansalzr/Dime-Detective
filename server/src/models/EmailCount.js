import mongoose from 'mongoose';

// How many links were sent to one address today (services/emailLimit.js). The _id is a
// keyed hash, so no email is stored here.
const emailCountSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  nextAt: { type: Date, required: true },
  dayEnds: { type: Date, required: true },
});

emailCountSchema.index({ dayEnds: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('EmailCount', emailCountSchema);
