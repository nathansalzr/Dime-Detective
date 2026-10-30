import { HttpError } from './errors.js';

// Put in front of any route that needs a logged-in user. Controllers then read the
// user only from req.session.userId, never from the body or query (IDOR).
export function requireAuth(req, res, next) {
  if (!req.session?.userId) {
    return next(new HttpError(401, 'Not logged in'));
  }
  next();
}
