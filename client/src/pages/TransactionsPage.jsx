import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import AddTransactionForm from '../components/AddTransactionForm.jsx';
import TransactionList from '../components/TransactionList.jsx';
import { newestFirst } from '../lib/format.js';

// Home for money: add a transaction (US-1), see the list (US-2), edit or delete (US-4).
// This page owns the list so the form and the list stay in sync.
export default function TransactionsPage() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load saved transactions when the page opens (and after a refresh: US-2 AC4).
  useEffect(() => {
    let ignore = false; // skip the update if the user leaves before the request finishes
    api
      .get('/transactions')
      .then((data) => {
        if (!ignore) setTransactions(data.transactions);
      })
      .catch(() => {
        if (!ignore) setError("Couldn't load your transactions. Check that the API is running, then refresh.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  // A new transaction shows up right away without reloading (US-2 AC3),
  // in its newest-first position even if it was entered with an older date.
  // The id check matters for a repeated add: the server returns the transaction it
  // already saved, and it must not appear twice in the list.
  function handleAdded(transaction) {
    setTransactions((list) => [transaction, ...list.filter((t) => t.id !== transaction.id)].sort(newestFirst));
  }

  // US-4: swap in the edited version (its date may have moved it) or drop a deleted one.
  function handleUpdated(transaction) {
    setTransactions((list) => list.map((t) => (t.id === transaction.id ? transaction : t)).sort(newestFirst));
  }

  function handleDeleted(id) {
    setTransactions((list) => list.filter((t) => t.id !== id));
  }

  return (
    <div className="page">
      <h1>Transactions</h1>

      <section className="card" aria-labelledby="add-heading" data-tour="transactions">
        <h2 id="add-heading">Add a transaction</h2>
        <AddTransactionForm onAdded={handleAdded} />
      </section>

      <section className="card" aria-labelledby="list-heading">
        <h2 id="list-heading">Your transactions</h2>
        <TransactionList
          transactions={transactions}
          loading={loading}
          error={error}
          onUpdated={handleUpdated}
          onDeleted={handleDeleted}
        />
      </section>
    </div>
  );
}
