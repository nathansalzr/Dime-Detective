import { chooseCategory, stubFetchWithCategories } from '../test/categoryMenu.js';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TransactionsPage from './TransactionsPage.jsx';

const existing = [
  { id: 'b', amountCents: 500, type: 'expense', category: 'Coffee', date: '2026-10-08', note: '', createdAt: '2026-10-08T15:00:00.000Z' },
  { id: 'a', amountCents: 250000, type: 'income', category: 'Paycheck', date: '2026-10-01', note: '', createdAt: '2026-10-01T08:00:00.000Z' },
];

// Fake API: GET returns `list`, POST returns `created`, PATCH merges the body into the
// matching transaction, DELETE answers with `deleteStatus`.
function fakeApi({ list = [], created, failGet = false, deleteStatus = 204, patchError } = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (failGet && (options.method ?? 'GET') === 'GET') return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) };
    if (options.method === 'POST') return { ok: true, status: 201, json: async () => ({ transaction: created }) };
    if (options.method === 'PATCH') {
      if (patchError) return { ok: false, status: 400, json: async () => ({ error: patchError }) };
      const body = JSON.parse(options.body);
      const old = list.find((t) => url.endsWith(t.id));
      const amountCents = Math.round(Number(body.amount) * 100);
      return { ok: true, status: 200, json: async () => ({ transaction: { ...old, ...body, amountCents } }) };
    }
    if (options.method === 'DELETE') {
      return deleteStatus === 204
        ? { ok: true, status: 204, json: async () => null }
        : { ok: false, status: deleteStatus, json: async () => ({ error: deleteStatus === 404 ? 'Transaction not found' : 'Internal server error' }) };
    }
    return { ok: true, status: 200, json: async () => ({ transactions: list }) };
  });
  return stubFetchWithCategories(fetchMock);
}

const categories = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.tx-item__category').textContent);

async function addTransaction({ amount, category, date }) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Amount ($)'), amount);
  await chooseCategory(user, category);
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

    expect(await screen.findByText('$12.50', { exact: false })).toBeInTheDocument();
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

  it('shows a repeated add only once (server returned the already-saved copy)', async () => {
    fakeApi({ list: existing, created: existing[0] });
    render(<TransactionsPage />);
    await screen.findByText('Coffee');

    await addTransaction({ amount: '5', category: 'Coffee' });

    await waitFor(() => expect(screen.getByLabelText('Amount ($)')).toHaveValue(''));
    expect(categories()).toEqual(['Coffee', 'Paycheck']);
  });
});

describe('TransactionsPage editing (US-4 AC1)', () => {
  it('edits a transaction inline and shows the change without reloading', async () => {
    const fetchMock = fakeApi({ list: existing });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Edit Coffee/ }));

    const amount = screen.getAllByLabelText('Amount ($)')[1]; // [0] is the add form
    expect(amount).toHaveValue('5.00');
    await user.clear(amount);
    await user.type(amount, '6.25');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('−$6.25')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, o]) => o?.method === 'PATCH');
    expect(patch[0]).toBe('/api/transactions/b');
    expect(JSON.parse(patch[1].body)).toMatchObject({ amount: '6.25', category: 'Coffee', type: 'expense', date: '2026-10-08' });
  });

  it('moves an edited transaction to its new date position', async () => {
    fakeApi({ list: existing });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Edit Coffee/ }));

    const date = screen.getAllByLabelText('Date')[1];
    await user.clear(date);
    await user.type(date, '2026-09-30');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(categories()).toEqual(['Paycheck', 'Coffee']));
  });

  it('cancels an edit without saving', async () => {
    const fetchMock = fakeApi({ list: existing });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Edit Coffee/ }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('−$5.00')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'PATCH')).toBe(false);
  });

  it('keeps the edit form open and shows the error when the save is rejected', async () => {
    fakeApi({ list: existing, patchError: 'category is required (max 50 characters)' });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Edit Coffee/ }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('category is required (max 50 characters)');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });
});

describe('TransactionsPage deleting (US-4 AC2)', () => {
  it('asks for confirmation, then removes it from the list', async () => {
    const fetchMock = fakeApi({ list: existing });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Delete Coffee/ }));

    expect(screen.getByText('Delete this transaction?')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false); // nothing deleted yet
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(categories()).toEqual(['Paycheck']));
    const del = fetchMock.mock.calls.find(([, o]) => o?.method === 'DELETE');
    expect(del[0]).toBe('/api/transactions/b');
  });

  it('keeps it when the user cancels', async () => {
    const fetchMock = fakeApi({ list: existing });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Delete Coffee/ }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(categories()).toEqual(['Coffee', 'Paycheck']);
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false);
  });

  it('shows an error and keeps the row when the delete fails', async () => {
    fakeApi({ list: existing, deleteStatus: 500 });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Delete Coffee/ }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Internal server error');
    expect(categories()).toEqual(['Coffee', 'Paycheck']);
  });

  it('drops a row that was already deleted elsewhere (404)', async () => {
    fakeApi({ list: existing, deleteStatus: 404 });
    const user = userEvent.setup();
    render(<TransactionsPage />);
    await user.click(await screen.findByRole('button', { name: /^Delete Coffee/ }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(categories()).toEqual(['Paycheck']));
  });
});
