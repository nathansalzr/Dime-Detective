import { SESSION_COOKIE } from '../config/session.js';
import { HttpError } from '../middleware/errors.js';
import * as service from '../services/auth.js';
import { inBackground } from '../services/background.js';
import { deleteAccount, sendAccountDeleted } from '../services/deleteAccount.js';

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

// What the service needs to log a user out everywhere. The in-memory store some tests use
// doesn't have endAll.
const withSessions = (req) => ({ ...req.app.locals, endSessions: async (userId) => req.sessionStore.endAll?.(userId) });

// Emails are sent after the answer. The time an answer takes would otherwise show whether
// an address has an account, and nobody should have to wait for the email service.

export async function startSignup(req, res) {
  const email = await service.checkSignupRequest(req.body, req.app.locals);
  res.status(202).json({ message: 'Check your email' });
  inBackground(() => service.sendSignupLink(email, req.app.locals));
}

export async function finishSignup(req, res) {
  const user = await service.finishSignup(req.body, req.app.locals);
  await startSession(req, user);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const user = await service.login(req.body, req.app.locals);
  if (!user.emailVerifiedAt) {
    res.status(403).json({ error: 'Verify your email first. Check your inbox for a link.' });
    inBackground(() => service.sendVerifyLink(user, req.app.locals));
    return;
  }
  await startSessionIfCurrent(req, user, service.invalidLogin());
  res.json({ user });
}

export async function verifyEmail(req, res) {
  await service.verifyEmail(req.body);
  res.status(204).end();
}

export async function forgotPassword(req, res) {
  const email = await service.checkResetRequest(req.body, req.app.locals);
  res.status(202).json({ message: 'Check your email' });
  inBackground(() => service.sendResetLink(email, req.app.locals));
}

// Logs out every browser and opens no session here: the person logs in as usual.
export async function resetPassword(req, res) {
  const user = await service.resetPassword(req.body, withSessions(req));
  res.status(204).end();
  inBackground(() => service.sendPasswordChanged(user, req.app.locals));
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
  const user = await service.changePassword(req.session.userId, req.body, withSessions(req));
  const notLoggedIn = new HttpError(401, 'Not logged in');
  if (!user.emailVerifiedAt) {
    await destroy(req); // a session from before emails were verified: log in again to get a link
    throw notLoggedIn;
  }
  await startSessionIfCurrent(req, user, notLoggedIn);
  res.status(204).end();
}

export async function deleteMe(req, res) {
  const email = await deleteAccount(req.session.userId, req.body, withSessions(req));
  // its record is gone already, so a failure here doesn't matter
  await destroy(req).catch((err) => console.error('After deleting an account:', err.message));
  res.clearCookie(SESSION_COOKIE);
  res.status(204).end();
  inBackground(() => sendAccountDeleted(email, req.app.locals));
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
