import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TransactionsPage from './TransactionsPage.jsx';

const existing = [
  { id: 'b', amountCents: 500, type: 'expense', category: 'Coffee', date: '2026-10-08', note: '', createdAt: '2026-10-08T15:00:00.000Z' },
  { id: 'a', amountCents: 250000, type: 'income', category: 'Paycheck', date: '2026-10-01', note: '', createdAt: '2026-10-01T08:00:00.000Z' },
];

// Fake API: GET returns `list`, POST returns `created`.
function fakeApi({ list = [], created, failGet = false } = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (failGet && (options.method ?? 'GET') === 'GET') return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) };
    if (options.method === 'POST') return { ok: true, status: 201, json: async () => ({ transaction: created }) };
    return { ok: true, status: 200, json: async () => ({ transactions: list }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const categories = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.tx-item__category').textContent);

async function addTransaction({ amount, category, date }) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Amount ($)'), amount);
  await user.type(screen.getByLabelText('Category'), category);
  if (date) {
    await user.clear(screen.getByLabelText('Date'));
    await user.type(screen.getByLabelText('Date'), date);
  }
  await user.click(screen.getByRole('button', { name: 'Add transaction' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TransactionsPage (US-1 + US-2)', () => {
  it('loads saved transactions from the API, newest first (AC2, AC4)', async () => {
    const fetchMock = fakeApi({ list: existing });
    render(<TransactionsPage />);

    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(categories()).toEqual(['Coffee', 'Paycheck']);
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions', expect.objectContaining({ method: 'GET' }));
  });

  it('shows the empty state when nothing is saved (AC5)', async () => {
    fakeApi({ list: [] });
    render(<TransactionsPage />);
    expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
  });

  it('adds a new transaction to the top without reloading (AC3)', async () => {
    const created = { id: 'c', amountCents: 1250, type: 'expense', category: 'Food', date: '2026-10-09', note: '', createdAt: '2026-10-09T19:00:00.000Z' };
    const fetchMock = fakeApi({ list: existing, created });
    render(<TransactionsPage />);
    await screen.findByText('Coffee');

    await addTransaction({ amount: '12.50', category: 'Food' });

    expect(await screen.findByText('Food')).toBeInTheDocument();
    expect(categories()).toEqual(['Food', 'Coffee', 'Paycheck']);
    const gets = fetchMock.mock.calls.filter(([, o]) => (o?.method ?? 'GET') === 'GET' && o?.method !== 'POST');
    expect(gets).toHaveLength(1); // the list was not re-fetched
  });

  it('puts a transaction with an older date in its date order, not at the top', async () => {
    const created = { id: 'd', amountCents: 3000, type: 'expense', category: 'Books', date: '2026-10-05', note: '', createdAt: '2026-10-09T19:05:00.000Z' };
    fakeApi({ list: existing, created });
    render(<TransactionsPage />);
    await screen.findByText('Coffee');

    await addTransaction({ amount: '30', category: 'Books', date: '2026-10-05' });

    await screen.findByText('Books');
    expect(categories()).toEqual(['Coffee', 'Books', 'Paycheck']);
  });

  it('explains when the list cannot be loaded', async () => {
    fakeApi({ failGet: true });
    render(<TransactionsPage />);
    expect(await screen.findByText(/Couldn't load your transactions/)).toBeInTheDocument();
  });
});
