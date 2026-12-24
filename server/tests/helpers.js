import request from 'supertest';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { createToken } from '../src/services/tokens.js';

// The app most tests use: a fixed test secret, the default in-memory session store, and no
// limits on attempts, because tests log in far more often than a person. loginLimits.test.js
// turns the limits on.
export const testApp = (options) => createApp({ sessionSecret: 'test-secret', limits: false, sendEmail: async () => {}, ...options });

// Makes an account the way a person does after opening the link in their email. The email
// itself is skipped: signup.test.js covers that part.
export async function signUp(app, { email, ...rest }, { agent = request(app), headers = {} } = {}) {
  const token = await createToken('signup', { email: email.trim().toLowerCase() });
  return agent.post('/api/auth/signup/finish').set(headers).send({ token, ...rest });
}

let count = 0;

// Signs up a new user through the real API and returns a Supertest agent that keeps
// the session cookie (like a browser would), plus the user from the response.
export async function signedInAgent(app, overrides = {}) {
  count += 1;
  const agent = request.agent(app);
  const account = { name: 'Test User', email: `user${count}@example.com`, password: 'correct horse battery', ...overrides };
  const res = await signUp(app, account, { agent });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user };
}

// What createApp insists on when it runs as a hosted site.
export const productionParts = () => ({
  sessionStore: Object.assign(new session.MemoryStore(), { endAll: async () => {} }),
  isLeakedPassword: async () => false,
  sendEmail: async () => {},
  inviteCode: 'test invite code',
});
