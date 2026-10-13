import { useState } from 'react';
import AddTransactionForm from '../components/AddTransactionForm.jsx';

// Sprint 1 home for money: add a transaction (US-1) and see the list (US-2).
export default function TransactionsPage() {
  // Holds what was added this visit. T7 replaces this with the full list from GET /api/transactions.
  const [added, setAdded] = useState([]);

  function handleAdded(transaction) {
    setAdded((list) => [transaction, ...list]);
  }

  return (
    <div className="page">
      <h1>Transactions</h1>

      <section className="card" aria-labelledby="add-heading">
        <h2 id="add-heading">Add a transaction</h2>
        <AddTransactionForm onAdded={handleAdded} />
        {added.length > 0 && (
          <p className="success-text" role="status">
            Saved {added.length} transaction{added.length === 1 ? '' : 's'}.
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="list-heading">
        <h2 id="list-heading">Your transactions</h2>
        {/* T7: <TransactionList transactions={...} /> */}
        <p className="muted">The transaction list goes here (T7).</p>
      </section>
    </div>
  );
}
