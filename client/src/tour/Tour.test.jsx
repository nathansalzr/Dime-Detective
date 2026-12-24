import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import Layout from '../components/Layout.jsx';
import ProtectedRoute from '../components/ProtectedRoute.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { GUIDE_OBJECTS } from '../guide3d/GuideScene.jsx';
import BillsPage from '../pages/BillsPage.jsx';
import BudgetsPage from '../pages/BudgetsPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import GoalsPage from '../pages/GoalsPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import TransactionsPage from '../pages/TransactionsPage.jsx';
import { TOUR_STOPS } from './tourStops.js';

const PAGES = {
  '/dashboard': DashboardPage,
  '/transactions': TransactionsPage,
  '/budgets': BudgetsPage,
  '/goals': GoalsPage,
  '/bills': BillsPage,
  '/settings': SettingsPage,
};
const LAST = TOUR_STOPS.length;
const dana = { id: 'u1', name: 'Dana', email: 'dana@example.com', theme: null, onboarding: 'tour' };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

// An account with nothing in it. `data` says how its records load: ok, failing, or never.
function fakeApi({ user = dana, data = 'ok' } = {}) {
  let current = user;
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/me') {
      if (options.method === 'PATCH') current = { ...current, ...JSON.parse(options.body) };
      return json(200, { user: current });
    }
    if (data === 'failing') return json(500, { error: 'Internal server error' });
    if (data === 'never') return new Promise(() => {});
    const path = String(url);
    if (path.startsWith('/api/reports/summary')) return json(200, { month: '2026-12', incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0, byCategory: [] });
    if (path.startsWith('/api/reports/trend')) return json(200, { months: [] });
    if (path.startsWith('/api/insights')) return json(200, { month: '2026-12', clues: [] });
    if (path.startsWith('/api/budgets')) return json(200, { period: '2026-12', budgets: [] });
    if (path.startsWith('/api/bills')) return json(200, { overdue: [], upcoming: [] });
    if (path.startsWith('/api/goals')) return json(200, { goals: [] });
    if (path.startsWith('/api/transactions')) return json(200, { transactions: [], categories: [] });
    return json(200, { status: 'ok' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const savedStages = (fetchMock) =>
  fetchMock.mock.calls.filter(([url, options]) => url === '/api/auth/me' && options?.method === 'PATCH').map(([, options]) => JSON.parse(options.body).onboarding);

let browser; // the router, for what the browser's own Back button does
function Browser() {
  browser = { navigate: useNavigate(), path: useLocation().pathname };
  return null;
}

function renderAt(path, { pages = PAGES } = {}) {
  render(
    <MemoryRouter initialEntries={Array.isArray(path) ? path : [path]}>
      <Browser />
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/welcome" element={<h1>Setup</h1>} />
            <Route element={<Layout />}>
              {Object.entries(pages).map(([to, Page]) => (
                <Route key={to} path={to} element={<Page />} />
              ))}
              <Route path="/elsewhere" element={<h1>Elsewhere</h1>} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const tour = () => screen.queryByRole('dialog', { name: (name) => TOUR_STOPS.some(({ title }) => title === name) });
const atStop = (number) => screen.findByText(`Stop ${number} of ${LAST}`);
const press = (name) => fireEvent.click(within(tour()).getByRole('button', { name }));
const next = () => press('Next');

async function startTour(options) {
  const fetchMock = fakeApi(options);
  renderAt(options?.path ?? '/dashboard', options);
  await atStop(1);
  return fetchMock;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the stops', () => {
  it('use objects the 3D scene knows, and end without a marker', () => {
    for (const { object } of TOUR_STOPS) expect(GUIDE_OBJECTS).toContain(object);
    expect(TOUR_STOPS.filter(({ marker }) => !marker).map(({ id }) => id)).toEqual(['ready']);
  });

  const marked = TOUR_STOPS.filter(({ marker }) => marker);
  describe.each(['ok', 'failing', 'never'])('for an empty account, records loading: %s', (data) => {
    it.each(marked.map(({ id, path, marker }) => [id, path, marker]))('%s is on %s', async (_id, path, marker) => {
      fakeApi({ user: { ...dana, onboarding: 'done' }, data });
      renderAt(path);
      await screen.findByRole('heading', { level: 1 });
      await act(async () => {}); // let the answers arrive
      expect(document.querySelectorAll(`[data-tour="${marker}"]`)).toHaveLength(1);
    });
  });
});

describe('the tour', () => {
  it('goes through every page in order, then saves once that it is done', async () => {
    const fetchMock = await startTour();
    for (const [i, stop] of TOUR_STOPS.entries()) {
      await atStop(i + 1);
      await waitFor(() => expect(browser.path).toBe(stop.path));
      expect(tour()).toHaveAccessibleName(stop.title);
      expect(tour()).toHaveAccessibleDescription(stop.text);
      expect(tour().querySelector('.guide-scene')).toHaveAttribute('data-object', stop.object);
      if (i < LAST - 1) next();
    }
    expect(within(tour()).queryByRole('button', { name: 'Skip tour' })).not.toBeInTheDocument();

    press('Start using Dime Detective');
    await waitFor(() => expect(tour()).not.toBeInTheDocument());
    expect(savedStages(fetchMock)).toEqual(['done']);
    expect(screen.getByRole('main')).toHaveFocus();
    expect(document.documentElement.dataset.touring).toBeUndefined();
  });

  it('starts at the dashboard, wherever the app was opened', async () => {
    await startTour({ path: '/bills' });
    await waitFor(() => expect(browser.path).toBe('/dashboard'));
    expect(screen.getByText('Stop 1 of 9')).toBeInTheDocument();
  });

  it('keeps the same 3D scene from stop to stop', async () => {
    await startTour();
    const scene = tour().querySelector('.guide-scene');
    next();
    await atStop(2);
    expect(tour().querySelector('.guide-scene')).toBe(scene);
  });

  it('goes back, and has no Back on the first stop', async () => {
    await startTour();
    expect(within(tour()).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    next();
    within(tour()).getByRole('button', { name: 'Back' }).focus();
    press('Back');
    await atStop(1);
    // the button that had the focus is gone, but the keyboard is still in the tour
    expect(within(tour()).getByRole('button', { name: 'Next' })).toHaveFocus();
  });

  it('keeps up with quick clicks', async () => {
    const fetchMock = await startTour();
    for (let i = 0; i < 6; i += 1) next();
    press('Back');
    await atStop(6);
    await waitFor(() => expect(browser.path).toBe('/goals'));
    expect(savedStages(fetchMock)).toEqual([]);
  });

  it('a double-click on Next does not close the last stop', async () => {
    const fetchMock = await startTour();
    for (let i = 0; i < LAST - 1; i += 1) next();
    fireEvent.click(within(tour()).getByRole('button', { name: /^Start using/ }), { detail: 2 });
    expect(tour()).toBeInTheDocument();
    expect(savedStages(fetchMock)).toEqual([]);
  });

  it('moves with the arrow keys, but not past the ends or with Alt (the browser’s Back)', async () => {
    const fetchMock = await startTour();
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    await atStop(1);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    await atStop(3);
    fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true });
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    await atStop(2);
    for (let i = 0; i < LAST + 3; i += 1) fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    await atStop(LAST);
    expect(savedStages(fetchMock)).toEqual([]);
  });

  it.each([
    ['Skip tour', () => press('Skip tour')],
    ['Escape (the browser closes the dialog)', () => act(() => tour().close())],
  ])('%s ends it for good, on the page it is on', async (_name, leave) => {
    const fetchMock = await startTour();
    for (let i = 0; i < 3; i += 1) next();
    await waitFor(() => expect(browser.path).toBe('/transactions'));
    leave();
    await waitFor(() => expect(tour()).not.toBeInTheDocument());
    expect(savedStages(fetchMock)).toEqual(['done']);
    expect(browser.path).toBe('/transactions');
  });

  it('keeps the focus when it changes the page', async () => {
    await startTour();
    for (let i = 0; i < 3; i += 1) next();
    await screen.findByRole('heading', { name: 'Transactions', level: 1, hidden: true });
    expect(tour()).toContainElement(document.activeElement);
  });

  it('reads out each stop from one live region', async () => {
    await startTour();
    const region = tour().querySelector('[aria-live="polite"]');
    expect(region).toHaveAttribute('aria-atomic', 'true');
    next();
    expect(region).toHaveTextContent(`Stop 2 of ${LAST}${TOUR_STOPS[1].title}${TOUR_STOPS[1].text}`);
  });

  describe('the browser’s Back button', () => {
    it('goes back to the stop on that page', async () => {
      const fetchMock = await startTour();
      for (let i = 0; i < 3; i += 1) next();
      await waitFor(() => expect(browser.path).toBe('/transactions'));
      act(() => browser.navigate(-1));
      await atStop(3);
      expect(browser.path).toBe('/dashboard');
      expect(savedStages(fetchMock)).toEqual([]);
    });

    it('ends the tour on a page it does not visit', async () => {
      const fetchMock = await startTour({ path: '/elsewhere' });
      await waitFor(() => expect(browser.path).toBe('/dashboard'));
      act(() => browser.navigate(-1));
      await waitFor(() => expect(tour()).not.toBeInTheDocument());
      expect(browser.path).toBe('/elsewhere');
      expect(savedStages(fetchMock)).toEqual(['done']);
    });
  });

  it('is not there for people who finished it, or joined before there was one', async () => {
    for (const onboarding of ['done', undefined]) {
      fakeApi({ user: { ...dana, onboarding } });
      renderAt('/dashboard');
      await screen.findAllByRole('heading', { name: 'Dashboard' });
      await act(async () => {});
      expect(tour()).not.toBeInTheDocument();
    }
  });

  it('starts again from the menu, which closes first', async () => {
    const fetchMock = fakeApi({ user: { ...dana, onboarding: 'done' } });
    renderAt('/budgets');
    await userEvent.click(await screen.findByRole('button', { name: 'Menu' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Take the tour' }));

    await atStop(1);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    expect(document.documentElement.dataset.menu).toBeUndefined();
    expect(savedStages(fetchMock)).toEqual(['tour']);
    await waitFor(() => expect(browser.path).toBe('/dashboard'));
  });
});

// jsdom has no layout, so these give the marked elements a size.
describe('the spotlight', () => {
  const spot = () => tour().querySelector('.tour__spot');

  beforeEach(() => {
    const size = (name, value) => vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(function read() {
      return this.dataset.tour ? value : 0;
    });
    size('offsetTop', 200);
    size('offsetLeft', 40);
    size('offsetWidth', 500);
    size('offsetHeight', 160);
  });

  it('is around the marked element', async () => {
    await startTour();
    await waitFor(() => expect(spot()).toHaveStyle({ left: '32px', width: '516px', height: '176px' }));
  });

  it('without its element, the card stands alone in the middle and Next still works', async () => {
    const Empty = () => <h1>Nothing here</h1>;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await startTour({ pages: { ...PAGES, '/transactions': Empty } });
    for (let i = 0; i < 3; i += 1) next();
    await atStop(4);
    act(() => vi.advanceTimersByTime(4500));
    expect(spot()).toHaveClass('tour__spot--none');
    expect(tour().querySelector('.tour__card')).toHaveStyle({ left: `${window.innerWidth / 2}px`, top: `${window.innerHeight / 2}px` });

    next();
    await atStop(5);
    await waitFor(() => expect(spot()).not.toHaveClass('tour__spot--none'));
  });
});
