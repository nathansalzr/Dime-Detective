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

export default mongoose.model('Transaction', transactionSchema);
