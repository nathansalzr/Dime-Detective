import { useState } from 'react';
import { api, ApiError } from '../api/client.js';
import CategorySelect from './CategorySelect.jsx';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Current month as YYYY-MM in the user's own timezone (toISOString would use UTC).
export const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

// US-5: set a monthly limit for one category (POST /api/budgets). Used by the Budgets page,
// where `period` is the month being looked at, and by the setup.
export default function AddBudgetForm({ period, onAdded }) {
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(0);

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
      onAdded?.(data.budget);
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

  return (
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
  );
}
