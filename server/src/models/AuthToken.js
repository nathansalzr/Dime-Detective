import mongoose from 'mongoose';

// One link that was sent by email (services/tokens.js). The _id is a hash of the secret
// part, so a copy of the database holds no working links.
const authTokenSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  kind: { type: String, required: true, enum: ['signup', 'verify', 'reset'] },
  emailLookup: { type: String, required: true }, // to replace older links for the same address
  emailEncrypted: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId }, // not for a sign-up: there is no account yet
  expiresAt: { type: Date, required: true },
});

authTokenSchema.index({ emailLookup: 1, kind: 1 });
// MongoDB deletes expired links, but up to a minute or more late, so expiry is also checked.
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('AuthToken', authTokenSchema);
