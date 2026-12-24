import { useState } from 'react';
import { api, ApiError } from '../api/client.js';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Today as YYYY-MM-DD in the user's own timezone, for the date input default.
const todayText = () => new Date().toLocaleDateString('en-CA');

// US-7: add a recurring bill (POST /api/bills). Used by the Bills page and the setup.
export default function AddBillForm({ onAdded }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(todayText);
  const [frequency, setFrequency] = useState('monthly');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAdd(event) {
    event.preventDefault();
    const cleanAmount = amount.trim();
    if (name.trim() === '') return setFormError('Name is required.');
    if (!AMOUNT_PATTERN.test(cleanAmount) || Number(cleanAmount) <= 0) {
      return setFormError('Enter an amount like 45.00 (more than 0, up to 2 decimals).');
    }
    if (dueDate === '') return setFormError('Pick a due date.');

    setSaving(true);
    setFormError('');
    try {
      const data = await api.post('/bills', { name: name.trim(), amount: cleanAmount, dueDate, frequency });
      await onAdded?.(data?.bill); // the Bills page reloads its lists before the form is ready again
      setName('');
      setAmount('');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="tx-form" onSubmit={handleAdd} noValidate>
      <label className="field">
        <span className="field__label">Name</span>
        <input className="input" maxLength={50} placeholder="Rent" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="field__label">Amount ($)</span>
        <input className="input" inputMode="decimal" placeholder="1200.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="field">
        <span className="field__label">Next due date</span>
        <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      </label>
      <label className="field">
        <span className="field__label">Repeats</span>
        <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Every 2 weeks</option>
          <option value="monthly">Monthly</option>
        </select>
      </label>
      <div className="tx-form__wide tx-form__actions">
        {formError && (
          <p className="error-text" role="alert">
            {formError}
          </p>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : 'Add bill'}
        </button>
      </div>
    </form>
  );
}
