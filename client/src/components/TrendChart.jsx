import { formatCents, formatMonth } from '../lib/format.js';

// US-8 AC3: income vs. spending for each month, oldest first, as a pair of bars.
// Every bar uses one shared scale (the largest income or spending in the window), so
// months can be compared at a glance. Each month has a text label for screen readers,
// because the bar heights alone carry no numbers.
export default function TrendChart({ months }) {
  const largest = Math.max(...months.flatMap((m) => [m.incomeCents, m.expenseCents]));
  if (!(largest > 0)) return <p className="tx-empty">No income or spending in the last 6 months yet</p>;

  const height = (cents) => `${Math.round((cents / largest) * 100)}%`;

  return (
    <>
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
                <span className="vbar vbar--income" style={{ height: height(m.incomeCents) }} />
                <span className="vbar vbar--expense" style={{ height: height(m.expenseCents) }} />
              </span>
              <span className="vbar-group__label" aria-hidden="true">
                {label.split(' ')[0]}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="chart-legend" aria-hidden="true">
        <span className="chart-legend__key chart-legend__key--income" /> Income
        <span className="chart-legend__key chart-legend__key--expense" /> Spending
      </p>
    </>
  );
}
