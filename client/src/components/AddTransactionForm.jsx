import { useState } from 'react';
import { api, ApiError } from '../api/client.js';

// Same rule as the server (docs/API.md): digits, optionally a dot and 1–2 decimals.
const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Today's date as YYYY-MM-DD in the user's own timezone. toISOString() would use
// UTC, which is already "tomorrow" on a California evening.
const today = () => new Date().toLocaleDateString('en-CA');

const emptyForm = () => ({ amount: '', type: 'expense', category: '', date: today(), note: '' });

// US-1 (T5): add an income or expense. Checks the input first so the user sees
// problems right away (AC3), then saves through POST /api/transactions (AC1).
export default function AddTransactionForm({ onAdded }) {
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // One handler for every input: the input's name says which field to change.
  function update(event) {
    const { name, value } = event.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  // Returns an error message, or '' if the form is OK.
  function validate() {
    const amount = form.amount.trim();
    if (!AMOUNT_PATTERN.test(amount)) return 'Enter an amount like 12.50 (up to 2 decimals).';
    if (Number(amount) <= 0) return 'Amount must be more than 0.';
    if (form.category.trim() === '') return 'Category is required.';
    if (form.date === '') return 'Pick a date.';
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const message = validate();
    if (message) {
      setError(message);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const data = await api.post('/transactions', {
        amount: form.amount.trim(),
        type: form.type,
        category: form.category.trim(),
        date: form.date,
        note: form.note.trim(),
      });
      onAdded?.(data.transaction);
      setForm(emptyForm());
    } catch (err) {
      // The server's message names the bad field (e.g. "category is required").
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="tx-form" onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span className="field__label">Amount ($)</span>
        <input
          className="input"
          name="amount"
          inputMode="decimal"
          placeholder="12.50"
          value={form.amount}
          onChange={update}
          aria-invalid={error !== '' && error.toLowerCase().includes('amount')}
        />
      </label>

      <label className="field">
        <span className="field__label">Type</span>
        <select className="input" name="type" value={form.type} onChange={update}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>

      <label className="field">
        <span className="field__label">Category</span>
        <input
          className="input"
          name="category"
          maxLength={50}
          placeholder="Food"
          value={form.category}
          onChange={update}
        />
      </label>

      <label className="field">
        <span className="field__label">Date</span>
        <input className="input" type="date" name="date" value={form.date} onChange={update} />
      </label>

      <label className="field tx-form__wide">
        <span className="field__label">Note (optional)</span>
        <input
          className="input"
          name="note"
          maxLength={200}
          placeholder="Lunch"
          value={form.note}
          onChange={update}
        />
      </label>

      <div className="tx-form__wide tx-form__actions">
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : 'Add transaction'}
        </button>
      </div>
    </form>
  );
}
