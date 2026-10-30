import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'amountCents must be an integer' },
    },
    type: { type: String, enum: ['income', 'expense'], required: true },
    category: { type: String, required: true, trim: true, maxlength: 50 },
    date: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    // Set by the client once per add. A retried or double-sent request carries the
    // same id, so it can't create a second copy (see the unique index below).
    requestId: { type: String },
  },
  {
    timestamps: true,
    toJSON: {
      // YYYY-MM-DD so the browser can't shift the day by timezone
      transform: (doc, { _id, amountCents, type, category, date, note, createdAt }) => ({
        id: _id.toString(),
        amountCents,
        type,
        category,
        date: date.toISOString().slice(0, 10),
        note,
        createdAt,
      }),
    },
  },
);

transactionSchema.index({ userId: 1, date: -1, createdAt: -1 });
// One transaction per user per requestId. Only enforced when a requestId exists,
// so older transactions without one don't collide with each other.
transactionSchema.index(
  { userId: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } },
);

export default mongoose.model('Transaction', transactionSchema);
