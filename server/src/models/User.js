import mongoose from 'mongoose';
import { decryptField, emailLookup, encryptField } from '../services/fieldCrypto.js';

// The color themes the app offers. Must match the ids in client/src/lib/themes.js
// (a test checks this), so an account can only ever store a theme that exists.
export const THEMES = ['detective', 'light-modern', 'dark-modern', 'monokai', 'solarized-light', 'dracula'];

// Where a new account is in the first-run guide: the setup step or the tour that comes next.
// Must match client/src/lib/onboarding.js (a test checks this).
export const ONBOARDING_STAGES = ['look', 'transaction', 'budget', 'bill', 'goal', 'tour', 'done'];

const userSchema = new mongoose.Schema(
  {
    // The database only gets these encrypted. Code uses `name` and `email` (below).
    nameEncrypted: { type: String, required: true },
    emailEncrypted: { type: String, required: true },
    // Finds an account by its email. unique builds a MongoDB index, so two accounts can't
    // share an email even if two sign-ups arrive at the same moment.
    emailLookup: { type: String, required: true, unique: true },
    // Set once the owner has opened a link sent to the address. No login without it.
    emailVerifiedAt: { type: Date },
    passwordHash: { type: String, required: true },
    // US-10: the theme picked in Settings, so it follows the user to any browser.
    // Not set until they pick one; then the browser's own choice is used.
    theme: { type: String, enum: THEMES },
    // Set at sign-up. Accounts from before the guide don't have it, which counts as done.
    onboarding: { type: String, enum: ONBOARDING_STAGES },
  },
  {
    timestamps: true,
    toJSON: {
      // only these fields ever leave the server; passwordHash never does
      transform: ({ id, name, email, theme, onboarding }) => ({ id, name, email, theme: theme ?? null, onboarding: onboarding ?? 'done' }),
    },
  },
);

// Reads and writes like normal fields, but can't be used in a query: use findByEmail.
// services/auth.js cleans the values and checks their length first.
userSchema
  .virtual('name')
  .get(function () {
    return decryptField(this.nameEncrypted, `${this._id}:name`);
  })
  .set(function (name) {
    this.nameEncrypted = encryptField(name, `${this._id}:name`);
  });

userSchema
  .virtual('email')
  .get(function () {
    return decryptField(this.emailEncrypted, `${this._id}:email`);
  })
  .set(function (email) {
    this.emailEncrypted = encryptField(email, `${this._id}:email`);
    this.emailLookup = emailLookup(email);
  });

userSchema.statics.findByEmail = function (email) {
  return this.findOne({ emailLookup: emailLookup(email) });
};

export default mongoose.model('User', userSchema);
