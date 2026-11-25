import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import CategoryChart from '../components/CategoryChart.jsx';
import FeatureCard from '../components/FeatureCard.jsx';
import TrendChart from '../components/TrendChart.jsx';
import { formatCents, formatMonth } from '../lib/format.js';

// One tile per feature, below the month overview. Only features with a `to` route
// are built; the rest show the sprint they're planned for (Product Backlog).
const FEATURES = [
  {
    icon: '💳',
    title: 'Transactions',
    description: 'Record income and expenses and see where your money goes.',
    to: '/transactions',
  },
  { icon: '📊', title: 'Budgets', description: 'Set monthly limits per category and track spending against them.', to: '/budgets' },
  { icon: '🎯', title: 'Savings Goals', description: 'Save toward a target and watch your progress.', to: '/goals' },
  { icon: '🧾', title: 'Bills', description: 'Track recurring bills so you never miss a due date.', to: '/bills' },
  { icon: '🔍', title: 'Case Files', description: 'Detective-style clues about unusual spending.', comingIn: 'Sprint 3' },
];

// This month as YYYY-MM in the user's own timezone. Sent to the API on purpose: the
// server's default month is UTC, which is already next month on the evening of the 31st
// in California.
const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

// US-8: this month's totals, spending by category and a 6-month trend, all computed by
// the reports API from the user's transactions (see docs/us8-walkthrough.md).
export default function DashboardPage() {
  const [month] = useState(thisMonth);
  const [summary, setSummary] = useState(null);
  const [trend, setTrend] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let ignore = false; // skip the update if the user left the page first
    Promise.all([api.get(`/reports/summary?month=${month}`), api.get(`/reports/trend?months=6&end=${month}`)])
      .then(([summaryData, trendData]) => {
        if (ignore) return;
        setSummary(summaryData);
        setTrend(trendData.months);
      })
      .catch(() => {
        if (!ignore) setLoadError("Couldn't load your dashboard. Check that the API is running, then refresh.");
      });
    return () => {
      ignore = true;
    };
  }, [month]);

  const loading = !summary && !loadError;

  return (
    <div className="page">
      <div>
        <h1>Dashboard</h1>
        <p className="muted">Your money in {formatMonth(month, { long: true })}.</p>
      </div>

      {loading && <p role="status">Loading your month…</p>}
      {loadError && (
        <p className="error-text" role="alert">
          {loadError}
        </p>
      )}

      {summary && (
        <>
          <ul className="stat-grid" aria-label="This month">
            <Stat label="Income" cents={summary.incomeCents} tone="income" />
            <Stat label="Spending" cents={summary.expenseCents} tone="expense" />
            <Stat label="Saved to goals" cents={summary.savedToGoalsCents} />
            <Stat label="Net" cents={summary.netCents} tone={summary.netCents < 0 ? 'negative' : 'positive'} />
          </ul>

          <div className="chart-grid">
            <section className="card" aria-labelledby="category-heading">
              <h2 id="category-heading">Spending by category</h2>
              <CategoryChart categories={summary.byCategory} totalCents={summary.expenseCents} />
            </section>
            <section className="card" aria-labelledby="trend-heading">
              <h2 id="trend-heading">Last 6 months</h2>
              <TrendChart months={trend} />
            </section>
          </div>
        </>
      )}

      <ul className="feature-grid">
        {FEATURES.map((feature) => (
          <li key={feature.title}>
            <FeatureCard {...feature} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({ label, cents, tone }) {
  return (
    <li className={`card stat${tone ? ` stat--${tone}` : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{formatCents(cents)}</span>
    </li>
  );
}
