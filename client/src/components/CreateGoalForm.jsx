import { useState } from 'react';
import { api } from '../api/client.js';

// US-6: create a savings goal (POST /api/goals). Used by the Goals page and the setup.
export default function CreateGoalForm({ onAdded }) {
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  async function createGoal(event) {
    event.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const data = await api.post('/goals', { name, targetAmount, deadline });
      onAdded?.(data.goal);
      setName('');
      setTargetAmount('');
      setDeadline('');
    } catch (err) {
      setFormError(err.message || 'Could not create this goal.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="goal-create-form" onSubmit={createGoal}>
      <label className="field">
        <span className="field__label">Goal name</span>
        <input className="input" type="text" maxLength="50" placeholder="e.g. Emergency fund" value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      <label className="field">
        <span className="field__label">Target amount ($)</span>
        <input className="input" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="1000.00" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} required />
      </label>
      <label className="field">
        <span className="field__label">Deadline</span>
        <input className="input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} required />
      </label>
      <div className="tx-form__wide tx-form__actions">
        {formError && (
          <p className="error-text" role="alert">
            {formError}
          </p>
        )}
        <button className="btn btn--primary" type="submit" disabled={saving}>
          {saving ? 'Creating…' : 'Create goal'}
        </button>
      </div>
    </form>
  );
}
