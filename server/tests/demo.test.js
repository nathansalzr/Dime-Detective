import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { assertLocalHost, connectDemoDB } from '../scripts/demo.js';
import { demoData } from '../scripts/demoData.js';

describe('demo data', () => {
  it.each(['2026-12-01', '2026-12-15', '2027-01-31', '2027-02-28', '2028-02-29'])('on %s, nothing is dated after today', (today) => {
    const accounts = demoData(today);

    expect(accounts.map((a) => a.key)).toEqual(['full', 'new', 'empty']);
    for (const { transactions } of accounts) {
      for (const t of transactions) {
        expect(t.date <= today, `${t.note} on ${t.date}`).toBe(true);
        expect(Number.isInteger(t.amountCents) && t.amountCents > 0).toBe(true);
      }
    }
    expect(accounts[2].transactions).toEqual([]);
  });
});

describe('demo safety', () => {
  it.each(['mongodb://db.example.com:27017/', 'mongodb://localhost:27017/', 'mongodb+srv://127.0.0.1/', 'mongodb://127.0.0.1.example.com/'])(
    'refuses %s before connecting',
    async (uri) => {
      await expect(connectDemoDB(uri)).rejects.toThrow(/only uses/);
    },
  );

  it('only accepts 127.0.0.1', () => {
    expect(() => assertLocalHost('10.0.0.5')).toThrow();
    expect(() => assertLocalHost('127.0.0.1')).not.toThrow();
  });

  it('never loads the real settings', () => {
    const code = ['demo.js', 'demoData.js'].map((f) => readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8')).join('\n');
    expect(code).not.toMatch(/(from|import\() *'[^']*(config\/env|server\.js|dotenv)|loadEnv|env-file|process\.env/);
  });
});
