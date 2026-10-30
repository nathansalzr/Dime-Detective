import session from 'express-session';

export const SESSION_COOKIE = 'dd.sid';
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Builds the session middleware. server.js passes a MongoDB store so logins survive
// a restart; tests leave it out and get express-session's in-memory store.
export function sessionMiddleware({ secret, store, secure = false }) {
  return session({
    name: SESSION_COOKIE,
    secret, // signs the cookie so a tampered session id is rejected
    store,
    resave: false, // don't rewrite unchanged sessions on every request
    saveUninitialized: false, // no cookie until someone actually logs in
    cookie: {
      httpOnly: true, // page JavaScript can't read it, so an XSS bug can't steal it
      sameSite: 'lax', // not sent on cross-site form posts (CSRF protection)
      secure, // HTTPS only in production
      maxAge: ONE_WEEK_MS,
    },
  });
}
