import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CategorySelect, { NEW_OPTION } from './CategorySelect.jsx';

// The menu reads its choices from GET /api/transactions/categories.
function fakeApi({ categories = ['Coffee', 'Food', 'Rent'], fail = false } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail ? { ok: false, status: 500, json: async () => ({ error: 'x' }) } : { ok: true, status: 200, json: async () => ({ categories }) },
    ),
  );
}

// A parent that holds the value, like TransactionForm does; `seen` records every onChange.
function Harness({ initial = '', seen = [] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CategorySelect
        value={value}
        onChange={(v) => {
          seen.push(v);
          setValue(v);
        }}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const options = () => within(screen.getByLabelText('Category')).getAllByRole('option').map((o) => o.textContent);
const value = () => screen.getByTestId('value').textContent;

afterEach(() => vi.unstubAllGlobals());

describe('CategorySelect', () => {
  it("lists the user's categories A to Z, then New category…", async () => {
    fakeApi({ categories: ['Rent', 'Coffee', 'Food'] });
    render(<Harness />);

    await screen.findByRole('option', { name: 'Coffee' });
    expect(options()).toEqual(['Choose a category…', 'Coffee', 'Food', 'Rent', NEW_OPTION]);
  });

  it('picking a category sets it', async () => {
    const user = userEvent.setup();
    fakeApi();
    render(<Harness />);
    await screen.findByRole('option', { name: 'Food' });

    await user.selectOptions(screen.getByLabelText('Category'), 'Food');

    expect(value()).toBe('Food');
  });

  it('when editing, the current category is selected even if it is not in the list', async () => {
    fakeApi();
    render(<Harness initial="Old hobby" />);

    await screen.findByRole('option', { name: 'Coffee' });
    expect(screen.getByLabelText('Category')).toHaveValue('Old hobby');
    expect(options()).toContain('Old hobby');
  });

  it('when editing, the original category stays in the menu after picking something else', async () => {
    const user = userEvent.setup();
    fakeApi(); // the list doesn't have "Trip" (e.g. a goal name, which the server leaves out)
    render(<Harness initial="Trip" />);
    await screen.findByRole('option', { name: 'Food' });

    await user.selectOptions(screen.getByLabelText('Category'), 'Food');
    expect(options()).toContain('Trip');
    await user.selectOptions(screen.getByLabelText('Category'), NEW_OPTION);
    await user.click(screen.getByRole('button', { name: 'Choose from list' }));
    await user.selectOptions(screen.getByLabelText('Category'), 'Trip');

    expect(value()).toBe('Trip');
  });

  it('when editing, a category already in the list (other capitals) is not shown twice', async () => {
    fakeApi({ categories: ['Food', 'Rent'] });
    render(<Harness initial="food" />);

    await screen.findByRole('option', { name: 'Rent' });
    expect(options().filter((o) => o.toLowerCase() === 'food')).toEqual(['food']);
    expect(screen.getByLabelText('Category')).toHaveValue('food');
  });

  it('New category… shows a name box, and what is typed becomes the category', async () => {
    const user = userEvent.setup();
    fakeApi();
    render(<Harness />);
    await screen.findByRole('option', { name: 'Food' });

    await user.selectOptions(screen.getByLabelText('Category'), NEW_OPTION);
    const box = screen.getByLabelText('New category name');
    expect(box).toHaveFocus();
    await user.type(box, '  Books');

    expect(value()).toBe('Books');
  });

  it('typing a name the user already has (any capitals) uses the existing spelling', async () => {
    const user = userEvent.setup();
    fakeApi();
    render(<Harness />);
    await screen.findByRole('option', { name: 'Food' });

    await user.selectOptions(screen.getByLabelText('Category'), NEW_OPTION);
    await user.type(screen.getByLabelText('New category name'), 'food');

    expect(value()).toBe('Food');
    expect(screen.getByText(/You already have “Food”/)).toBeInTheDocument();
  });

  it('Choose from list goes back to the menu and clears the typed name', async () => {
    const user = userEvent.setup();
    fakeApi();
    render(<Harness />);
    await screen.findByRole('option', { name: 'Food' });
    await user.selectOptions(screen.getByLabelText('Category'), NEW_OPTION);
    await user.type(screen.getByLabelText('New category name'), 'Books');

    await user.click(screen.getByRole('button', { name: 'Choose from list' }));

    expect(screen.queryByLabelText('New category name')).not.toBeInTheDocument();
    expect(value()).toBe('');
  });

  it('if the categories cannot load, it still offers the starter list and New category…', async () => {
    fakeApi({ fail: true });
    render(<Harness />);

    await screen.findByRole('option', { name: 'Food' });
    expect(options()).toContain('Paycheck');
    expect(options()).toContain(NEW_OPTION);
  });
});
