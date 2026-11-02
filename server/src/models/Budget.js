import mongoose from 'mongoose';

const budgetSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    category: { type: String, required: true, trim: true, maxlength: 50 },
    limitCents: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'limitCents must be an integer' },
    },
    // The month this limit applies to, YYYY-MM. Spent is never stored: it is
    // computed from the month's expense transactions so it can't drift out of sync.
    period: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, { _id, category, limitCents, period }) => ({ id: _id.toString(), category, limitCents, period }),
    },
  },
);

// One budget per user, category and month. Case-insensitive, so "Food" and "food"
// can't both exist (transactions use free-text categories).
budgetSchema.index({ userId: 1, category: 1, period: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export default mongoose.model('Budget', budgetSchema);
