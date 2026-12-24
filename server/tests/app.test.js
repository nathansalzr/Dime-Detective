import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { testApp } from './helpers.js';

const app = testApp();

describe('GET /api/health', () => {
  it('returns 200 with status ok', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('unknown routes', () => {
  it('return a JSON 404 with an error message', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });
});

describe('GET /api/contact', () => {
  it.each(['help@example.com', undefined])('says who to write to (%s)', async (contactEmail) => {
    const res = await request(testApp({ contactEmail })).get('/api/contact');
    expect(res.body).toEqual({ email: contactEmail ?? null });
  });
});
