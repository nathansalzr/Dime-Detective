import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import DashboardPage from './DashboardPage.jsx';

const month = new Date().toLocaleDateString('en-CA').slice(0, 7); // this month, local time

const summary = {
  month,
  incomeCents: 300000,
  expenseCents: 125000,
  savedToGoalsCents: 20000,
  netCents: 155000,
  byCategory: [
    { category: 'Rent', expenseCents: 100000 },
    { category: 'Food', expenseCents: 25000 },
  ],
};

const emptyMonth = (m) => ({ month: m, incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0 });
const trend = {
  months: [
    emptyMonth('2026-06'),
    { month: '2026-07', incomeCents: 300000, expenseCents: 150000, savedToGoalsCents: 0, netCents: 150000 },
    emptyMonth('2026-08'),
    emptyMonth('2026-09'),
    emptyMonth('2026-10'),
    { month: '2026-11', incomeCents: 300000, expenseCents: 125000, savedToGoalsCents: 20000, netCents: 155000 },
  ],
};

// Fake API: answers the two report routes; `fail` makes them return a server error.
function fakeApi({ summaryBody = summary, trendBody = trend, fail = false } = {}) {
  const fetchMock = vi.fn(async (url) => {
    if (fail) return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) };
    if (String(url).startsWith('/api/reports/summary')) return { ok: true, status: 200, json: async () => summaryBody };
    if (String(url).startsWith('/api/reports/trend')) return { ok: true, status: 200, json: async () => trendBody };
    if (String(url).startsWith('/api/insights')) return { ok: true, status: 200, json: async () => ({ month, clues: [] }) };
    return { ok: true, status: 200, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );

afterEach(() => vi.unstubAllGlobals());

describe('DashboardPage (US-8)', () => {
  it("AC1: shows this month's income, spending, saved and net from the API", async () => {
    const fetchMock = fakeApi();
    renderPage();

    const cards = await screen.findByRole('list', { name: 'This month' });
    expect(within(cards).getByText('Income').closest('li')).toHaveTextContent('$3,000.00');
    expect(within(cards).getByText('Spending').closest('li')).toHaveTextContent('$1,250.00');
    expect(within(cards).getByText('Saved to goals').closest('li')).toHaveTextContent('$200.00');
    expect(within(cards).getByText('Net').closest('li')).toHaveTextContent('$1,550.00');

    // asks for the user's own current month, not the server's UTC month
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toContain(`/api/reports/summary?month=${month}`);
    expect(urls).toContain(`/api/reports/trend?months=6&end=${month}`);
  });

  it('AC1: a negative net is shown as a loss', async () => {
    fakeApi({ summaryBody: { ...summary, incomeCents: 0, netCents: -145000 } });
    renderPage();

    const net = (await screen.findByText('Net')).closest('li');
    expect(net).toHaveTextContent('-$1,450.00');
    expect(net).toHaveClass('stat--negative');
  });

  it('AC2: spending by category, largest first, with each amount and share as text', async () => {
    fakeApi();
    renderPage();

    const chart = await screen.findByRole('list', { name: 'Spending by category' });
    const rows = within(chart).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Rent$1,000.00 (80%)', 'Food$250.00 (20%)']);
    // bars are sized against the largest category
    expect(rows[0].querySelector('.hbar__fill')).toHaveStyle({ width: '100%' });
    expect(rows[1].querySelector('.hbar__fill')).toHaveStyle({ width: '25%' });
  });

  it('AC3: the last 6 months of income vs. spending, oldest first, each readable as text', async () => {
    fakeApi();
    renderPage();

    const chart = await screen.findByRole('list', { name: 'Income vs. spending, last 6 months' });
    const months = within(chart).getAllByRole('listitem');
    expect(months).toHaveLength(6);
    expect(months[0]).toHaveAccessibleName('Jun 2026: income $0.00, spending $0.00');
    expect(months[1]).toHaveAccessibleName('Jul 2026: income $3,000.00, spending $1,500.00');
    // bars share one scale: the largest value in the window is the full height
    expect(months[1].querySelector('.vbar--income')).toHaveStyle({ height: '100%' });
    expect(months[1].querySelector('.vbar--expense')).toHaveStyle({ height: '50%' });
  });

  it('shows empty states instead of blank charts for a new account', async () => {
    fakeApi({
      summaryBody: { month, incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0, byCategory: [] },
      trendBody: { months: trend.months.map((m) => emptyMonth(m.month)) },
    });
    renderPage();

    expect(await screen.findByText('No spending this month yet')).toBeInTheDocument();
    expect(screen.getByText('No income or spending in the last 6 months yet')).toBeInTheDocument();
    expect((await screen.findByText('Net')).closest('li')).toHaveTextContent('$0.00');
  });

  it('goes month totals, Case Files, then the two charts', async () => {
    fakeApi();
    renderPage();

    const order = [
      await screen.findByRole('list', { name: 'This month' }),
      screen.getByRole('heading', { name: /Case Files/ }),
      await screen.findByRole('heading', { name: 'Spending by category' }),
      screen.getByRole('heading', { name: 'Last 6 months' }),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('keeps the feature tiles as links', async () => {
    fakeApi();
    renderPage();

    expect(screen.getByRole('link', { name: /Budgets/ })).toHaveAttribute('href', '/budgets');
    expect(screen.getByRole('link', { name: /Bills/ })).toHaveAttribute('href', '/bills');
    await screen.findByRole('list', { name: 'This month' });
  });
});

// T38: the Sprint 3 failure-path improvement (US-8 AC5).
describe('DashboardPage failure paths (T38)', () => {
  afterEach(() => vi.useRealTimers());

  it('server error: says the server had a problem and offers Try again', async () => {
    fakeApi({ fail: true });
    renderPage();

    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('The server had a problem');
    // one Try again per part that failed: summary, trend and Case Files
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(3);
  });

  it('no connection: says the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    renderPage();

    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent("Can't reach the server");
  });

  it.each([502, 503, 504])('API stopped behind a proxy (%i): also says the server cannot be reached', async (status) => {
    // In dev, Vite answers 502 itself when Express is down; hosts do the same with 502-504.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status, json: async () => null })));
    renderPage();

    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent("Can't reach the server");
  });

  it('Try again reloads only that part and shows the data, without a page refresh', async () => {
    const user = userEvent.setup();
    let up = false;
    const fetchMock = vi.fn(async (url) => {
      if (!up) return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) };
      return String(url).startsWith('/api/reports/summary')
        ? { ok: true, status: 200, json: async () => summary }
        : { ok: true, status: 200, json: async () => trend };
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    const [summaryRetry] = await screen.findAllByRole('button', { name: 'Try again' });

    up = true;
    await user.click(summaryRetry);

    expect(await screen.findByRole('list', { name: 'This month' })).toBeInTheDocument();
    const summaryCalls = fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/reports/summary'));
    const trendCalls = fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/reports/trend'));
    expect(summaryCalls).toHaveLength(2);
    expect(trendCalls).toHaveLength(1); // the trend wasn't reloaded
  });

  it('one part failing does not hide the other', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) =>
        String(url).startsWith('/api/reports/summary')
          ? { ok: true, status: 200, json: async () => summary }
          : { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) },
      ),
    );
    renderPage();

    expect(await screen.findByRole('list', { name: 'This month' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toBeInTheDocument();
    const trendCard = screen.getByRole('region', { name: 'Last 6 months' });
    expect(within(trendCard).getByRole('alert')).toHaveTextContent('The server had a problem');
    expect(within(trendCard).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('a retry in progress cannot be started twice', async () => {
    const user = userEvent.setup();
    let calls = 0;
    const fetchMock = vi.fn((url) => {
      if (!String(url).startsWith('/api/reports/summary')) return Promise.resolve({ ok: true, status: 200, json: async () => trend });
      calls += 1;
      if (calls === 1) return Promise.resolve({ ok: false, status: 500, json: async () => ({ error: 'x' }) });
      return new Promise(() => {}); // the retry never answers
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    const [retry] = await screen.findAllByRole('button', { name: 'Try again' });

    await user.click(retry);
    await user.click(retry);

    expect(calls).toBe(2);
  });

  it('slow response: after 5 seconds it says it is still loading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))); // never answers
    renderPage();
    expect(screen.getAllByText('Loading…')).toHaveLength(3);

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(screen.getAllByText(/Still loading/)).toHaveLength(3);
  });
});
