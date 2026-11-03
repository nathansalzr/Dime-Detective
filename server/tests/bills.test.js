import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Bill from '../src/models/Bill.js';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

const app = testApp();
let agent;
let user;

beforeAll(async () => {
  await connectTestDB();
  await Transaction.init(); // the pay tests rely on the unique requestId index
});
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const addBill = (fields = {}) =>
  agent.post('/api/bills').send({ name: 'Rent', amount: '1200', dueDate: '2099-01-15', frequency: 'monthly', ...fields });

describe('POST /api/bills (T28)', () => {
  it('creates a bill with the amount in cents', async () => {
    const res = await addBill({ name: ' Rent ', amount: '1200.50' });

    expect(res.status).toBe(201);
    expect(res.body.bill).toMatchObject({
      name: 'Rent',
      amountCents: 120050,
      dueDate: '2099-01-15',
      frequency: 'monthly',
      lastPaidDate: null,
      overdue: false,
    });
  });

  it('rejects bad input with a 400 naming the field', async () => {
    const bad = [
      [{ name: '' }, /name/],
      [{ name: 'x'.repeat(51) }, /name/],
      [{ amount: '0' }, /amount/],
      [{ amount: 'abc' }, /amount/],
      [{ amount: '1.234' }, /amount/],
      [{ dueDate: '2099-02-30' }, /dueDate/],
      [{ dueDate: 'tomorrow' }, /dueDate/],
      [{ frequency: 'yearly' }, /frequency/],
      [{ frequency: undefined }, /frequency/],
    ];
    for (const [fields, message] of bad) {
      const res = await addBill(fields);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(message);
    }
    expect(await Bill.countDocuments()).toBe(0);
  });

  it('ignores a userId sent in the body', async () => {
    const other = await signedInAgent(app);
    await addBill({ userId: other.user.id });

    expect(await Bill.countDocuments({ userId: user.id })).toBe(1);
    expect(await Bill.countDocuments({ userId: other.user.id })).toBe(0);
  });
});

describe('GET /api/bills (T28)', () => {
  it('splits my bills into overdue and upcoming, soonest due first', async () => {
    await addBill({ name: 'Internet', dueDate: '2099-03-01' });
    await addBill({ name: 'Rent', dueDate: '2099-01-15' });
    await addBill({ name: 'Old gym', dueDate: '2020-01-01' });
    await addBill({ name: 'Older phone', dueDate: '2019-06-01' });
    const other = await signedInAgent(app);
    await other.agent.post('/api/bills').send({ name: 'Not mine', amount: '5', dueDate: '2099-01-01', frequency: 'weekly' });

    const res = await agent.get('/api/bills');

    expect(res.status).toBe(200);
    expect(res.body.overdue.map((b) => b.name)).toEqual(['Older phone', 'Old gym']);
    expect(res.body.upcoming.map((b) => b.name)).toEqual(['Rent', 'Internet']);
    expect(res.body.overdue[0].overdue).toBe(true);
    expect(res.body.upcoming[0].overdue).toBe(false);
  });

  it('requires login', async () => {
    const res = await request(app).get('/api/bills');
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/bills/:id', () => {
  it('updates only the fields that were sent', async () => {
    const { body } = await addBill();
    const res = await agent.patch(`/api/bills/${body.bill.id}`).send({ amount: '1300', dueDate: '2099-02-15' });

    expect(res.status).toBe(200);
    expect(res.body.bill).toMatchObject({ name: 'Rent', amountCents: 130000, dueDate: '2099-02-15', frequency: 'monthly' });
  });

  it('still validates the fields that were sent', async () => {
    const { body } = await addBill();
    const res = await agent.patch(`/api/bills/${body.bill.id}`).send({ frequency: 'daily' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/frequency/);
  });

  it("returns 404 for another user's bill or a bad id", async () => {
    const { body } = await addBill();
    const other = await signedInAgent(app);

    expect((await other.agent.patch(`/api/bills/${body.bill.id}`).send({ amount: '1' })).status).toBe(404);
    expect((await agent.patch('/api/bills/not-an-id').send({ amount: '1' })).status).toBe(404);
  });
});

describe('DELETE /api/bills/:id', () => {
  it('deletes my bill', async () => {
    const { body } = await addBill();
    const res = await agent.delete(`/api/bills/${body.bill.id}`);

    expect(res.status).toBe(204);
    expect(await Bill.countDocuments()).toBe(0);
  });

  it("returns 404 for another user's bill", async () => {
    const { body } = await addBill();
    const other = await signedInAgent(app);
    const res = await other.agent.delete(`/api/bills/${body.bill.id}`);

    expect(res.status).toBe(404);
    expect(await Bill.countDocuments()).toBe(1);
  });
});

describe('POST /api/bills/:id/pay (T30)', () => {
  const todayText = () => new Date().toISOString().slice(0, 10);

  it('writes an expense transaction for today and moves the due date one cycle', async () => {
    const { body } = await addBill({ name: 'Rent', amount: '1200', dueDate: '2099-01-31', frequency: 'monthly' });
    const res = await agent.post(`/api/bills/${body.bill.id}/pay`).send({});

    expect(res.status).toBe(201);
    expect(res.body.bill).toMatchObject({ dueDate: '2099-02-28', lastPaidDate: todayText() });
    expect(res.body.transaction).toMatchObject({
      amountCents: 120000,
      type: 'expense',
      category: 'Bills',
      note: 'Rent',
      date: todayText(),
    });
    expect(await Transaction.countDocuments({ userId: user.id })).toBe(1);
  });

  describe('a monthly bill keeps its real due day', () => {
    const payTimes = async (id, times) => {
      const dates = [];
      for (let i = 0; i < times; i++) {
        dates.push((await agent.post(`/api/bills/${id}/pay`).send({})).body.bill.dueDate);
      }
      return dates;
    };

    it('due the 31st: Feb 28, then back to Mar 31 and Apr 30', async () => {
      const { body } = await addBill({ dueDate: '2099-01-31', frequency: 'monthly' });

      expect(await payTimes(body.bill.id, 3)).toEqual(['2099-02-28', '2099-03-31', '2099-04-30']);
    });

    it('a new due date sets the day it repeats on', async () => {
      const { body } = await addBill({ dueDate: '2099-01-31', frequency: 'monthly' });
      await agent.patch(`/api/bills/${body.bill.id}`).send({ dueDate: '2099-01-30' });

      expect(await payTimes(body.bill.id, 2)).toEqual(['2099-02-28', '2099-03-30']);
    });

    it('switching a weekly bill to monthly repeats on its current due day', async () => {
      const { body } = await addBill({ dueDate: '2099-01-03', frequency: 'weekly' });
      await payTimes(body.bill.id, 3); // Jan 10, Jan 17, Jan 24
      await agent.patch(`/api/bills/${body.bill.id}`).send({ frequency: 'monthly' });

      expect(await payTimes(body.bill.id, 1)).toEqual(['2099-02-24']);
    });

    it("never sends dueDay to the client", async () => {
      const { body } = await addBill({ dueDate: '2099-01-31', frequency: 'monthly' });

      expect(body.bill).not.toHaveProperty('dueDay');
    });
  });

  it('paying an overdue bill makes it upcoming again', async () => {
    const { body } = await addBill({ dueDate: '2020-01-01', frequency: 'weekly' });
    expect((await agent.get('/api/bills')).body.overdue).toHaveLength(1);

    const res = await agent.post(`/api/bills/${body.bill.id}/pay`).send({});

    expect(res.body.bill.dueDate).toBe('2020-01-08');
    // still overdue because 2020 is long gone; the user would keep paying until it catches up
    expect(res.body.bill.overdue).toBe(true);
  });

  it('does not charge twice for the same requestId (double click)', async () => {
    const { body } = await addBill({ dueDate: '2099-01-15', frequency: 'monthly' });
    const first = await agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0001' });
    const second = await agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0001' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.bill.dueDate).toBe('2099-02-15'); // moved once, not twice
    expect(second.body.transaction.id).toBe(first.body.transaction.id);
    expect(await Transaction.countDocuments({ userId: user.id })).toBe(1);
  });

  it('handles both copies of a double click arriving at the same time', async () => {
    const { body } = await addBill({ dueDate: '2099-01-15', frequency: 'monthly' });
    const results = await Promise.all([
      agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0002' }),
      agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0002' }),
      agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0002' }),
    ]);

    for (const res of results) expect([200, 201]).toContain(res.status);
    expect(await Transaction.countDocuments({ userId: user.id })).toBe(1);
    const bill = await Bill.findById(body.bill.id);
    expect(bill.dueDate.toISOString().slice(0, 10)).toBe('2099-02-15');
  });

  it('a new requestId pays the next cycle', async () => {
    const { body } = await addBill({ dueDate: '2099-01-15', frequency: 'monthly' });
    await agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0003' });
    const res = await agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'click-0004' });

    expect(res.status).toBe(201);
    expect(res.body.bill.dueDate).toBe('2099-03-15');
    expect(await Transaction.countDocuments({ userId: user.id })).toBe(2);
  });

  it('rejects a malformed requestId', async () => {
    const { body } = await addBill();
    const res = await agent.post(`/api/bills/${body.bill.id}/pay`).send({ requestId: 'x' });

    expect(res.status).toBe(400);
    expect(await Transaction.countDocuments()).toBe(0);
  });

  it("returns 404 for another user's bill", async () => {
    const { body } = await addBill();
    const other = await signedInAgent(app);
    const res = await other.agent.post(`/api/bills/${body.bill.id}/pay`).send({});

    expect(res.status).toBe(404);
    expect(await Transaction.countDocuments()).toBe(0);
  });
});
