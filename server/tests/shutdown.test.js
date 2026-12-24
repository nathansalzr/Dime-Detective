import { Agent, createServer, get } from 'node:http';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { stopServer } from '../src/shutdown.js';

const nothing = async () => {};

async function start(handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

describe('stopServer', () => {
  it('lets a request that is running finish, then closes the database', async () => {
    const events = [];
    let finish;
    const arrived = new Promise((resolve) => {
      finish = resolve;
    });
    const { server, url } = await start((req, res) => finish(res));
    const reply = new Promise((resolve, reject) => {
      get(url, (res) => {
        events.push('answered');
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });
    const res = await arrived;

    const stopped = stopServer(server, async () => events.push('database closed'), 5000);
    res.end('ok');

    expect(await reply).toBe(200);
    await stopped;
    expect(events).toEqual(['answered', 'database closed']);
    expect(server.listening).toBe(false);
  });

  // A host's proxy keeps connections open and reuses them.
  it('closes a reused connection as soon as its request is done', async () => {
    let finish;
    const arrived = new Promise((resolve) => {
      finish = resolve;
    });
    const { server, url } = await start((req, res) => finish(res));
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const reply = new Promise((resolve, reject) => {
      get(url, { agent }, (res) => res.resume().on('end', resolve)).on('error', reject);
    });
    const res = await arrived;

    const stopped = stopServer(server, nothing, 5000);
    res.end('ok');
    await reply;
    const answered = Date.now();
    await stopped;

    expect(Date.now() - answered).toBeLessThan(1000);
    await expect(
      new Promise((resolve, reject) => {
        get(url, { agent }, resolve).on('error', reject);
      }),
    ).rejects.toThrow();
    agent.destroy();
  });

  it('stops waiting for a request that never ends', async () => {
    let closed = false;
    let hangs;
    const arrived = new Promise((resolve) => {
      hangs = resolve;
    });
    const { server, url } = await start(() => hangs());
    const dropped = new Promise((resolve) => {
      get(url).on('error', resolve);
    });
    await arrived;

    await stopServer(server, async () => (closed = true), 50);

    expect((await dropped).code).toBe('ECONNRESET');
    expect(closed).toBe(true);
  });
});
