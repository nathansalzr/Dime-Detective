import mongoose from 'mongoose';
import { FREQUENCIES } from '../services/recurrence.js';

const billSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'amountCents must be an integer' },
    },
    // The next time this bill is due. Paying moves it forward one cycle, so a bill
    // never gets "finished", it just keeps rolling (US-7 is recurring bills only).
    dueDate: { type: Date, required: true },
    // The day of the month a monthly bill is really due (1-31). dueDate alone can't
    // hold it: a bill due the 31st is moved to Feb 28 for February, and without this
    // it would stay on the 28th forever. Internal only, not sent to the client.
    dueDay: { type: Number, min: 1, max: 31 },
    frequency: { type: String, enum: FREQUENCIES, required: true },
    // Set when the bill is paid, so the UI can show when it was last paid.
    lastPaidDate: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, { _id, name, amountCents, dueDate, frequency, lastPaidDate }) => ({
        id: _id.toString(),
        name,
        amountCents,
        dueDate: dueDate.toISOString().slice(0, 10),
        frequency,
        lastPaidDate: lastPaidDate ? lastPaidDate.toISOString().slice(0, 10) : null,
      }),
    },
  },
);

billSchema.index({ userId: 1, dueDate: 1 });

export default mongoose.model('Bill', billSchema);
