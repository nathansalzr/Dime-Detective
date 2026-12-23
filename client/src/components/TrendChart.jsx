import { useMemo } from 'react';
import ChartFrame from './ChartFrame.jsx';
import { formatCents, formatMonth } from '../lib/format.js';

// US-8 AC3: income vs. spending for each month, oldest first, as a pair of bars.
// Every bar uses one shared scale (the largest income or spending in the window), so
// months can be compared at a glance. The exact amounts stand under each month. Where they
// don't fit, on a phone or with very large amounts, they are in the table instead, which
// screen readers always have (styles/charts3d.css).
export default function TrendChart({ months }) {
  const largest = Math.max(...months.flatMap((m) => [m.incomeCents, m.expenseCents]));

  // The same bars for the 3D chart; ids match data-bar-id below.
  const spec = useMemo(
    () => ({
      orientation: 'columns',
      max: largest,
      bars: months.flatMap((m) => [
        { id: `${m.month}:income`, value: m.incomeCents, tone: 'income' },
        { id: `${m.month}:expense`, value: m.expenseCents, tone: 'expense' },
      ]),
    }),
    [months, largest],
  );

  if (!(largest > 0)) return <p className="tx-empty">No income or spending in the last 6 months yet</p>;

  const longestText = Math.max(...months.flatMap((m) => [m.incomeCents, m.expenseCents]).map((cents) => formatCents(cents).length));
  const height = (cents) => `${Math.round((cents / largest) * 100)}%`;

  return (
    <div className={`trend${longestText > 10 ? ' trend--table' : ''}`}>
      <p className="chart-legend" aria-hidden="true">
        <span className="chart-legend__key chart-legend__key--income" /> Income
        <span className="chart-legend__key chart-legend__key--expense" /> Spending
      </p>
      <ChartFrame spec={spec}>
        <ul className="vbar-chart" aria-label="Income vs. spending, last 6 months">
          {months.map((m) => {
            const label = formatMonth(m.month);
            return (
              <li
                key={m.month}
                className="vbar-group"
                aria-label={`${label}: income ${formatCents(m.incomeCents)}, spending ${formatCents(m.expenseCents)}`}
              >
                <span className="vbar-group__bars" aria-hidden="true">
                  <span className="vbar vbar--income" data-bar-id={`${m.month}:income`} style={{ height: height(m.incomeCents) }} />
                  <span className="vbar vbar--expense" data-bar-id={`${m.month}:expense`} style={{ height: height(m.expenseCents) }} />
                </span>
                <span className="vbar-group__label" aria-hidden="true">
                  {label.split(' ')[0]}
                </span>
                <span className="vbar-group__amounts" aria-hidden="true">
                  <span className="vbar-group__income">{formatCents(m.incomeCents)}</span>
                  <span className="vbar-group__expense">{formatCents(m.expenseCents)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </ChartFrame>
      <div className="trend__table">
        <table className="trend-table" aria-label="Income and spending by month">
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Income</th>
              <th scope="col">Spending</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{formatMonth(m.month)}</th>
                <td>{formatCents(m.incomeCents)}</td>
                <td>{formatCents(m.expenseCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
