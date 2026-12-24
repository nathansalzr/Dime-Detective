import { SESSION_COOKIE } from '../config/session.js';
import { HttpError } from '../middleware/errors.js';
import * as service from '../services/auth.js';

// express-session uses callbacks; these wrap them so the controller can await.
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((err) => (err ? reject(err) : resolve())));
const destroy = (req) => new Promise((resolve, reject) => req.session.destroy((err) => (err ? reject(err) : resolve())));

// A brand-new session id on every login stops session fixation: an id someone
// planted in the browser before login is thrown away, not upgraded.
async function startSession(req, user) {
  await regenerate(req);
  req.session.userId = user.id;
  req.session.startedAt = Date.now(); // requireAuth ends it 30 days from here
}

// For a session that a password opened. The password may have been changed since it was
// checked, and that change has already logged everyone out, so it would miss this session.
// Save first, then look again: whichever comes last, the old password gets nothing.
async function startSessionIfCurrent(req, user, error) {
  await startSession(req, user);
  await save(req);
  if (await service.isCurrentPassword(user)) return;
  await destroy(req);
  throw error;
}

export async function signup(req, res) {
  const user = await service.signup(req.body, req.app.locals);
  await startSession(req, user);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const user = await service.login(req.body, req.app.locals);
  await startSessionIfCurrent(req, user, service.invalidLogin());
  res.json({ user });
}

export async function logout(req, res) {
  await destroy(req);
  res.clearCookie(SESSION_COOKIE);
  res.status(204).end();
}

export async function updateMe(req, res) {
  const user = await service.updateProfile(req.session.userId, req.body);
  if (!user) return res.status(401).json({ error: 'Not logged in' }); // account deleted mid-session
  res.json({ user });
}

// A password change logs out every browser, in case someone else was using the old
// password. This one gets a new session, like at login, so the user stays logged in here.
export async function changePassword(req, res) {
  const user = await service.changePassword(req.session.userId, req.body, req.app.locals);
  await req.sessionStore.endAll?.(user.id); // the in-memory store some tests use doesn't have it
  await startSessionIfCurrent(req, user, new HttpError(401, 'Not logged in'));
  res.status(204).end();
}

export async function me(req, res) {
  const user = await service.findUser(req.session.userId);
  if (!user) {
    // the account was deleted while this session was still open
    await destroy(req);
    res.clearCookie(SESSION_COOKIE);
    return res.status(401).json({ error: 'Not logged in' });
  }
  res.json({ user });
}
