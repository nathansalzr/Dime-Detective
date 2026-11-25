import { SESSION_COOKIE } from '../config/session.js';
import * as service from '../services/auth.js';

// express-session uses callbacks; these wrap them so the controller can await.
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
const destroy = (req) => new Promise((resolve, reject) => req.session.destroy((err) => (err ? reject(err) : resolve())));

// A brand-new session id on every login stops session fixation: an id someone
// planted in the browser before login is thrown away, not upgraded.
async function startSession(req, user) {
  await regenerate(req);
  req.session.userId = user.id;
}

export async function signup(req, res) {
  const user = await service.signup(req.body);
  await startSession(req, user);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const user = await service.login(req.body);
  await startSession(req, user);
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

// After a password change the session gets a new id (like at login), so a session id
// that leaked before the change is no longer valid. The user stays logged in here.
export async function changePassword(req, res) {
  const userId = req.session.userId;
  await service.changePassword(userId, req.body);
  await regenerate(req);
  req.session.userId = userId;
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
