import { chooseCategory, stubFetchWithCategories } from '../test/categoryMenu.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import ProtectedRoute from '../components/ProtectedRoute.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import WelcomePage from './WelcomePage.jsx';

// The 3D scene has its own tests; here it only matters which object it is asked for.
vi.mock('../guide3d/GuideScene.jsx', () => ({ default: ({ object }) => <div data-testid="scene">{object}</div> }));

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const month = new Date().toLocaleDateString('en-CA').slice(0, 7);

// Fake API: remembers the account like the server does. `answer(url, options)` can answer a
// request first, to make it fail or wait.
function fakeApi({ onboarding, answer } = {}) {
  let user = { id: 'u1', name: 'Dana', email: 'dana@example.com', theme: null, onboarding };
  const fetchMock = vi.fn(async (url, options = {}) => {
    const special = await answer?.(url, options);
    if (special) return special;
    if (options.method === 'PATCH') user = { ...user, ...JSON.parse(options.body) };
    if (url === '/api/auth/me') return json(200, { user });
    return json(201, { transaction: { id: 't' }, budget: { id: 'b' }, bill: { id: 'l' }, goal: { id: 'g' } });
  });
  return stubFetchWithCategories(fetchMock);
}

const sent = (fetchMock, method, url) =>
  fetchMock.mock.calls.filter(([u, options]) => u === url && options?.method === method).map(([, options]) => JSON.parse(options.body));
const stages = (fetchMock) => sent(fetchMock, 'PATCH', '/api/auth/me').map((body) => body.onboarding);

function open(path = '/dashboard') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const heading = (name) => screen.findByRole('heading', { level: 1, name });
const press = (user, name) => user.click(screen.getByRole('button', { name }));

async function addBudget(user) {
  await chooseCategory(user, 'Food');
  await user.type(screen.getByLabelText('Monthly limit ($)'), '100');
  await press(user, 'Add budget');
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('the setup of a new account', () => {
  it('opens at the top, also from a page that was scrolled down', async () => {
    fakeApi({ onboarding: 'look' });
    document.documentElement.scrollTop = 500;
    open('/welcome');

    await heading('Welcome, Dana');
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it('goes through every step, saves each record once and ends on the dashboard', async () => {
    const fetchMock = fakeApi({ onboarding: 'look' });
    const user = open();

    expect(await heading('Welcome, Dana')).not.toHaveFocus();
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();
    expect(screen.getByTestId('scene')).toHaveTextContent('dime');
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    await press(user, 'Next');

    expect(await heading('Log your first clue')).toHaveFocus();
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
    expect(screen.getByTestId('scene')).toHaveTextContent('coins');
    await user.type(screen.getByLabelText('Amount ($)'), '12.50');
    await chooseCategory(user, 'Food');
    await press(user, 'Add transaction');

    expect(await heading('Set a budget')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Transaction added.');
    expect(screen.getByTestId('scene')).toHaveTextContent('budget');
    await addBudget(user);

    expect(await heading('Add a bill')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Budget added.');
    expect(screen.getByTestId('scene')).toHaveTextContent('calendar');
    await user.type(screen.getByLabelText('Name'), 'Rent');
    await user.type(screen.getByLabelText('Amount ($)'), '1200');
    fireEvent.change(screen.getByLabelText('Next due date'), { target: { value: '2099-01-15' } });
    await press(user, 'Add bill');

    expect(await heading('Name a savings goal')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Bill added.');
    expect(screen.getByTestId('scene')).toHaveTextContent('goal');
    await user.type(screen.getByLabelText('Goal name'), 'Laptop');
    await user.type(screen.getByLabelText('Target amount ($)'), '900');
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2099-06-01' } });
    await press(user, 'Create goal');

    expect(await heading('Dashboard')).toBeInTheDocument();
    expect(sent(fetchMock, 'POST', '/api/transactions')).toEqual([expect.objectContaining({ amount: '12.50', type: 'expense', category: 'Food' })]);
    expect(sent(fetchMock, 'POST', '/api/budgets')).toEqual([{ category: 'Food', limit: '100', period: month }]);
    expect(sent(fetchMock, 'POST', '/api/bills')).toEqual([{ name: 'Rent', amount: '1200', dueDate: '2099-01-15', frequency: 'monthly' }]);
    expect(sent(fetchMock, 'POST', '/api/goals')).toEqual([{ name: 'Laptop', targetAmount: '900', deadline: '2099-06-01' }]);
    expect(stages(fetchMock)).toEqual(['transaction', 'budget', 'bill', 'goal', 'tour']);
  }, 20_000); // many clicks and letters in one go, slow on a busy computer

  it('opens at the step the account remembers', async () => {
    fakeApi({ onboarding: 'bill' });
    open();
    expect(await heading('Add a bill')).not.toHaveFocus();
    expect(screen.getByText('Step 4 of 5')).toBeInTheDocument();
  });

  it('can skip a step and go back, without saving anything', async () => {
    const fetchMock = fakeApi({ onboarding: 'transaction' });
    const user = open();
    await heading('Log your first clue');

    await press(user, 'Skip this step');
    expect(await heading('Set a budget')).toHaveFocus();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await press(user, 'Back');
    expect(await heading('Log your first clue')).toHaveFocus();

    expect(stages(fetchMock)).toEqual(['budget', 'transaction']);
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  });

  it.each(['look', 'transaction', 'budget', 'bill', 'goal'])('can be skipped as a whole from the %s step', async (onboarding) => {
    const fetchMock = fakeApi({ onboarding });
    const user = open();
    await user.click(await screen.findByRole('button', { name: 'Skip setup' }));

    expect(await heading('Dashboard')).toBeInTheDocument();
    expect(stages(fetchMock)).toEqual(['done']);
  });

  it('stays on the step when the record is refused', async () => {
    const fetchMock = fakeApi({
      onboarding: 'budget',
      answer: (url) => url === '/api/budgets' && json(409, { error: 'You already have a Food budget' }),
    });
    const user = open();
    await heading('Set a budget');
    await addBudget(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a Food budget');
    expect(screen.getByRole('heading', { name: 'Set a budget' })).toBeInTheDocument();
    expect(screen.getByLabelText('Monthly limit ($)')).toHaveValue('100');
    expect(stages(fetchMock)).toEqual([]);
    await press(user, 'Skip this step');
    expect(await heading('Add a bill')).toBeInTheDocument();
  });

  it('goes on when the step itself could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeApi({ onboarding: 'look', answer: (_url, options) => options.method === 'PATCH' && json(500, { error: 'Oops' }) });
    const user = open();
    await heading('Welcome, Dana');
    await press(user, 'Next');
    expect(await heading('Log your first clue')).toBeInTheDocument();
    console.error.mockRestore();
  });

  it.each([
    ['Back', 'Log your first clue'],
    ['Skip setup', 'Dashboard'],
  ])('a slow save does not pull anybody away after %s', async (button, title) => {
    let finish;
    const fetchMock = fakeApi({
      onboarding: 'budget',
      answer: (url) => url === '/api/budgets' && new Promise((resolve) => (finish = () => resolve(json(201, { budget: {} })))),
    });
    const user = open();
    await heading('Set a budget');
    await addBudget(user);
    await press(user, button);
    await heading(title);

    finish();
    if (button === 'Back') await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Budget added.'));
    else await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(stages(fetchMock)).toHaveLength(1);
  });
});

describe('the look step', () => {
  it('shows a theme at once, saves it to the account and waits for the answer', async () => {
    let finish;
    const fetchMock = fakeApi({
      onboarding: 'look',
      answer: (_url, options) => options.body?.includes('dracula') && new Promise((resolve) => (finish = () => resolve(null))),
    });
    const user = open();
    await heading('Welcome, Dana');
    await press(user, 'Dracula');

    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip setup' })).toBeDisabled();
    finish();

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Theme saved to your account.'));
    expect(sent(fetchMock, 'PATCH', '/api/auth/me')).toEqual([{ theme: 'dracula', onboarding: 'look' }]);
    await press(user, 'Next');
    expect(await heading('Log your first clue')).toBeInTheDocument();
  });

  it('goes back to the old theme when it could not be saved, and lets them go on', async () => {
    fakeApi({ onboarding: 'look', answer: (_url, options) => options.body?.includes('theme') && json(500, { error: 'Oops' }) });
    const user = open();
    await heading('Welcome, Dana');
    await press(user, 'Monokai');

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your theme, so it's back to Detective.");
    expect(document.documentElement.dataset.theme).toBe('detective');
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });
});

it.each(['tour', 'done', undefined])('never shows the setup at stage %s', async (onboarding) => {
  fakeApi({ onboarding });
  open('/welcome');
  expect(await heading('Dashboard')).toBeInTheDocument();
});
