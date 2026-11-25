import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Budget from '../src/models/Budget.js';
import Goal from '../src/models/Goal.js';
import Transaction from '../src/models/Transaction.js';
import { STARTER_CATEGORIES } from '../src/services/categories.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

// GET /api/transactions/categories: the choices for the category menu.

const app = testApp();
let agent;
let user;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const add = (category, userId = user.id, type = 'expense') =>
  Transaction.create({ userId, type, category, amountCents: 100, date: new Date('2026-11-01T00:00:00Z') });

const categories = async (as = agent) => (await as.get('/api/transactions/categories')).body.categories;

describe('GET /api/transactions/categories', () => {
  it('a new account gets the starter list, A to Z', async () => {
    const res = await agent.get('/api/transactions/categories');

    expect(res.status).toBe(200);
    expect(res.body.categories).toEqual([...STARTER_CATEGORIES].sort((a, b) => a.localeCompare(b)));
  });

  it("adds the user's own categories from transactions and budgets", async () => {
    await add('Coffee');
    await add('Side gig', user.id, 'income');
    await Budget.create({ userId: user.id, category: 'Books', limitCents: 5000, period: '2026-11' });

    const list = await categories();

    expect(list).toEqual(expect.arrayContaining(['Books', 'Coffee', 'Side gig', 'Food']));
    expect(list).toEqual([...list].sort((a, b) => a.localeCompare(b)));
  });

  it('lists each category once, ignoring capital letters, keeping the spelling the user already uses', async () => {
    await add('coffee');
    await add('COFFEE');
    await add('food'); // a starter, spelled the user's way

    const list = await categories();

    expect(list.filter((c) => c.toLowerCase() === 'coffee')).toHaveLength(1);
    expect(list.filter((c) => c.toLowerCase() === 'food')).toEqual(['food']);
  });

  it('leaves out savings goal names (goal money is not a spending category)', async () => {
    await Goal.create({ userId: user.id, name: 'Trip', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('trip');

    expect(await categories()).not.toContainEqual(expect.stringMatching(/^trip$/i));
  });

  it('shows the spelling the user uses most, not the one that sorts first', async () => {
    await add('Food');
    await add('Food');
    await add('Food');
    await add('FOOD'); // one stray spelling

    expect((await categories()).filter((c) => c.toLowerCase() === 'food')).toEqual(['Food']);
  });

  it('leaves out goal names in any capitals, including non-English letters', async () => {
    await Goal.create({ userId: user.id, name: 'Café fund', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('CAFÉ FUND');

    expect(await categories()).not.toContainEqual(expect.stringMatching(/^café fund$/i));
  });

  it('groups non-English capitals as one category', async () => {
    await add('Café');
    await add('Café');
    await add('CAFÉ');

    expect((await categories()).filter((c) => c.toLowerCase() === 'café')).toEqual(['Café']);
  });

  it('keeps the starter list the same as the menu fallback on the client', async () => {
    const clientFile = new URL('../../client/src/lib/starterCategories.js', import.meta.url).href;
    const { STARTER_CATEGORIES: clientList } = await import(/* @vite-ignore */ clientFile);

    expect(clientList).toEqual(STARTER_CATEGORIES);
  });

  it("never shows another user's categories", async () => {
    const other = await signedInAgent(app);
    await add('Secret hobby', other.user.id);

    expect(await categories()).not.toContain('Secret hobby');
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/transactions/categories');

    expect(res.status).toBe(401);
  });
});
