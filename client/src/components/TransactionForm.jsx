import { useState } from 'react';
import { ApiError } from '../api/client.js';
import CategorySelect from './CategorySelect.jsx';

// Same rule as the server (docs/API.md): digits, optionally a dot and 1–2 decimals.
const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Today's date as YYYY-MM-DD in the user's own timezone. toISOString() would use
// UTC, which is already "tomorrow" on a California evening.
const today = () => new Date().toLocaleDateString('en-CA');

export const emptyValues = () => ({ amount: '', type: 'expense', category: '', date: today(), note: '' });

// The fields and checks shared by adding (US-1) and editing (US-4) a transaction,
// so both follow exactly the same rules. The parent decides what "save" does:
// onSave(values) returns a promise and throws ApiError if the server says no.
export default function TransactionForm({ initial, submitLabel, savingLabel, onSave, onCancel, resetAfterSave = false, autoFocus = false }) {
  const [form, setForm] = useState(() => initial ?? emptyValues());
  const [error, setError] = useState('');
  // disables Save while a request is in flight, so a double-click can't send it twice
  const [saving, setSaving] = useState(false);
  const [resets, setResets] = useState(0);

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
      await onSave({
        amount: form.amount.trim(),
        type: form.type,
        category: form.category.trim(),
        date: form.date,
        note: form.note.trim(),
      });
      if (resetAfterSave) {
        setForm(emptyValues());
        setResets((n) => n + 1); // a fresh menu, which also picks up a category just added
      }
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
          autoFocus={autoFocus}
        />
      </label>

      <label className="field">
        <span className="field__label">Type</span>
        <select className="input" name="type" value={form.type} onChange={update}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>

      <CategorySelect
        key={resets}
        value={form.category}
        onChange={(category) => setForm((f) => ({ ...f, category }))}
      />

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
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? savingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}
