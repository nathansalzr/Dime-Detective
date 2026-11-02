import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function money(cents) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function daysRemaining(deadline) {
  const due = new Date(`${deadline}T00:00:00Z`);
  const today = new Date(`${localToday()}T00:00:00Z`);
  return Math.ceil((due - today) / 86400000);
}

function GoalCard({ goal, onContributed }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const percent = Math.min(100, Math.floor((goal.savedCents / goal.targetCents) * 100));
  const remaining = daysRemaining(goal.deadline);

  async function submitContribution(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api.post(`/goals/${goal.id}/contribute`, { amount, date: localToday() });
      onContributed(data.goal);
      setAmount('');
    } catch (err) {
      setError(err.message || 'Could not add this contribution.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card goal-card" aria-labelledby={`goal-${goal.id}`}>
      <div className="goal-card__heading">
        <div>
          <h2 id={`goal-${goal.id}`}>{goal.name}</h2>
          <p className="muted goal-card__deadline">
            {remaining > 0 ? `${remaining} days remaining` : remaining === 0 ? 'Due today' : `${Math.abs(remaining)} days overdue`}
            {' · '}Deadline {goal.deadline}
          </p>
        </div>
        <strong className="goal-card__percent">{percent}%</strong>
      </div>
      <div
        className="goal-progress"
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="goal-card__total"><strong>{money(goal.savedCents)}</strong> saved of {money(goal.targetCents)}</p>

      <form className="goal-contribution" onSubmit={submitContribution}>
        <label className="field goal-contribution__field">
          <span className="field__label">Add a contribution</span>
          <span className="goal-contribution__input">
            <span aria-hidden="true">$</span>
            <input
              className="input"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </span>
        </label>
        <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add'}</button>
      </form>
      {error && <p className="error-text" role="alert">{error}</p>}

      {goal.contributions?.length > 0 && (
        <details className="goal-history">
          <summary>Contribution history ({goal.contributions.length})</summary>
          <ul>
            {[...goal.contributions].reverse().map((contribution) => (
              <li key={contribution.id}><span>{contribution.date}</span><strong>{money(contribution.amountCents)}</strong></li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

export default function GoalsPage() {
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let ignore = false;
    api.get('/goals')
      .then((data) => { if (!ignore) setGoals(data.goals); })
      .catch(() => { if (!ignore) setLoadError("Couldn't load your savings goals. Check that the API is running, then refresh."); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  async function createGoal(event) {
    event.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const data = await api.post('/goals', { name, targetAmount, deadline });
      setGoals((current) => [...current, data.goal].sort((a, b) => a.deadline.localeCompare(b.deadline)));
      setName('');
      setTargetAmount('');
      setDeadline('');
    } catch (err) {
      setFormError(err.message || 'Could not create this goal.');
    } finally {
      setSaving(false);
    }
  }

  function handleContributed(updatedGoal) {
    setGoals((current) => current.map((goal) => goal.id === updatedGoal.id ? updatedGoal : goal));
  }

  return (
    <div className="page">
      <div>
        <h1>Savings Goals</h1>
        <p className="muted">Give your savings a target and watch each contribution move you closer.</p>
      </div>

      <section className="card" aria-labelledby="create-goal-heading">
        <h2 id="create-goal-heading">Create a goal</h2>
        <form className="goal-create-form" onSubmit={createGoal}>
          <label className="field">
            <span className="field__label">Goal name</span>
            <input className="input" type="text" maxLength="80" placeholder="e.g. Emergency fund" value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="field">
            <span className="field__label">Target amount</span>
            <span className="goal-contribution__input">
              <span aria-hidden="true">$</span>
              <input className="input" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="1,000.00" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} required />
            </span>
          </label>
          <label className="field">
            <span className="field__label">Deadline</span>
            <input className="input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} required />
          </label>
          <button className="btn btn--primary" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create goal'}</button>
          {formError && <p className="error-text" role="alert">{formError}</p>}
        </form>
      </section>

      <section className="page" aria-labelledby="your-goals-heading">
        <h2 id="your-goals-heading">Your goals</h2>
        {loading && <p className="muted">Loading your goals…</p>}
        {loadError && <p className="error-text" role="alert">{loadError}</p>}
        {!loading && !loadError && goals.length === 0 && <p className="muted">You haven’t created a savings goal yet.</p>}
        {goals.length > 0 && <div className="goal-grid">{goals.map((goal) => <GoalCard key={goal.id} goal={goal} onContributed={handleContributed} />)}</div>}
      </section>
    </div>
  );
}