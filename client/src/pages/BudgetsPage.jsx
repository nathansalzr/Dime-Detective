import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import BudgetItem from '../components/BudgetItem.jsx';
import CategorySelect from '../components/CategorySelect.jsx';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Current month as YYYY-MM in the user's own timezone (toISOString would use UTC).
const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

// US-5: set a monthly limit per category and watch spending against it.
// Spent comes from the server (computed from that month's expenses), so adding a
// transaction on the Transactions page shows up here the next time this page loads.
export default function BudgetsPage() {
  const [period, setPeriod] = useState(thisMonth);
  const [budgets, setBudgets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(0);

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

  async function handleAdd(event) {
    event.preventDefault();
    const amount = limit.trim();
    if (category.trim() === '') return setFormError('Category is required.');
    if (!AMOUNT_PATTERN.test(amount) || Number(amount) <= 0) {
      return setFormError('Enter a limit like 250.00 (more than 0, up to 2 decimals).');
    }
    if (period === '') return setFormError('Pick a month.');

    setSaving(true);
    setFormError('');
    try {
      const data = await api.post('/budgets', { category: category.trim(), limit: amount, period });
      setBudgets((list) => [...list, data.budget].sort((a, b) => a.category.localeCompare(b.category)));
      setCategory('');
      setLimit('');
      setAdded((n) => n + 1); // a fresh category menu for the next budget
    } catch (err) {
      // e.g. 409 "You already have a Food budget for 2026-11"
      setFormError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const handleUpdated = (budget) => setBudgets((list) => list.map((b) => (b.id === budget.id ? budget : b)));
  const handleDeleted = (id) => setBudgets((list) => list.filter((b) => b.id !== id));

  return (
    <div className="page">
      <h1>Budgets</h1>

      <label className="field budget-month">
        <span className="field__label">Month</span>
        <input className="input" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
      </label>

      <section className="card" aria-labelledby="add-budget-heading">
        <h2 id="add-budget-heading">Set a budget</h2>
        <form className="tx-form" onSubmit={handleAdd} noValidate>
          <CategorySelect key={added} value={category} onChange={setCategory} />
          <label className="field">
            <span className="field__label">Monthly limit ($)</span>
            <input className="input" inputMode="decimal" placeholder="250.00" value={limit} onChange={(e) => setLimit(e.target.value)} />
          </label>
          <div className="tx-form__wide tx-form__actions">
            {formError && (
              <p className="error-text" role="alert">
                {formError}
              </p>
            )}
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Saving…' : 'Add budget'}
            </button>
          </div>
        </form>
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
