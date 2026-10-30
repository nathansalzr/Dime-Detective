import TransactionItem from './TransactionItem.jsx';

// US-2 (T7): shows saved transactions. The page passes them in already sorted
// newest first. Each row (TransactionItem) also handles edit and delete (US-4).
export default function TransactionList({ transactions, loading, error, onUpdated, onDeleted }) {
  if (loading) {
    return (
      <p className="muted" role="status">
        Loading transactions…
      </p>
    );
  }

  if (error) {
    return (
      <p className="error-text" role="alert">
        {error}
      </p>
    );
  }

  if (transactions.length === 0) {
    return <p className="tx-empty">No transactions yet</p>;
  }

  return (
    <ul className="tx-list">
      {transactions.map((t) => (
        <TransactionItem key={t.id} transaction={t} onUpdated={onUpdated} onDeleted={onDeleted} />
      ))}
    </ul>
  );
}
