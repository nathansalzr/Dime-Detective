import { useRef, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { formatCents, formatDate } from '../lib/format.js';

const FREQUENCY_LABEL = { weekly: 'weekly', biweekly: 'every 2 weeks', monthly: 'monthly' };

// One bill row with "Mark paid" and "Delete". The page reloads the lists after a
// change (onChanged) because paying can move a bill from overdue to upcoming.
export default function BillItem({ bill, onChanged }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One id per pay attempt. If the user double-clicks, both requests carry the same
  // id and the server only records the expense once.
  const payRequestId = useRef(null);

  async function markPaid() {
    if (payRequestId.current === null) payRequestId.current = crypto.randomUUID();
    setBusy(true);
    setError('');
    try {
      await api.post(`/bills/${bill.id}/pay`, { requestId: payRequestId.current });
      payRequestId.current = null;
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not mark as paid. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    setBusy(true);
    setError('');
    try {
      await api.delete(`/bills/${bill.id}`);
      onChanged();
    } catch (err) {
      // 404 means it's already gone, so refreshing the list is enough
      if (err instanceof ApiError && err.status === 404) {
        onChanged();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not delete. Please try again.');
      setBusy(false);
    }
  }

  return (
    <li className={`bill-item${bill.overdue ? ' bill-item--overdue' : ''}`}>
      <div className="bill-item__head">
        <span className="bill-item__name">{bill.name}</span>
        <span className="bill-item__amount">{formatCents(bill.amountCents)}</span>
      </div>
      <p className="bill-item__meta">
        {bill.overdue ? 'Was due ' : 'Due '}
        {formatDate(bill.dueDate)} · repeats {FREQUENCY_LABEL[bill.frequency]}
        {bill.lastPaidDate && <> · last paid {formatDate(bill.lastPaidDate)}</>}
      </p>

      {confirmDelete ? (
        <div className="bill-item__actions" role="group" aria-label="Confirm delete">
          <span>Delete this bill?</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmDelete(false)} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn--danger btn--small" onClick={doDelete} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      ) : (
        <div className="bill-item__actions">
          <button type="button" className="btn btn--primary btn--small" onClick={markPaid} disabled={busy} aria-label={`Mark ${bill.name} paid`}>
            {busy ? 'Saving…' : 'Mark paid'}
          </button>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmDelete(true)} disabled={busy} aria-label={`Delete ${bill.name}`}>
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
