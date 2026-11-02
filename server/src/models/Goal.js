import mongoose from 'mongoose';

const contributionSchema = new mongoose.Schema(
  {
    amountCents: { type: Number, required: true, min: 1 },
    date: { type: Date, required: true },
  },
  { _id: true },
);

const goalSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    targetCents: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'targetCents must be an integer' },
    },
    savedCents: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isSafeInteger, message: 'savedCents must be an integer' },
    },
    deadline: { type: Date, required: true },
    contributions: { type: [contributionSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, { _id, name, targetCents, savedCents, deadline, contributions, createdAt }) => ({
        id: _id.toString(),
        name,
        targetCents,
        savedCents,
        deadline: deadline.toISOString().slice(0, 10),
        contributions: contributions.map(({ _id: contributionId, amountCents, date }) => ({
          id: contributionId.toString(),
          amountCents,
          date: date.toISOString().slice(0, 10),
        })),
        createdAt,
      }),
    },
  },
);

goalSchema.index({ userId: 1, deadline: 1, createdAt: -1 });

export default mongoose.model('Goal', goalSchema);