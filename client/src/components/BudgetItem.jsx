import { useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { centsToAmount, formatCents } from '../lib/format.js';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// One budget: a progress bar of spent vs. limit, a warning once spending passes the
// limit (US-5 AC3), and inline "Edit limit" / "Delete". The page is told about changes
// through onUpdated / onDeleted so it stays in sync without a reload.
export default function BudgetItem({ budget: b, onUpdated, onDeleted }) {
  const [mode, setMode] = useState('view'); // 'view' | 'edit' | 'confirm-delete'
  const [limit, setLimit] = useState(centsToAmount(b.limitCents));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // the bar stops at 100% even when spending is higher; the warning carries the overage
  const percent = Math.min(100, Math.round((b.spentCents / b.limitCents) * 100));

  // forget what was typed, so the next edit starts from the saved limit
  function cancelEdit() {
    setLimit(centsToAmount(b.limitCents));
    setError('');
    setMode('view');
  }

  async function saveLimit(event) {
    event.preventDefault();
    const value = limit.trim();
    if (!AMOUNT_PATTERN.test(value) || Number(value) <= 0) {
      setError('Enter a limit like 250.00 (more than 0, up to 2 decimals).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.patch(`/budgets/${b.id}`, { limit: value });
      onUpdated(data.budget);
      setMode('view');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    setError('');
    try {
      await api.delete(`/budgets/${b.id}`);
      onDeleted(b.id);
    } catch (err) {
      // 404 means it's already gone (deleted in another tab), so drop it from the list
      if (err instanceof ApiError && err.status === 404) {
        onDeleted(b.id);
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not delete. Please try again.');
      setBusy(false);
    }
  }

  return (
    <li className={`budget-item${b.overLimit ? ' budget-item--over' : ''}`}>
      <div className="budget-item__head">
        <span className="budget-item__category">{b.category}</span>
        <span className="budget-item__figures">
          {formatCents(b.spentCents)} of {formatCents(b.limitCents)}
        </span>
      </div>

      <div
        className="budget-bar"
        role="progressbar"
        aria-label={`${b.category} budget`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="budget-bar__fill" style={{ width: `${percent}%` }} />
      </div>

      {b.overLimit ? (
        <p className="budget-item__status budget-item__status--over" role="alert">
          Over budget by {formatCents(b.spentCents - b.limitCents)}
        </p>
      ) : (
        <p className="budget-item__status">{formatCents(b.remainingCents)} left</p>
      )}

      {mode === 'edit' && (
        <form className="budget-item__edit" onSubmit={saveLimit} noValidate>
          <label className="field">
            <span className="field__label">New limit ($)</span>
            <input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} autoFocus />
          </label>
          <button type="button" className="btn btn--ghost btn--small" onClick={cancelEdit} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary btn--small" disabled={busy}>
            {busy ? 'Saving…' : 'Save limit'}
          </button>
        </form>
      )}

      {mode === 'confirm-delete' && (
        <div className="budget-item__edit" role="group" aria-label="Confirm delete">
          <span>Delete this budget?</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setMode('view')} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn--danger btn--small" onClick={confirmDelete} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      )}

      {mode === 'view' && (
        <div className="budget-item__actions">
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setMode('edit')} aria-label={`Edit limit for ${b.category}`}>
            Edit limit
          </button>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setMode('confirm-delete')} aria-label={`Delete ${b.category} budget`}>
            Delete
          </button>
        </div>
      )}

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
