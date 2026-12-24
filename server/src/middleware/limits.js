import { isIP } from 'node:net';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { tooManyAttempts } from '../services/loginAttempts.js';

const WINDOW_MS = 15 * 60_000;
const MAX_TRIES = 20;

// Where a request came from. On a host every connection comes from its proxy, which puts
// the visitor's address in X-Real-IP. Nothing sets that header in development, so there it
// could be made up. One home gets a whole block of IPv6 addresses, so a block counts as one.
function visitorAddress(req, production, onMissing) {
  const forwarded = production ? req.get('X-Real-IP') : undefined;
  if (production && !isIP(forwarded ?? '')) onMissing();
  return ipKeyGenerator(isIP(forwarded ?? '') ? forwarded : (req.socket.remoteAddress ?? ''));
}

// At most 20 logins and sign-ups from one address in 15 minutes. It stops one password
// from being tried on many accounts, which the limit per account can't see. The count is
// kept in memory, so it only works while a single copy of the server is running.
export function addressLimit({ production }) {
  let warned = false;
  const warnOnce = () => {
    if (!warned) console.warn('No visitor address in X-Real-IP, so visitors share one limit on logins.');
    warned = true;
  };
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: MAX_TRIES,
    standardHeaders: false,
    legacyHeaders: false,
    skip: (req) => req.method !== 'POST',
    keyGenerator: (req) => visitorAddress(req, production, warnOnce),
    handler: (req, res, next) => next(tooManyAttempts(req.rateLimit.resetTime - Date.now())),
  });
}
