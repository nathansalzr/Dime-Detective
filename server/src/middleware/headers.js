import helmet from 'helmet';
import { BOT_CHECK_ORIGIN } from '../services/botCheck.js';

// Tells the browser what this site may do. The policy only allows files from this address,
// so a script that somehow got into a page could neither load nor send data elsewhere.
// The one exception is the bot check, which is a script and a frame from Cloudflare.
// Built pages have no inline scripts or styles; if one is ever added, it will be blocked.
export function securityHeaders({ production, botCheck }) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: botCheck ? ["'self'", BOT_CHECK_ORIGIN] : ["'self'"],
        frameSrc: [botCheck ? BOT_CHECK_ORIGIN : "'none'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"], // no other site can show the app inside its own page
      },
    },
    xFrameOptions: { action: 'deny' }, // the same rule for old browsers
    // "Only ever use HTTPS here", remembered for a year. Never sent in development, which
    // runs on plain HTTP. Other subdomains are left to decide for themselves.
    strictTransportSecurity: production ? { maxAge: 31_536_000, includeSubDomains: false } : false,
  });
}

// Answers from the API are personal, so nothing between here and the page may keep a copy.
export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}
