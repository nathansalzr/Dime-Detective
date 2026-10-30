import { useRef } from 'react';
import { api } from '../api/client.js';
import TransactionForm from './TransactionForm.jsx';

// US-1 (T5): add an income or expense through POST /api/transactions.
//
// Every add carries a requestId. If a save is slow and the user clicks again, or
// the request is retried after a timeout, the same values go out with the same
// requestId and the server returns the first copy instead of saving a duplicate
// (which would throw off budget and monthly totals). Changed values get a new id.
export default function AddTransactionForm({ onAdded }) {
  const pending = useRef(null); // { key, requestId } for the add that hasn't succeeded yet

  async function save(values) {
    const key = JSON.stringify(values);
    if (pending.current?.key !== key) {
      pending.current = { key, requestId: crypto.randomUUID() };
    }
    const data = await api.post('/transactions', { ...values, requestId: pending.current.requestId });
    pending.current = null; // saved: the next add is a new transaction
    onAdded?.(data.transaction);
  }

  return <TransactionForm submitLabel="Add transaction" savingLabel="Saving…" onSave={save} resetAfterSave />;
}
