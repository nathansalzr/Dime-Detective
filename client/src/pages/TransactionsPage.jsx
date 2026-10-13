import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import AddTransactionForm from '../components/AddTransactionForm.jsx';
import TransactionList from '../components/TransactionList.jsx';
import { newestFirst } from '../lib/format.js';

// Sprint 1 home for money: add a transaction (US-1) and see the list (US-2).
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
  function handleAdded(transaction) {
    setTransactions((list) => [transaction, ...list].sort(newestFirst));
  }

  return (
    <div className="page">
      <h1>Transactions</h1>

      <section className="card" aria-labelledby="add-heading">
        <h2 id="add-heading">Add a transaction</h2>
        <AddTransactionForm onAdded={handleAdded} />
      </section>

      <section className="card" aria-labelledby="list-heading">
        <h2 id="list-heading">Your transactions</h2>
        <TransactionList transactions={transactions} loading={loading} error={error} />
      </section>
    </div>
  );
}
