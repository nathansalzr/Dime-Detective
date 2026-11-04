import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import GoalProgress from '../components/GoalProgress.jsx';
import { formatCents } from '../lib/format.js';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Today as YYYY-MM-DD in the user's own timezone (toISOString would use UTC).
const localToday = () => new Date().toLocaleDateString('en-CA');

function daysRemaining(deadline) {
  const due = new Date(`${deadline}T00:00:00Z`);
  const today = new Date(`${localToday()}T00:00:00Z`);
  return Math.ceil((due - today) / 86400000);
}

// One goal: its progress bar, a box to add money or take it back out, and a history
// where any entry can be undone. A goal's saved amount is computed from transactions
// whose category is the goal's name (like budgets), so every action here is really a
// transaction: Add = an expense, Take out = income, Undo = delete that transaction.
// onChanged() tells the page to reload the goals so the bar and totals are fresh.
function GoalCard({ goal, onChanged, onDeleted }) {
  const [amount, setAmount] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remaining = daysRemaining(goal.deadline);

  // type is 'expense' (add to the goal) or 'income' (take back out)
  async function submit(type) {
    const value = amount.trim();
    if (!AMOUNT_PATTERN.test(value) || Number(value) <= 0) {
      setError('Enter an amount like 25.00 (more than 0, up to 2 decimals).');
      return;
    }
    if (type === 'income' && Math.round(Number(value) * 100) > goal.savedCents) {
      setError(`You can't take out more than the ${formatCents(goal.savedCents)} saved in this goal.`);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.post('/transactions', {
        amount: value,
        type,
        category: goal.name,
        date: localToday(),
        note: type === 'expense' ? 'Savings goal contribution' : 'Taken out of savings goal',
        requestId: crypto.randomUUID(),
      });
      await onChanged();
      setAmount('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function undo(entry) {
    setError('');
    setBusy(true);
    try {
      await api.delete(`/transactions/${entry.id}`);
      await onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await onChanged(); // already deleted elsewhere: just refresh
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not undo. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // Deletes only the goal. Its transactions stay in the ledger with their category.
  async function confirmDelete() {
    setError('');
    setBusy(true);
    try {
      await api.delete(`/goals/${goal.id}`);
      onDeleted(goal.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        onDeleted(goal.id); // already gone (deleted in another tab)
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not delete. Please try again.');
      setBusy(false);
    }
  }

  return (
    <article className="card goal-card" aria-labelledby={`goal-${goal.id}`}>
      <div>
        <h2 id={`goal-${goal.id}`}>{goal.name}</h2>
        <p className="muted goal-card__deadline">
          {remaining > 0 ? `${remaining} days remaining` : remaining === 0 ? 'Due today' : `${Math.abs(remaining)} days overdue`}
          {' · '}Deadline {goal.deadline}
        </p>
      </div>

      <GoalProgress goal={goal} />

      <form
        className="goal-money"
        onSubmit={(event) => {
          event.preventDefault();
          submit('expense');
        }}
        noValidate
      >
        <label className="field">
          <span className="field__label">Add or take out ($)</span>
          <input
            className="input"
            inputMode="decimal"
            placeholder="25.00"
            aria-label={`Amount for ${goal.name}`}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <button className="btn btn--primary" type="submit" disabled={busy}>
          Add
        </button>
        <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => submit('income')}>
          Take out
        </button>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <p className="field__hint">
        Any transaction with the category “{goal.name}” counts here: an expense adds to this goal, income takes money out.
      </p>

      {goal.entries.length > 0 && (
        <details className="goal-history">
          <summary>History and undo ({goal.entries.length})</summary>
          <ul>
            {goal.entries.map((entry) => {
              const taken = entry.type === 'income';
              const label = `${taken ? 'taken out' : 'added'} ${formatCents(entry.amountCents)} on ${entry.date}`;
              return (
                <li key={entry.id}>
                  <span>{entry.date}</span>
                  <strong className={taken ? 'goal-history__out' : 'goal-history__in'}>
                    {taken ? '−' : '+'}
                    {formatCents(entry.amountCents)}
                  </strong>
                  <button type="button" className="btn btn--ghost btn--small" aria-label={`Undo ${label}`} disabled={busy} onClick={() => undo(entry)}>
                    Undo
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {confirmingDelete ? (
        <div className="goal-delete" role="group" aria-label="Confirm delete">
          <span>Delete this goal? Your transactions stay in the ledger.</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmingDelete(false)} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn--danger btn--small" onClick={confirmDelete} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      ) : (
        <div className="goal-delete">
          <button type="button" className="btn btn--ghost btn--small" aria-label={`Delete ${goal.name} goal`} onClick={() => setConfirmingDelete(true)}>
            Delete goal
          </button>
        </div>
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
    api
      .get('/goals')
      .then((data) => {
        if (!ignore) setGoals(data.goals);
      })
      .catch(() => {
        if (!ignore) setLoadError("Couldn't load your savings goals. Check that the API is running, then refresh.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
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

  // after an add, take-out or undo, reload so every total comes from the server
  async function refresh() {
    const data = await api.get('/goals');
    setGoals(data.goals);
  }

  const handleDeleted = (id) => setGoals((current) => current.filter((goal) => goal.id !== id));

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
      </section>

      <section className="page" aria-labelledby="your-goals-heading">
        <h2 id="your-goals-heading">Your goals</h2>
        {loading && <p role="status">Loading your goals…</p>}
        {loadError && (
          <p className="error-text" role="alert">
            {loadError}
          </p>
        )}
        {!loading && !loadError && goals.length === 0 && <p className="tx-empty">You haven’t created a savings goal yet.</p>}
        {goals.length > 0 && (
          <div className="goal-grid">
            {goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} onChanged={refresh} onDeleted={handleDeleted} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
