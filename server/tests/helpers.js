import request from 'supertest';
import { createApp } from '../src/app.js';

// The app every test uses: a fixed test secret and the default in-memory session store.
export const testApp = () => createApp({ sessionSecret: 'test-secret' });

let count = 0;

// Signs up a new user through the real API and returns a Supertest agent that keeps
// the session cookie (like a browser would), plus the user from the response.
export async function signedInAgent(app, overrides = {}) {
  count += 1;
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/signup')
    .send({ name: 'Test User', email: `user${count}@example.com`, password: 'correct horse', ...overrides });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user };
}
