import { chooseCategory, stubFetchWithCategories } from '../test/categoryMenu.js';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BudgetsPage from './BudgetsPage.jsx';

const food = { id: 'f', category: 'Food', period: '2026-11', limitCents: 10000, spentCents: 4000, remainingCents: 6000, overLimit: false };
const rent = { id: 'r', category: 'Rent', period: '2026-11', limitCents: 50000, spentCents: 55000, remainingCents: -5000, overLimit: true };

// Fake API: GET lists `list`; POST answers with `postResult` ({ status, body });
// DELETE answers 204.
function fakeApi({ list = [], postResult } = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (options.method === 'POST') {
      const { status, body } = postResult;
      return { ok: status < 300, status, json: async () => body };
    }
    if (options.method === 'DELETE') return { ok: true, status: 204, json: async () => null };
    return { ok: true, status: 200, json: async () => ({ period: '2026-11', budgets: list }) };
  });
  return stubFetchWithCategories(fetchMock);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BudgetsPage (US-5)', () => {
  it('shows spent against the limit and warns only on the over-limit budget', async () => {
    fakeApi({ list: [food, rent] });
    render(<BudgetsPage />);

    expect(await screen.findByText('$40.00 of $100.00')).toBeInTheDocument();
    expect(screen.getByText('$60.00 left')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Over budget by $50.00');
    expect(screen.getByRole('progressbar', { name: 'Food budget' })).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByRole('progressbar', { name: 'Rent budget' })).toHaveAttribute('aria-valuenow', '100');
  });

  it('shows an empty state', async () => {
    fakeApi();
    render(<BudgetsPage />);

    expect(await screen.findByText('No budgets for this month yet')).toBeInTheDocument();
  });

  it('adds a budget and clears the form', async () => {
    const user = userEvent.setup();
    const fetchMock = fakeApi({ postResult: { status: 201, body: { budget: food } } });
    render(<BudgetsPage />);
    await screen.findByText('No budgets for this month yet');

    await chooseCategory(user, 'Food');
    await user.type(screen.getByLabelText('Monthly limit ($)'), '100');
    await user.click(screen.getByRole('button', { name: 'Add budget' }));

    expect(await screen.findByText('$40.00 of $100.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Category')).toHaveValue('');
    const post = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(post[1].body)).toMatchObject({ category: 'Food', limit: '100' });
  });

  it('blocks a bad limit before calling the API', async () => {
    const user = userEvent.setup();
    const fetchMock = fakeApi();
    render(<BudgetsPage />);
    await screen.findByText('No budgets for this month yet');

    await chooseCategory(user, 'Food');
    await user.type(screen.getByLabelText('Monthly limit ($)'), '12.345');
    await user.click(screen.getByRole('button', { name: 'Add budget' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a limit like 250.00');
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  });

  it("shows the server's message when the budget already exists", async () => {
    const user = userEvent.setup();
    fakeApi({ postResult: { status: 409, body: { error: 'You already have a Food budget for 2026-11' } } });
    render(<BudgetsPage />);
    await screen.findByText('No budgets for this month yet');

    await chooseCategory(user, 'Food');
    await user.type(screen.getByLabelText('Monthly limit ($)'), '100');
    await user.click(screen.getByRole('button', { name: 'Add budget' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a Food budget');
  });

  it('starts the next limit edit from the saved limit after a cancel', async () => {
    const user = userEvent.setup();
    fakeApi({ list: [food] });
    render(<BudgetsPage />);
    await screen.findByText('$40.00 of $100.00'); // the Food budget has loaded

    await user.click(screen.getByRole('button', { name: 'Edit limit for Food' }));
    await user.clear(screen.getByLabelText('New limit ($)'));
    await user.type(screen.getByLabelText('New limit ($)'), '999');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Edit limit for Food' }));

    expect(screen.getByLabelText('New limit ($)')).toHaveValue('100.00');
  });

  it('asks before deleting, then removes the budget', async () => {
    const user = userEvent.setup();
    fakeApi({ list: [food] });
    render(<BudgetsPage />);
    await screen.findByText('$40.00 of $100.00'); // the Food budget has loaded

    await user.click(screen.getByRole('button', { name: 'Delete Food budget' }));
    await user.click(within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('No budgets for this month yet')).toBeInTheDocument();
  });
});
