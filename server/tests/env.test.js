import { describe, it, expect } from 'vitest';
import { loadEnv } from '../src/config/env.js';

describe('loadEnv', () => {
  it('throws and names every missing required variable', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI, SESSION_SECRET/);
  });

  it('fills in defaults for optional variables', () => {
    const env = loadEnv({ MONGODB_URI: 'mongodb://x', SESSION_SECRET: 's' });

    expect(env.port).toBe(5000);
    expect(env.nodeEnv).toBe('development');
  });
});
