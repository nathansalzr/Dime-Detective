import mongoose from 'mongoose';

const goalSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    targetCents: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'targetCents must be an integer' },
    },
    deadline: { type: Date, required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, { _id, name, targetCents, deadline, createdAt }) => ({
        id: _id.toString(),
        name,
        targetCents,
        deadline: deadline.toISOString().slice(0, 10),
        createdAt,
      }),
    },
  },
);

// One goal per user and name, ignoring capital letters, so a category matches one goal.
goalSchema.index({ userId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export default mongoose.model('Goal', goalSchema);
