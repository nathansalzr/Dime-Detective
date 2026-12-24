import { HttpError } from './errors.js';

const READS = ['GET', 'HEAD', 'OPTIONS'];

// Refuses a change that another site's page sent with the user's cookie. The cookie's
// SameSite=Lax already stops most of these; this also covers sibling subdomains. Browsers
// add Origin to every such request. One without it isn't from a page, so it's let through.
export function sameOrigin(origin) {
  return (req, res, next) => {
    const from = req.get('Origin');
    if (from !== undefined && from !== origin && !READS.includes(req.method)) {
      return next(new HttpError(403, 'This request came from another site'));
    }
    next();
  };
}
