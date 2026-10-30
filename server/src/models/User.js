import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // unique builds a MongoDB index, so two accounts can't share an email even if
    // two sign-ups arrive at the same moment
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
  },
  {
    timestamps: true,
    toJSON: {
      // only these fields ever leave the server; passwordHash never does
      transform: (doc, { _id, name, email }) => ({ id: _id.toString(), name, email }),
    },
  },
);

export default mongoose.model('User', userSchema);
