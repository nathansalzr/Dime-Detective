import { vi } from 'vitest';
import { screen } from '@testing-library/react';
import { NEW_OPTION } from '../components/CategorySelect.jsx';

export const TEST_CATEGORIES = ['Food', 'Paycheck', 'Rent'];

// Installs `fetchMock` as the API, but answers the category menu's own request
// (GET /api/transactions/categories) first. The menu's request never reaches
// `fetchMock`, so tests that count calls still only see the requests they care about.
export function stubFetchWithCategories(fetchMock, categories = TEST_CATEGORIES) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url, options) =>
      String(url) === '/api/transactions/categories'
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ categories }) })
        : fetchMock(url, options),
    ),
  );
  return fetchMock;
}

// Picks a category like a user would: from the menu if it's there, otherwise through
// "New category…". `within` limits the search to one form (e.g. an edit form).
export async function chooseCategory(user, name, within = screen) {
  const menu = within.getByLabelText('Category');
  await within.findAllByRole('option', { name: NEW_OPTION }); // wait for the menu to load
  const existing = [...menu.options].some((o) => o.value === name);
  if (existing) {
    await user.selectOptions(menu, name);
    return;
  }
  await user.selectOptions(menu, NEW_OPTION);
  await user.type(within.getByLabelText('New category name'), name);
}
