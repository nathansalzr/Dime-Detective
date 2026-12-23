import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CaseFilesPanel from './CaseFilesPanel.jsx';

const finding = (over = {}) => ({
  id: 'category-high.9f2c4e1ab03d5c77.2026-11',
  kind: 'category-high',
  severity: 'medium',
  title: 'Food is above your normal month',
  summary: '$310.00 is recorded for Food in November 2026. A typical month is $200.00.',
  confidence: { level: 'high', basis: 'Based on 6 months' },
  evidence: [
    { label: 'Typical month', value: '$200.00' },
    { label: 'This month', value: '$310.00' },
  ],
  method: 'Flagged because this month reached $260.00, which is well above your usual range.',
  dismissible: true,
  feedback: null,
  relatedClue: null,
  ...over,
});
const second = (over) => finding({ id: 'unusual-charge.0123456789abcdef.abc', kind: 'unusual-charge', title: 'Unusually large Tools charge', ...over });

const forecast = {
  expectedCents: 102000,
  lowCents: 98000,
  highCents: 118000,
  title: 'Where this month may end',
  summary: 'Your past months would put November 2026 between $980.00 and $1,180.00, with $1,020.00 in the middle.',
  confidence: { level: 'low', basis: 'Based on 3 months' },
  evidence: [{ label: 'Recorded so far', value: '$600.00' }],
  method: 'What is recorded. The real total can fall outside this range.',
};

const body = (over = {}) => ({
  month: '2026-11',
  asOf: '2026-11-18',
  history: { state: 'ready', monthsUsed: 6, monthsNeeded: 3 },
  forecast: null,
  findings: [finding()],
  feedbackCount: 0,
  ...over,
});

const answer = (status, data) => ({ ok: status < 400, status, json: async () => data });
const clue = { id: 'over-budget', title: 'Over budget', severity: 'high', reason: 'Food is $12.50 over its $100.00 limit.' };

// A pretend API. `findings` is the GET answer; `feedback` answers POST and DELETE.
function show({ findings = answer(200, body()), feedback = () => answer(200, { feedbackCount: 1 }), clues = [clue] } = {}) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      const method = options.method ?? 'GET';
      calls.push({ method, url, body: options.body && JSON.parse(options.body) });
      if (method !== 'GET') return feedback(method, url);
      if (url.startsWith('/api/insights/findings')) return typeof findings === 'function' ? findings() : findings;
      return answer(200, { month: '2026-11', clues });
    }),
  );
  render(<CaseFilesPanel month="2026-11" />);
  return calls;
}
// The same, with the short list swapped for the full cards.
async function showDetails(options) {
  const calls = show(options);
  await userEvent.click(await screen.findByRole('button', { name: /^Show details/ }));
  return calls;
}
const sent = (calls) => calls.filter((c) => c.method !== 'GET');
const card = (title = 'Food is above your normal month') => screen.getByText(title).closest('li');
const press = (name, scope = screen) => userEvent.click(scope.getByRole('button', { name }));

afterEach(() => vi.unstubAllGlobals());

describe('what the panel shows', () => {
  it.each([
    ['none', { state: 'none', monthsUsed: 0, monthsNeeded: 3 }, 'Add transactions and Case Files will start learning what is normal for you.'],
    ['learning', { state: 'learning', monthsUsed: 1, monthsNeeded: 3 }, 'Still learning your habits: 1 of 3 full months so far.'],
    ['ready', { state: 'ready', monthsUsed: 6, monthsNeeded: 3 }, 'Nothing stands out against your own history.'],
  ])('%s, without findings', async (_, history, text) => {
    const calls = show({ findings: answer(200, body({ history, findings: [] })) });

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start fresh' })).not.toBeInTheDocument();
    expect(calls.map((c) => c.url)).toEqual(['/api/insights?month=2026-11', '/api/insights/findings?month=2026-11']);
  });

  it('findings can appear while still learning', async () => {
    await showDetails({ findings: answer(200, body({ history: { state: 'learning', monthsUsed: 2, monthsNeeded: 3 } })) });

    expect(await screen.findByText('Still learning your habits: 2 of 3 full months so far.')).toBeInTheDocument();
    expect(card()).toBeInTheDocument();
  });

  it('a finding with its severity, confidence and evidence', async () => {
    await showDetails();
    await screen.findByText('Food is above your normal month');

    expect(card()).toHaveTextContent('Medium');
    expect(card()).toHaveTextContent('Based on 6 months');
    expect(card()).toHaveTextContent('$310.00 is recorded for Food in November 2026. A typical month is $200.00.');
    expect(screen.queryByText('Nothing stands out against your own history.')).not.toBeInTheDocument();
    expect(card()).not.toHaveTextContent('Also listed above');
  });

  it('low confidence is an "Early sign", and the forecast is shown when there is one', async () => {
    await showDetails({ findings: answer(200, body({ forecast })) });

    expect(await screen.findByText(forecast.summary)).toBeInTheDocument();
    expect(screen.getByText('Where this month may end')).toBeInTheDocument();
    expect(screen.getByText(/Early sign/)).toHaveTextContent('Based on 3 months');
    expect(screen.getByText(/can fall outside this range/)).toBeInTheDocument();
  });

  it('says when the four checks already list the same thing', async () => {
    await showDetails({ findings: answer(200, body({ findings: [finding({ relatedClue: 'spending-jump' })] })) });

    expect(await screen.findByText('Also listed above as Biggest spending jump')).toBeInTheDocument();
  });

  it('text from the user is shown as typed, never as HTML', async () => {
    show({ findings: answer(200, body({ findings: [finding({ title: '<img src=x onerror=alert(1)> looks recurring' })] })) });

    expect(await screen.findByText('<img src=x onerror=alert(1)> looks recurring')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('the evidence is a native disclosure, so it opens by keyboard', async () => {
    await showDetails();
    const summary = await screen.findByText('Why this was flagged');
    const details = summary.closest('details');

    expect(summary.tagName).toBe('SUMMARY');
    expect(summary).not.toHaveAttribute('tabindex', '-1');
    expect(details).not.toHaveAttribute('open');
    expect(details).toHaveTextContent('Typical month$200.00');
    expect(details).toHaveTextContent('Flagged because this month reached $260.00');
  });
});

describe('the short list', () => {
  const many = ['A', 'B', 'C', 'D', 'E'].map((name) => finding({ id: `unusual-charge.0123456789abcdef.${name}`, title: `Finding ${name}` }));
  const brief = () => within(screen.getByRole('list', { name: 'Findings in brief' })).getAllByRole('listitem');

  it('comes first: the forecast and the top three on a line each, and how many more there are', async () => {
    show({ findings: answer(200, body({ forecast, findings: many })) });

    const toggle = await screen.findByRole('button', { name: 'Show details and 2 more' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(brief()).toHaveLength(4);
    expect(brief()[0]).toHaveTextContent('Where this month may end$980.00 to $1,180.00 · Early sign');
    expect(brief()[1]).toHaveTextContent('Finding A');
    expect(brief()[3]).toHaveTextContent('Finding C');
    expect(brief()[1]).toHaveTextContent('$310.00 is recorded for Food');
    expect(brief()[1]).toHaveTextContent('Medium');
    expect(screen.queryByRole('button', { name: 'Useful' })).not.toBeInTheDocument();
    // it sits before the list, so keyboard and screen reader users meet it first
    expect(toggle.compareDocumentPosition(brief()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens to every full card and closes again by keyboard, with focus staying on the button', async () => {
    const user = userEvent.setup();
    show({ findings: answer(200, body({ forecast, findings: many })) });
    const toggle = await screen.findByRole('button', { name: 'Show details and 2 more' });

    toggle.focus();
    await user.keyboard('{Enter}');

    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Show less');
    expect(within(screen.getByRole('list', { name: 'Findings' })).getAllByRole('button', { name: 'Useful' })).toHaveLength(5);
    expect(screen.queryByRole('list', { name: 'Findings in brief' })).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(toggle).toHaveFocus();
    expect(brief()).toHaveLength(4);
  });

  it('never leaves out the four checks, or a finding that cannot be dismissed', async () => {
    const clues = ['one', 'two', 'three', 'four'].map((id) => ({ ...clue, id, title: `Check ${id}` }));
    const findings = [...many.slice(0, 4), finding({ id: 'bill-upcoming.0123456789abcdef.x', title: 'Rent is due soon', dismissible: false })];
    show({ clues, findings: answer(200, body({ findings })) });

    expect(await screen.findByRole('button', { name: 'Show details and 1 more' })).toBeInTheDocument();
    expect(brief().map((row) => row.querySelector('.case__title').textContent)).toEqual(['Finding A', 'Finding B', 'Finding C', 'Rent is due soon']);
    expect(within(screen.getByRole('list', { name: 'Open cases' })).getAllByRole('listitem')).toHaveLength(4);
  });

  it('an early sign says so', async () => {
    show({ findings: answer(200, body({ findings: [finding({ confidence: { level: 'low', basis: 'Based on 3 months' } }), second()] })) });

    expect(await screen.findByRole('button', { name: 'Show details' })).toBeInTheDocument();
    expect(brief()[0]).toHaveTextContent('Early sign');
    expect(brief()[1]).not.toHaveTextContent('Early sign');
  });

  it('leaves out what was dismissed, and the details still offer Undo', async () => {
    await showDetails();
    await press('Dismiss', within(card()));
    await screen.findByRole('button', { name: 'Undo' });

    await press('Show less');
    expect(screen.getByText('You dismissed everything here.')).toBeInTheDocument();

    await press('Show details');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('with nothing to open there is no button, and earlier answers can still be cleared', async () => {
    show({ findings: answer(200, body({ findings: [], feedbackCount: 2 })) });

    expect(await screen.findByRole('button', { name: 'Start fresh' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show/ })).not.toBeInTheDocument();
  });
});

describe('when loading fails', () => {
  it('the clues still show, and Try again loads the findings', async () => {
    let up = false;
    show({ findings: () => (up ? answer(200, body()) : answer(500, { error: 'x' })) });

    expect(await screen.findByRole('alert')).toHaveTextContent('The server had a problem');
    expect(screen.getByRole('list', { name: 'Open cases' })).toHaveTextContent('Over budget');

    up = true;
    await press('Try again');
    expect(await screen.findByText('Food is above your normal month')).toBeInTheDocument();
  });

  it('findings are not requested until the clues have loaded', async () => {
    const fetchMock = vi.fn(async () => answer(500, { error: 'x' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<CaseFilesPanel month="2026-11" />);
    await screen.findByRole('alert');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Useful', () => {
  it('turns on and off again, and "Start fresh" follows the count', async () => {
    const calls = await showDetails({ feedback: (method) => answer(200, { feedbackCount: method === 'POST' ? 1 : 0 }) });
    await screen.findByText('Food is above your normal month');
    const useful = () => screen.getByRole('button', { name: 'Useful' });
    expect(useful()).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(useful());
    await waitFor(() => expect(useful()).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeInTheDocument();

    await userEvent.click(useful());
    await waitFor(() => expect(useful()).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.queryByRole('button', { name: 'Start fresh' })).not.toBeInTheDocument();

    const { id } = finding();
    expect(sent(calls)).toEqual([
      { method: 'POST', url: '/api/insights/feedback', body: { findingId: id, verdict: 'useful' } },
      { method: 'DELETE', url: `/api/insights/feedback/${id}`, body: undefined },
    ]);
  });

  it('starts pressed when the server says so', async () => {
    await showDetails({ findings: answer(200, body({ findings: [finding({ feedback: 'useful' })], feedbackCount: 1 })) });
    expect(await screen.findByRole('button', { name: 'Useful' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Dismiss', () => {
  it('by keyboard: the card becomes one line, focus moves to Undo, and Undo brings it back', async () => {
    const user = userEvent.setup();
    const calls = await showDetails({ findings: answer(200, body({ findings: [finding(), second()] })) });
    await screen.findByText('Food is above your normal month');
    const list = screen.getByRole('list', { name: 'Findings' });

    within(card()).getByRole('button', { name: 'Dismiss' }).focus();
    await user.keyboard('{Enter}');

    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(undo).toHaveFocus();
    expect(screen.getByText('Dismissed: Food is above your normal month')).toBeInTheDocument();
    expect(undo.closest('li')).not.toHaveTextContent('Why this was flagged');
    // it keeps its place, and nothing was loaded again
    expect(within(list).getAllByRole('listitem')[1]).toHaveTextContent('Unusually large Tools charge');
    expect(calls.filter((c) => c.url.includes('/findings'))).toHaveLength(1);

    await user.keyboard('{Enter}');

    await waitFor(() => expect(within(card()).getByRole('button', { name: 'Dismiss' })).toHaveFocus());
    expect(within(card()).getByRole('button', { name: 'Useful' })).toHaveAttribute('aria-pressed', 'false');
    expect(sent(calls).map((c) => c.method)).toEqual(['POST', 'DELETE']);
    expect(sent(calls)[0].body.verdict).toBe('dismiss');
  });

  it('is not offered when the finding cannot be dismissed', async () => {
    await showDetails({ findings: answer(200, body({ findings: [finding({ dismissible: false })] })) });
    await screen.findByRole('button', { name: 'Useful' });
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  it('a failed save keeps the card and says so on it', async () => {
    await showDetails({ findings: answer(200, body({ findings: [finding(), second()] })), feedback: () => answer(500, { error: 'secret details' }) });
    await screen.findByText('Food is above your normal month');

    await press('Dismiss', within(card()));

    const alert = await within(card()).findByRole('alert');
    expect(alert).not.toHaveTextContent('secret details');
    expect(within(card()).getByRole('button', { name: 'Dismiss' })).toBeEnabled();
    expect(within(card('Unusually large Tools charge')).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start fresh' })).not.toBeInTheDocument();
  });

  it('cannot be pressed twice while it is being saved', async () => {
    const calls = await showDetails({ feedback: () => new Promise(() => {}) });
    const dismiss = await screen.findByRole('button', { name: 'Dismiss' });

    await userEvent.click(dismiss);
    await userEvent.click(dismiss);

    expect(screen.getByRole('button', { name: 'Useful' })).toBeDisabled();
    expect(sent(calls)).toHaveLength(1);
  });
});

describe('Start fresh', () => {
  it('clears everything, hides itself and loads the findings again', async () => {
    let cleared = false;
    const useful = () => body({ findings: [finding({ feedback: cleared ? null : 'useful' }), second()], feedbackCount: cleared ? 0 : 1 });
    const calls = await showDetails({
      findings: () => answer(200, useful()),
      feedback: (method, url) => {
        if (method === 'DELETE' && url === '/api/insights/feedback') {
          cleared = true;
          return { ok: true, status: 204, json: async () => Promise.reject(new SyntaxError('no body')) };
        }
        return answer(200, { feedbackCount: 2 });
      },
    });
    await screen.findByText('Food is above your normal month');
    await press('Dismiss', within(card('Unusually large Tools charge')));
    await screen.findByText('Dismissed: Unusually large Tools charge');

    await press('Start fresh');

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Start fresh' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Compared with your own history' })).toHaveFocus(); // the pressed button is gone
    await waitFor(() => expect(calls.filter((c) => c.url.includes('/findings'))).toHaveLength(2));
    expect(screen.queryByText(/^Dismissed:/)).not.toBeInTheDocument();
    for (const button of screen.getAllByRole('button', { name: 'Useful' })) expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('a failure is shown and changes nothing', async () => {
    await showDetails({ findings: answer(200, body({ feedbackCount: 3 })), feedback: () => answer(500, { error: 'x' }) });
    await screen.findByText('Food is above your normal month');

    await press('Start fresh');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeEnabled();
  });
});
