import { useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { centsToAmount, formatCents, formatDate } from '../lib/format.js';
import TransactionForm from './TransactionForm.jsx';

// One row of the list. US-4: the row can switch into an inline edit form (AC1) or
// ask "Delete this transaction?" before deleting (AC2). The page is told about any
// change through onUpdated / onDeleted so the list stays in sync without a reload.
export default function TransactionItem({ transaction: t, onUpdated, onDeleted }) {
  const [mode, setMode] = useState('view'); // 'view' | 'edit' | 'confirm-delete'
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isIncome = t.type === 'income';
  // read after "Edit"/"Delete" by screen readers, so each row's buttons are distinct
  const label = `${t.category}, ${formatCents(t.amountCents)}, ${formatDate(t.date)}`;

  async function save(values) {
    const data = await api.patch(`/transactions/${t.id}`, values);
    onUpdated?.(data.transaction);
    setMode('view');
  }

  async function confirmDelete() {
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/transactions/${t.id}`);
      onDeleted?.(t.id);
    } catch (err) {
      // 404 means it's already gone (deleted in another tab), so drop it from the list
      if (err instanceof ApiError && err.status === 404) {
        onDeleted?.(t.id);
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not delete. Please try again.');
      setDeleting(false);
    }
  }

  if (mode === 'edit') {
    return (
      <li className="tx-item tx-item--editing">
        <TransactionForm
          initial={{ amount: centsToAmount(t.amountCents), type: t.type, category: t.category, date: t.date, note: t.note }}
          submitLabel="Save changes"
          savingLabel="Saving…"
          onSave={save}
          onCancel={() => setMode('view')}
          autoFocus
        />
      </li>
    );
  }

  return (
    <li className="tx-item">
      <div className="tx-item__main">
        <span className="tx-item__category">{t.category}</span>
        {t.note && <span className="tx-item__note">{t.note}</span>}
      </div>
      <time className="tx-item__date" dateTime={t.date}>
        {formatDate(t.date)}
      </time>
      <span className={`tx-item__amount tx-item__amount--${t.type}`}>
        <span className="visually-hidden">{isIncome ? 'Income' : 'Expense'} </span>
        {isIncome ? '+' : '−'}
        {formatCents(t.amountCents)}
      </span>

      {mode === 'confirm-delete' ? (
        <div className="tx-item__confirm" role="group" aria-label="Confirm delete">
          <span>Delete this transaction?</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setMode('view')} disabled={deleting} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn--danger btn--small" onClick={confirmDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      ) : (
        <div className="tx-item__actions">
          <button type="button" className="btn btn--ghost btn--small" aria-label={`Edit ${label}`} onClick={() => setMode('edit')}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            aria-label={`Delete ${label}`}
            onClick={() => setMode('confirm-delete')}
          >
            Delete
          </button>
        </div>
      )}

      {error && (
        <p className="error-text tx-item__error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
