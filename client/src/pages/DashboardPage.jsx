import FeatureCard from '../components/FeatureCard.jsx';

// Home screen after login: one tile per feature. Only features with a `to`
// route are built; the rest show the sprint they're planned for (Product Backlog).
const FEATURES = [
  {
    icon: '💳',
    title: 'Transactions',
    description: 'Record income and expenses and see where your money goes.',
    to: '/transactions',
  },
  { icon: '👤', title: 'Account & sign-in', description: 'Create an account so your data stays private.', comingIn: 'Sprint 2' },
  { icon: '📊', title: 'Budgets', description: 'Set monthly limits per category and track spending against them.', comingIn: 'Sprint 3' },
  { icon: '🎯', title: 'Savings Goals', description: 'Save toward a target and watch your progress.', comingIn: 'Sprint 3' },
  { icon: '🧾', title: 'Bills', description: 'Track recurring bills so you never miss a due date.', comingIn: 'Sprint 4' },
  { icon: '📈', title: 'Reports & Charts', description: 'Monthly totals, spending by category, and trends.', comingIn: 'Sprint 4' },
  { icon: '🔍', title: 'Case Files', description: 'Detective-style clues about unusual spending.', comingIn: 'Sprint 5' },
];

export default function DashboardPage() {
  return (
    <div className="page">
      <div>
        <h1>Dashboard</h1>
        <p className="muted">Welcome to Dime Detective. Pick a feature to get started.</p>
      </div>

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
