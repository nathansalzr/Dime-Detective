import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AddTransactionForm from './AddTransactionForm.jsx';
import { chooseCategory, stubFetchWithCategories } from '../test/categoryMenu.js';

const saved = { id: 'abc', amountCents: 1250, type: 'expense', category: 'Food', date: '2026-10-09', note: 'Lunch' };

function mockFetch(status, body) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });
  return stubFetchWithCategories(fetchMock);
}

async function fillAndSubmit({ amount = '12.50', category = 'Food', note = '' } = {}) {
  const user = userEvent.setup();
  if (amount) await user.type(screen.getByLabelText('Amount ($)'), amount);
  if (category) await chooseCategory(user, category);
  if (note) await user.type(screen.getByLabelText('Note (optional)'), note);
  await user.click(screen.getByRole('button', { name: 'Add transaction' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AddTransactionForm (US-1)', () => {
  it.each([
    ['blank', ''],
    ['zero', '0'],
    ['negative', '-5'],
    ['letters', 'abc'],
    ['three decimals', '12.345'],
  ])('rejects a %s amount without calling the API (AC3)', async (_name, amount) => {
    const fetchMock = mockFetch(201, { transaction: saved });
    render(<AddTransactionForm onAdded={vi.fn()} />);

    await fillAndSubmit({ amount });

    expect(screen.getByRole('alert')).toHaveTextContent(/amount/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a category', async () => {
    const fetchMock = mockFetch(201, { transaction: saved });
    render(<AddTransactionForm onAdded={vi.fn()} />);

    await fillAndSubmit({ category: '' });

    expect(screen.getByRole('alert')).toHaveTextContent('Category is required.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves a valid transaction, reports it, and clears the form (AC1)', async () => {
    const fetchMock = mockFetch(201, { transaction: saved });
    const onAdded = vi.fn();
    render(<AddTransactionForm onAdded={onAdded} />);

    await fillAndSubmit({ note: 'Lunch' });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/transactions');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toMatchObject({ amount: '12.50', type: 'expense', category: 'Food', note: 'Lunch' });
    expect(JSON.parse(options.body).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(onAdded).toHaveBeenCalledWith(saved);
    expect(screen.getByLabelText('Amount ($)')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("shows the server's error message when the API rejects the request", async () => {
    mockFetch(400, { error: 'category is required (max 50 characters)' });
    const onAdded = vi.fn();
    render(<AddTransactionForm onAdded={onAdded} />);

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('category is required (max 50 characters)');
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Amount ($)')).toHaveValue('12.50'); // keeps what the user typed
  });
});

describe('AddTransactionForm duplicate protection (requestId)', () => {
  const sentRequestIds = (fetchMock) => fetchMock.mock.calls.map(([, o]) => JSON.parse(o.body).requestId);

  it('sends a requestId with each add', async () => {
    const fetchMock = mockFetch(201, { transaction: saved });
    render(<AddTransactionForm onAdded={vi.fn()} />);

    await fillAndSubmit();

    expect(sentRequestIds(fetchMock)[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('retries a failed save with the same requestId, so it cannot be saved twice', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch')) // e.g. the connection dropped mid-request
      .mockResolvedValue({ ok: true, status: 201, json: async () => ({ transaction: saved }) });
    stubFetchWithCategories(fetchMock);
    render(<AddTransactionForm onAdded={vi.fn()} />);

    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Please try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Add transaction' }));

    const [first, retry] = sentRequestIds(fetchMock);
    expect(retry).toBe(first);
  });

  it('uses a new requestId for the next transaction and for changed values', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: 'category is required (max 50 characters)' }) })
      .mockResolvedValue({ ok: true, status: 201, json: async () => ({ transaction: saved }) });
    stubFetchWithCategories(fetchMock);
    render(<AddTransactionForm onAdded={vi.fn()} />);

    await fillAndSubmit(); // rejected
    await chooseCategory(userEvent.setup(), 'Rent'); // values changed
    await userEvent.click(screen.getByRole('button', { name: 'Add transaction' })); // saved
    await fillAndSubmit(); // a brand-new transaction

    const [rejected, changed, next] = sentRequestIds(fetchMock);
    expect(changed).not.toBe(rejected);
    expect(next).not.toBe(changed);
  });
});
