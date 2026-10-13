import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { HttpError, errorHandler } from '../src/middleware/errors.js';

function appThrowing(err) {
  const app = express();
  app.get('/boom', () => {
    throw err;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('returns the status and message of an HttpError', async () => {
    const res = await request(appThrowing(new HttpError(400, 'bad'))).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'bad' });
  });

  it('returns 500 for a plain Error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(appThrowing(new Error('secret'))).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(createApp())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });
});
