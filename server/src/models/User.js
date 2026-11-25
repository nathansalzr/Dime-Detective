import mongoose from 'mongoose';

// The color themes the app offers. Must match the ids in client/src/lib/themes.js
// (a test checks this), so an account can only ever store a theme that exists.
export const THEMES = ['detective', 'light-modern', 'dark-modern', 'monokai', 'solarized-light', 'dracula'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // unique builds a MongoDB index, so two accounts can't share an email even if
    // two sign-ups arrive at the same moment
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
    // US-10: the theme picked in Settings, so it follows the user to any browser.
    // Not set until they pick one; then the browser's own choice is used.
    theme: { type: String, enum: THEMES },
  },
  {
    timestamps: true,
    toJSON: {
      // only these fields ever leave the server; passwordHash never does
      transform: (doc, { _id, name, email, theme }) => ({ id: _id.toString(), name, email, theme: theme ?? null }),
    },
  },
);

export default mongoose.model('User', userSchema);
