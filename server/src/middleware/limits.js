import { isIP } from 'node:net';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { tooManyAttempts } from '../services/waits.js';

const MINUTE_MS = 60_000;

// Where a request came from. On a host every connection comes from its proxy, which puts
// the visitor's address in X-Real-IP. Nothing sets that header in development, so there it
// could be made up. One home gets a whole block of IPv6 addresses, so a block counts as one.
function visitorAddress(req, production, onMissing) {
  const forwarded = production ? req.get('X-Real-IP') : undefined;
  if (production && !isIP(forwarded ?? '')) onMissing();
  return ipKeyGenerator(isIP(forwarded ?? '') ? forwarded : (req.socket.remoteAddress ?? ''));
}

// Allows so many requests from one address in so many minutes. The count is kept in memory,
// so it only works while a single copy of the server is running.
function addressLimit({ production, max, minutes }) {
  let warned = false;
  const warnOnce = () => {
    if (!warned) console.warn('No visitor address in X-Real-IP, so visitors share one limit on logins.');
    warned = true;
  };
  return rateLimit({
    windowMs: minutes * MINUTE_MS,
    limit: max,
    standardHeaders: false,
    legacyHeaders: false,
    skip: (req) => req.method !== 'POST',
    keyGenerator: (req) => visitorAddress(req, production, warnOnce),
    handler: (req, res, next) => next(tooManyAttempts(req.rateLimit.resetTime - Date.now())),
  });
}

// Everything that checks a password or a link. It stops one password from being tried on
// many accounts, which the limit per account can't see.
export const credentialLimit = ({ production }) => addressLimit({ production, max: 20, minutes: 15 });

// Asking for an email, whichever address it is for.
export const emailRequestLimit = ({ production }) => addressLimit({ production, max: 10, minutes: 60 });
