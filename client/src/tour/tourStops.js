// The stops of the guided tour, in the order of the header's tabs. `marker` is the
// data-tour attribute of the real element a stop points at (null: no element, only the card),
// and `object` is the 3D object on the card (GUIDE_OBJECTS in guide3d/GuideScene.jsx).
// Only describe what a page really does, and check the text when that page changes.
export const TOUR_STOPS = [
  {
    id: 'totals',
    path: '/dashboard',
    marker: 'totals',
    object: 'chart',
    title: 'Your month at a glance',
    text: 'Money in, money out, what you saved to goals, and what is left. It adds itself up from your transactions.',
  },
  {
    id: 'case-files',
    path: '/dashboard',
    marker: 'case-files',
    object: 'folder',
    title: 'Case Files',
    text: 'Clues worth a look, like a budget you went over or a bill that is due. Each one says why it is there.',
  },
  {
    id: 'charts',
    path: '/dashboard',
    marker: 'charts',
    object: 'chart',
    title: 'Follow the money',
    text: 'See which categories took the most this month, and how your last six months compare.',
  },
  {
    id: 'transactions',
    path: '/transactions',
    marker: 'transactions',
    object: 'coins',
    title: 'Transactions',
    text: 'Add what you earn and spend here. Your list is below, where you can edit or delete anything.',
  },
  {
    id: 'budgets',
    path: '/budgets',
    marker: 'budgets',
    object: 'budget',
    title: 'Budgets',
    text: 'Set a monthly limit for a category. A bar shows how much is left and warns you when you go over.',
  },
  {
    id: 'goals',
    path: '/goals',
    marker: 'goals',
    object: 'goal',
    title: 'Savings Goals',
    text: 'Name something to save for, with an amount and a deadline. Then add money to it and watch it grow.',
  },
  {
    id: 'bills',
    path: '/bills',
    marker: 'bills',
    object: 'calendar',
    title: 'Bills',
    text: 'List the bills that keep coming back. Mark one paid and it is recorded as an expense, with the next due date set.',
  },
  {
    id: 'settings',
    path: '/settings',
    marker: 'settings',
    object: 'gear',
    title: 'Settings',
    text: 'Change your name, theme, motion or password on this page. This card brings the tour back.',
  },
  {
    id: 'ready',
    path: '/dashboard',
    marker: null,
    object: 'dime',
    title: 'You’re ready, detective',
    text: 'That’s the whole office. To take this tour again, open Settings and look for Setup and tour.',
  },
];

// The stop for a page the browser's Back or Forward button went to: the nearest one before
// `index`, or else the first one after it. -1 when the tour doesn't visit that page.
export function stopOnPage(path, index) {
  const before = TOUR_STOPS.slice(0, index).findLastIndex((stop) => stop.path === path);
  return before === -1 ? TOUR_STOPS.findIndex((stop) => stop.path === path) : before;
}
