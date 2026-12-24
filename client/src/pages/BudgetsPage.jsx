import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import AddBudgetForm, { thisMonth } from '../components/AddBudgetForm.jsx';
import BudgetItem from '../components/BudgetItem.jsx';

// US-5: set a monthly limit per category and watch spending against it.
// Spent comes from the server (computed from that month's expenses), so adding a
// transaction on the Transactions page shows up here the next time this page loads.
export default function BudgetsPage() {
  const [period, setPeriod] = useState(thisMonth);
  const [budgets, setBudgets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (period === '') return undefined; // the month input is cleared mid-edit
    let ignore = false; // skip the update if the month changed or the user left
    setLoading(true);
    setLoadError('');
    api
      .get(`/budgets?period=${period}`)
      .then((data) => {
        if (!ignore) setBudgets(data.budgets);
      })
      .catch(() => {
        if (!ignore) setLoadError("Couldn't load your budgets. Check that the API is running, then refresh.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [period]);

  const handleAdded = (budget) => setBudgets((list) => [...list, budget].sort((a, b) => a.category.localeCompare(b.category)));
  const handleUpdated = (budget) => setBudgets((list) => list.map((b) => (b.id === budget.id ? budget : b)));
  const handleDeleted = (id) => setBudgets((list) => list.filter((b) => b.id !== id));

  return (
    <div className="page">
      <h1>Budgets</h1>

      <label className="field budget-month">
        <span className="field__label">Month</span>
        <input className="input" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
      </label>

      <section className="card" aria-labelledby="add-budget-heading" data-tour="budgets">
        <h2 id="add-budget-heading">Set a budget</h2>
        <AddBudgetForm period={period} onAdded={handleAdded} />
        <p className="field__hint">Pick one of your categories so the budget counts the right transactions.</p>
      </section>

      <section className="card" aria-labelledby="budget-list-heading">
        <h2 id="budget-list-heading">Your budgets</h2>
        {loading && <p role="status">Loading budgets…</p>}
        {loadError && (
          <p className="error-text" role="alert">
            {loadError}
          </p>
        )}
        {!loading && !loadError && budgets.length === 0 && <p className="tx-empty">No budgets for this month yet</p>}
        {!loading && !loadError && budgets.length > 0 && (
          <ul className="budget-list">
            {budgets.map((budget) => (
              <BudgetItem key={budget.id} budget={budget} onUpdated={handleUpdated} onDeleted={handleDeleted} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
