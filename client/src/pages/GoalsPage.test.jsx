import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GoalsPage from './GoalsPage.jsx';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

const tx = (id, type, amountCents, date = '2026-11-01') => ({ id, type, amountCents, category: 'Trip', date, note: '' });

// Fake API where goals are computed from a transactions list, like the real server:
// expenses in the goal's category add, income takes out, and DELETE removes a transaction.
function fakeApi(initial = [tx('t1', 'expense', 20000)], { deleteStatus = 204, goalDeleteStatus = 204 } = {}) {
  let txs = initial;
  let goalDeleted = false;
  const goals = () => {
    const saved = Math.max(0, txs.reduce((sum, t) => sum + (t.type === 'expense' ? t.amountCents : -t.amountCents), 0));
    return [{ id: 'g1', name: 'Trip', targetCents: 50000, deadline: '2099-01-01', savedCents: saved, remainingCents: Math.max(0, 50000 - saved), reached: saved >= 50000, entries: txs }];
  };
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/goals') return json(200, { goals: goalDeleted ? [] : goals() });
    if (url === '/api/goals/g1' && method === 'DELETE') {
      if (goalDeleteStatus === 404) return json(404, { error: 'Goal not found' });
      goalDeleted = true;
      return { ok: true, status: 204, json: async () => null };
    }
    if (url === '/api/transactions' && method === 'POST') {
      const body = JSON.parse(options.body);
      txs = [{ id: `t${txs.length + 1}`, type: body.type, amountCents: Math.round(Number(body.amount) * 100), category: body.category, date: body.date }, ...txs];
      return json(201, { transaction: txs[0] });
    }
    if (method === 'DELETE') {
      if (deleteStatus === 404) return json(404, { error: 'Transaction not found' });
      txs = txs.filter((t) => !url.endsWith(t.id));
      return { ok: true, status: 204, json: async () => null };
    }
    return json(500, { error: 'unexpected' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => vi.stubGlobal('crypto', { randomUUID: () => 'req-12345678' }));
afterEach(() => vi.unstubAllGlobals());

const bar = () => screen.getByRole('progressbar', { name: 'Trip progress' });
const posts = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === 'POST');

describe('GoalsPage (US-6): goals match transactions by category name', () => {
  it('draws a progress bar with figures like a budget', async () => {
    fakeApi();
    render(<GoalsPage />);

    expect(await screen.findByText('$200.00 of $500.00')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuenow', '40');
    expect(bar().querySelector('.goal-bar__fill')).toHaveStyle({ width: '40%' });
    expect(screen.getByText('$300.00 to go')).toBeInTheDocument();
  });

  it('Add creates an expense transaction in the goal’s category and moves the bar', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Amount for Trip'), '50');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('$250.00 of $500.00')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuenow', '50');
    const [url, options] = posts(fetchMock)[0];
    expect(url).toBe('/api/transactions');
    expect(JSON.parse(options.body)).toMatchObject({ amount: '50', type: 'expense', category: 'Trip', requestId: 'req-12345678' });
  });

  it('Take out creates an income transaction and moves the bar back', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Amount for Trip'), '75.50');
    await user.click(screen.getByRole('button', { name: 'Take out' }));

    expect(await screen.findByText('$124.50 of $500.00')).toBeInTheDocument();
    expect(JSON.parse(posts(fetchMock)[0][1].body)).toMatchObject({ type: 'income', category: 'Trip' });
  });

  it('refuses to take out more than is saved, without calling the API', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Amount for Trip'), '999');
    await user.click(screen.getByRole('button', { name: 'Take out' }));

    expect(screen.getByRole('alert')).toHaveTextContent("can't take out more than the $200.00 saved");
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('undoes an entry by deleting its transaction', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('History and undo (1)'));
    await user.click(screen.getByRole('button', { name: 'Undo added $200.00 on 2026-11-01' }));

    expect(await screen.findByText('$0.00 of $500.00')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions/t1', expect.objectContaining({ method: 'DELETE' }));
    expect(screen.queryByText(/History and undo/)).not.toBeInTheDocument();
  });

  it('refreshes quietly when the entry was already deleted elsewhere (404)', async () => {
    fakeApi([tx('t1', 'expense', 20000)], { deleteStatus: 404 });
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('History and undo (1)'));
    await user.click(screen.getByRole('button', { name: /^Undo added/ }));

    expect(await screen.findByText('$200.00 of $500.00')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('marks a goal as reached once the target is met', async () => {
    fakeApi([tx('t1', 'expense', 50000)]);
    render(<GoalsPage />);

    expect(await screen.findByText('Goal reached 🎉')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuenow', '100');
  });

  it('rejects a bad amount without calling the API', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Amount for Trip'), '-5');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount like 25.00');
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('deletes a goal after confirming, and never touches the transactions', async () => {
    const fetchMock = fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Trip goal' }));
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false); // asks first
    expect(screen.getByText(/Your transactions stay in the ledger/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('You haven’t created a savings goal yet.')).toBeInTheDocument();
    const deletes = fetchMock.mock.calls.filter(([, o]) => o?.method === 'DELETE').map(([url]) => url);
    expect(deletes).toEqual(['/api/goals/g1']); // no /api/transactions calls
    expect(fetchMock.mock.calls.some(([url, o]) => url.startsWith('/api/transactions') && o?.method === 'PATCH')).toBe(false);
  });

  it('cancel keeps the goal', async () => {
    fakeApi();
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Trip goal' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('$200.00 of $500.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Trip goal' })).toBeInTheDocument();
  });

  it('drops a goal that was already deleted elsewhere (404)', async () => {
    fakeApi([tx('t1', 'expense', 20000)], { goalDeleteStatus: 404 });
    render(<GoalsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Trip goal' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('You haven’t created a savings goal yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
