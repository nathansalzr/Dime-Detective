import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CaseFilesPanel from './CaseFilesPanel.jsx';

const clues = [
  { id: 'over-budget', title: 'Over budget', severity: 'high', reason: 'Food is $12.50 over its $100.00 limit.' },
  { id: 'spending-jump', title: 'Biggest spending jump', severity: 'medium', reason: 'Food spending jumped from $100.00 last month to $250.00 (+150%).' },
];

const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });

afterEach(() => vi.unstubAllGlobals());

describe('CaseFilesPanel (US-9)', () => {
  it('AC3: asks for that month and lists each clue with its title and severity', async () => {
    const fetchMock = vi.fn(async () => answer(200, { month: '2026-11', clues }));
    vi.stubGlobal('fetch', fetchMock);
    render(<CaseFilesPanel month="2026-11" />);

    const list = await screen.findByRole('list', { name: 'Open cases' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Over budget');
    expect(items[0]).toHaveTextContent('High');
    expect(items[1]).toHaveTextContent('Medium');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/insights?month=2026-11');
  });

  it('AC2: each clue says why it was flagged', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, { month: '2026-11', clues })));
    render(<CaseFilesPanel month="2026-11" />);

    expect(await screen.findByText('Food is $12.50 over its $100.00 limit.')).toBeInTheDocument();
    expect(screen.getByText('Food spending jumped from $100.00 last month to $250.00 (+150%).')).toBeInTheDocument();
  });

  it('AC4: no clues shows "No open cases" instead of an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, { month: '2026-11', clues: [] })));
    render(<CaseFilesPanel month="2026-11" />);

    expect(await screen.findByText(/No open cases/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('if the insights fail to load, it says so and offers Try again', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(500, { error: 'Internal server error' }))
      .mockResolvedValue(answer(200, { month: '2026-11', clues }));
    vi.stubGlobal('fetch', fetchMock);
    render(<CaseFilesPanel month="2026-11" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The server had a problem');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('list', { name: 'Open cases' })).toBeInTheDocument();
  });
});
