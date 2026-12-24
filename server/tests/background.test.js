import { expect, it, vi } from 'vitest';
import { inBackground, jobsDone } from '../src/services/background.js';

const slow = (ms, done = () => {}) => () => new Promise((resolve) => setTimeout(() => resolve(done()), ms));

it('waits for work that is still running before the server stops', async () => {
  const done = vi.fn();
  inBackground(slow(30, done));
  await jobsDone(1000);
  expect(done).toHaveBeenCalled();
});

it('does not wait forever', async () => {
  inBackground(slow(500));
  const start = Date.now();
  await jobsDone(20);
  expect(Date.now() - start).toBeLessThan(300);
});

it('logs a failure and carries on', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  inBackground(async () => Promise.reject(new Error('nope')));
  await jobsDone(1000);
  expect(log).toHaveBeenCalledWith('Could not send an email:', 'nope');
  log.mockRestore();
});
