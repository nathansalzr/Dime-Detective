import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BillsPage from './BillsPage.jsx';

const rent = { id: 'r', name: 'Rent', amountCents: 120000, dueDate: '2099-01-15', frequency: 'monthly', lastPaidDate: null, overdue: false };
const gym = { id: 'g', name: 'Gym', amountCents: 3000, dueDate: '2020-01-01', frequency: 'weekly', lastPaidDate: '2019-12-25', overdue: true };

// Fake API. GET answers with whatever `lists` currently holds, so a test can change
// it to simulate the reload after pay / add. POST answers with `postResult`.
function fakeApi({ lists = { overdue: [], upcoming: [] }, postResult = { status: 201, body: {} } } = {}) {
  const state = { lists };
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (options.method === 'POST') {
      return { ok: postResult.status < 300, status: postResult.status, json: async () => postResult.body };
    }
    if (options.method === 'DELETE') return { ok: true, status: 204, json: async () => null };
    return { ok: true, status: 200, json: async () => state.lists };
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, state };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BillsPage (US-7)', () => {
  it('shows overdue and upcoming bills in their own sections', async () => {
    fakeApi({ lists: { overdue: [gym], upcoming: [rent] } });
    render(<BillsPage />);

    const overdue = await screen.findByRole('region', { name: 'Overdue (1)' });
    expect(within(overdue).getByText('Gym')).toBeInTheDocument();
    expect(within(overdue).getByText(/Was due Jan 1, 2020/)).toBeInTheDocument();
    expect(within(overdue).getByText(/last paid Dec 25, 2019/)).toBeInTheDocument();

    const upcoming = screen.getByRole('region', { name: 'Upcoming (1)' });
    expect(within(upcoming).getByText('Rent')).toBeInTheDocument();
    expect(within(upcoming).getByText('$1,200.00')).toBeInTheDocument();
    expect(within(upcoming).getByText(/Due Jan 15, 2099 · repeats monthly/)).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    fakeApi();
    render(<BillsPage />);

    expect(await screen.findByText('No bills yet. Add your first one above.')).toBeInTheDocument();
  });

  it('adds a bill and clears the form', async () => {
    const user = userEvent.setup();
    const { fetchMock, state } = fakeApi({ postResult: { status: 201, body: { bill: rent } } });
    render(<BillsPage />);
    await screen.findByText('No bills yet. Add your first one above.');

    await user.type(screen.getByLabelText('Name'), 'Rent');
    await user.type(screen.getByLabelText('Amount ($)'), '1200');
    await user.clear(screen.getByLabelText('Next due date'));
    await user.type(screen.getByLabelText('Next due date'), '2099-01-15');
    await user.selectOptions(screen.getByLabelText('Repeats'), 'monthly');
    state.lists = { overdue: [], upcoming: [rent] }; // what the server would return after the add
    await user.click(screen.getByRole('button', { name: 'Add bill' }));

    expect(await screen.findByRole('region', { name: 'Upcoming (1)' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('Amount ($)')).toHaveValue('');
    const post = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(post[1].body)).toEqual({ name: 'Rent', amount: '1200', dueDate: '2099-01-15', frequency: 'monthly' });
  });

  it('rejects a bad amount before calling the API', async () => {
    const user = userEvent.setup();
    const { fetchMock } = fakeApi();
    render(<BillsPage />);
    await screen.findByText('No bills yet. Add your first one above.');

    await user.type(screen.getByLabelText('Name'), 'Rent');
    await user.type(screen.getByLabelText('Amount ($)'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Add bill' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/amount like 45.00/);
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  });

  it('marks a bill paid with a requestId and moves it to upcoming', async () => {
    const user = userEvent.setup();
    const { fetchMock, state } = fakeApi({
      lists: { overdue: [gym], upcoming: [] },
      postResult: { status: 201, body: { bill: { ...gym, overdue: false }, transaction: {} } },
    });
    render(<BillsPage />);
    await screen.findByRole('region', { name: 'Overdue (1)' });

    state.lists = { overdue: [], upcoming: [{ ...gym, dueDate: '2099-01-08', overdue: false }] };
    await user.click(screen.getByRole('button', { name: 'Mark Gym paid' }));

    expect(await screen.findByRole('region', { name: 'Upcoming (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Overdue/ })).not.toBeInTheDocument();
    const pay = fetchMock.mock.calls.find(([url, options]) => options?.method === 'POST' && url.endsWith('/pay'));
    expect(pay[0]).toBe('/api/bills/g/pay');
    expect(JSON.parse(pay[1].body).requestId).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it('asks before deleting', async () => {
    const user = userEvent.setup();
    const { fetchMock, state } = fakeApi({ lists: { overdue: [], upcoming: [rent] } });
    render(<BillsPage />);
    await screen.findByText('Rent');

    await user.click(screen.getByRole('button', { name: 'Delete Rent' }));
    expect(screen.getByText('Delete this bill?')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);

    state.lists = { overdue: [], upcoming: [] };
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('No bills yet. Add your first one above.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url, options]) => options?.method === 'DELETE' && url === '/api/bills/r')).toBe(true);
  });
});
