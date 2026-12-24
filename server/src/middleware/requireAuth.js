import { SESSION_MAX_AGE_MS } from '../config/session.js';
import { HttpError } from './errors.js';

// Put in front of any route that needs a logged-in user. Controllers then read the
// user only from req.session.userId, never from the body or query (IDOR).
export function requireAuth(req, res, next) {
  const notLoggedIn = new HttpError(401, 'Not logged in');
  if (!req.session?.userId) return next(notLoggedIn);

  // A session without a start is from before this rule, and counts as too old.
  const age = Date.now() - (req.session.startedAt ?? 0);
  if (age > SESSION_MAX_AGE_MS) return req.session.destroy((err) => next(err ?? notLoggedIn));
  next();
}
