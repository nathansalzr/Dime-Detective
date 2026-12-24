import session from 'express-session';
import MongoStore from 'connect-mongo';

export const SESSION_COOKIE = 'dd.sid';
const DAY_MS = 24 * 60 * 60 * 1000;
const ONE_WEEK_MS = 7 * DAY_MS;
// However often it is used, a session ends this long after the login that started it.
export const SESSION_MAX_AGE_MS = 30 * DAY_MS;

// Keeps sessions in MongoDB, in a "sessions" collection. MongoDB deletes each one when it
// expires. `client` is the connection Mongoose already has.
export function createSessionStore(client) {
  const store = MongoStore.create({
    client,
    stringify: false, // stored as fields, not text, so endAll can find them by user
    // sessions from before that change are still text
    unserialize: (saved) => (typeof saved === 'string' ? JSON.parse(saved) : saved),
  });
  // Logs a user out everywhere.
  store.endAll = (userId) => client.db().collection('sessions').deleteMany({ 'session.userId': userId });
  // A page may still be loading when its session is deleted. That's not an error.
  const touch = store.touch.bind(store);
  store.touch = (sid, session, done = () => {}) =>
    touch(sid, session, (err) => done(err?.message === 'Unable to find the session to touch' ? null : err));
  return store;
}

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
