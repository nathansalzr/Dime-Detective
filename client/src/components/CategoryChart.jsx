import { useMemo } from 'react';
import ChartFrame from './ChartFrame.jsx';
import { formatCents } from '../lib/format.js';

// US-8 AC2: one horizontal bar per spending category, largest first (the API's order).
// Bars are sized against the largest category so the biggest one fills the row, and
// each row also shows the amount and its share of all spending as text, so the chart
// still reads correctly without color or for a screen reader.
export default function CategoryChart({ categories, totalCents }) {
  const largest = categories[0]?.expenseCents;

  // The same bars for the 3D chart; ids match data-bar-id below.
  const spec = useMemo(
    () => ({
      orientation: 'rows',
      max: largest,
      bars: categories.map(({ category, expenseCents }) => ({ id: category, value: expenseCents, tone: 'expense' })),
    }),
    [categories, largest],
  );

  if (categories.length === 0) return <p className="tx-empty">No spending this month yet</p>;

  return (
    <ChartFrame spec={spec}>
      <ul className="hbar-chart" aria-label="Spending by category">
        {categories.map(({ category, expenseCents }) => (
          <li key={category} className="hbar">
            <span className="hbar__label">{category}</span>
            <span className="hbar__track" aria-hidden="true">
              <span
                className="hbar__fill"
                data-bar-id={category}
                style={{ width: `${Math.round((expenseCents / largest) * 100)}%` }}
              />
            </span>
            <span className="hbar__value">
              {formatCents(expenseCents)} <span className="hbar__share">({Math.round((expenseCents / totalCents) * 100)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
