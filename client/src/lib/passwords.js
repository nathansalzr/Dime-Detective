// The rule for a new password, for sign-up and Settings. The server checks it again and has
// the final say (server/src/services/auth.js). bcrypt reads at most 72 bytes.
export const PASSWORD_HINT = '15 to 72 characters. A few random words work well.';

export function isGoodLength(password) {
  return [...password].length >= 15 && new TextEncoder().encode(password).length <= 72;
}
