import { describe, it, expect } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { startOptions } from '../src/config/start.js';

// Settings that would be unsafe on a public site stop the server from starting.
describe('loadEnv in production', () => {
  const good = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://x',
    SESSION_SECRET: 'a'.repeat(32),
    FIELD_KEY: 'a'.repeat(64),
    LOOKUP_KEY: 'b'.repeat(64),
    CLIENT_ORIGIN: 'https://dime.example',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'Dime Detective <hello@mail.dime.example>',
    CONTACT_EMAIL: 'help@dime.example',
    TURNSTILE_SITE_KEY: '0x4AAAsite',
    TURNSTILE_SECRET_KEY: '0x4AAAsecret',
  };

  it('is off unless NODE_ENV says so', () => {
    expect(loadEnv({ ...good, NODE_ENV: undefined }).production).toBe(false);
  });

  it('accepts complete settings', () => {
    expect(loadEnv(good)).toMatchObject({ production: true, clientOrigin: 'https://dime.example' });
  });

  it.each(['RESEND_API_KEY', 'EMAIL_FROM', 'CONTACT_EMAIL', 'TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'])('refuses to start without %s', (name) => {
    expect(() => loadEnv({ ...good, [name]: '' })).toThrow(name);
    expect(loadEnv({ ...good, [name]: '', NODE_ENV: 'development', RESEND_API_KEY: '', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '' }).production).toBe(false);
  });

  it.each([
    ['RESEND_API_KEY', '  '],
    ['RESEND_API_KEY', 're_se\ncret'],
    ['EMAIL_FROM', ' '],
    ['EMAIL_FROM', 'Dime Detective'],
    ['CONTACT_EMAIL', 'Dime Detective'],
    ['CONTACT_EMAIL', 'Dime Detective <help@dime.example>'],
  ])('refuses %s as %j, without printing it', (name, value) => {
    const start = () => loadEnv({ ...good, [name]: value });
    expect(start).toThrow(name);
    expect(start).not.toThrow(/cret/);
  });

  it.each([
    ['TURNSTILE_SITE_KEY', '1x00000000000000000000AA'],
    ['TURNSTILE_SECRET_KEY', '1x0000000000000000000000000000000AA'],
  ])('refuses the public test value of %s, which lets every bot through', (name, value) => {
    expect(() => loadEnv({ ...good, [name]: value })).toThrow(name);
    expect(loadEnv({ ...good, [name]: value, NODE_ENV: 'development' }).production).toBe(false);
  });

  it('reads the origin the way a browser sends it', () => {
    expect(loadEnv({ ...good, CLIENT_ORIGIN: 'https://Dime.example/' }).clientOrigin).toBe('https://dime.example');
  });

  it('refuses a short session secret without printing it', () => {
    let message = '';
    try {
      loadEnv({ ...good, SESSION_SECRET: 'too-short-value' });
    } catch (err) {
      message = err.message;
    }
    expect(message).toMatch(/SESSION_SECRET.*32/);
    expect(message).not.toContain('too-short-value');
  });

  it.each([undefined, '', 'http://dime.example', 'dime.example', 'https://dime.example/app'])(
    'refuses %s as CLIENT_ORIGIN',
    (value) => {
      expect(() => loadEnv({ ...good, CLIENT_ORIGIN: value })).toThrow(/CLIENT_ORIGIN/);
    },
  );
});

describe('loadEnv, anywhere', () => {
  const base = { MONGODB_URI: 'mongodb://x', SESSION_SECRET: 's', FIELD_KEY: 'a'.repeat(64), LOOKUP_KEY: 'b'.repeat(64) };

  it.each(['Production', 'prod', 'production '])('refuses NODE_ENV "%s" instead of quietly running as development', (value) => {
    expect(() => loadEnv({ ...base, NODE_ENV: value })).toThrow(/NODE_ENV/);
  });

  it.each(['abc', '-1', '0', '80.5', '99999'])('refuses PORT %s', (value) => {
    expect(() => loadEnv({ ...base, PORT: value })).toThrow(/PORT/);
  });

  it('reads the encryption keys as 32 bytes each', () => {
    const env = loadEnv(base);
    expect(env.fieldKey).toEqual(Buffer.alloc(32, 0xaa));
    expect(env.lookupKey).toEqual(Buffer.alloc(32, 0xbb));
  });

  it.each(['too-short-value', 'z'.repeat(64), 'a'.repeat(63)])('refuses the key %s without printing it', (value) => {
    for (const name of ['FIELD_KEY', 'LOOKUP_KEY']) {
      let message = '';
      try {
        loadEnv({ ...base, [name]: value });
      } catch (err) {
        message = err.message;
      }
      expect(message).toContain(name);
      expect(message).not.toContain(value);
    }
  });

  it('refuses one key used for both', () => {
    expect(() => loadEnv({ ...base, LOOKUP_KEY: base.FIELD_KEY.toUpperCase() })).toThrow(/different/);
  });

  it('starts links in emails with a clean address in development', () => {
    expect(loadEnv({ ...base, CLIENT_ORIGIN: 'http://localhost:5173/' }).clientOrigin).toBe('http://localhost:5173');
    expect(loadEnv({ ...base, CLIENT_ORIGIN: '' }).clientOrigin).toBe('http://localhost:5173');
  });

  it('takes both bot check keys or neither', () => {
    expect(loadEnv(base).turnstile).toBeUndefined();
    expect(loadEnv({ ...base, TURNSTILE_SITE_KEY: ' a ', TURNSTILE_SECRET_KEY: 'b' }).turnstile).toEqual({ siteKey: 'a', secretKey: 'b' });
    expect(() => loadEnv({ ...base, TURNSTILE_SITE_KEY: 'a' })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() => loadEnv({ ...base, TURNSTILE_SECRET_KEY: 'b' })).toThrow(/TURNSTILE_SITE_KEY/);
  });

  it('treats empty values as not set', () => {
    expect(loadEnv({ ...base, NODE_ENV: '', PORT: '' })).toMatchObject({ nodeEnv: 'development', port: 5000 });
  });
});

describe('startOptions', () => {
  const env = { sessionSecret: 'secret', clientOrigin: 'https://dime.example', contactEmail: 'help@dime.example' };
  const always = { sessionSecret: 'secret', siteUrl: 'https://dime.example', contactEmail: 'help@dime.example' };

  it('turns every protection on in production, and listens for the host', () => {
    expect(startOptions({ ...env, production: true }, '/dist')).toEqual({
      host: undefined,
      app: { ...always, production: true, clientOrigin: 'https://dime.example', clientDir: '/dist' },
    });
  });

  it('listens only on this computer in development, and leaves the pages to Vite', () => {
    expect(startOptions({ ...env, production: false }, '/dist')).toEqual({
      host: 'localhost',
      app: { ...always, production: false, clientOrigin: undefined, clientDir: undefined },
    });
  });
});
