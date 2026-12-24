import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptField, emailLookup, encryptField, useKeys } from '../src/services/fieldCrypto.js';

const newKeys = () => ({ fieldKey: randomBytes(32), lookupKey: randomBytes(32) });
beforeEach(() => useKeys(newKeys()));
afterEach(() => useKeys(newKeys()));

describe('encryptField and decryptField', () => {
  it.each(['Dana', 'Zoë 🔍', 'dana@example.com'])('gives back %s', (text) => {
    const stored = encryptField(text, 'user1:name');
    expect(stored).toMatch(/^v1\.[\w-]+$/);
    expect(stored).not.toContain(text);
    expect(decryptField(stored, 'user1:name')).toBe(text);
  });

  it('encrypts the same name differently every time', () => {
    expect(encryptField('Dana', 'a')).not.toBe(encryptField('Dana', 'a'));
  });

  it('refuses a value that was changed, anywhere in it', () => {
    const stored = encryptField('Dana', 'a');
    const bytes = Buffer.from(stored.slice(3), 'base64url');
    for (let i = 0; i < bytes.length; i += 1) {
      const changed = Buffer.from(bytes);
      changed[i] ^= 1;
      expect(() => decryptField(`v1.${changed.toString('base64url')}`, 'a')).toThrow();
    }
  });

  it("refuses a value copied from another user's record or another field", () => {
    const stored = encryptField('Dana', 'user1:name');
    expect(() => decryptField(stored, 'user2:name')).toThrow();
    expect(() => decryptField(stored, 'user1:email')).toThrow();
  });

  it('refuses a value encrypted with another key', () => {
    const stored = encryptField('Dana', 'a');
    useKeys(newKeys());
    expect(() => decryptField(stored, 'a')).toThrow();
  });

  it.each(['Dana', 'v2.abcd', 'v1.', 'v1.abcd', undefined])('refuses %s without repeating it', (stored) => {
    expect(() => decryptField(stored, 'a')).toThrow('Could not decrypt a stored value');
  });
});

describe('emailLookup', () => {
  it('is the same for the same email, however it is written', () => {
    expect(emailLookup(' Dana@Example.com ')).toBe(emailLookup('dana@example.com'));
    expect(emailLookup('dana@example.com')).not.toBe(emailLookup('sam@example.com'));
  });

  it('depends on the key, so nobody without it can check a guessed email', () => {
    const before = emailLookup('dana@example.com');
    useKeys(newKeys());
    expect(emailLookup('dana@example.com')).not.toBe(before);
  });
});
