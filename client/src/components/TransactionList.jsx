import { formatCents, formatDate } from '../lib/format.js';

// US-2 (T7): shows saved transactions. The page passes them in already sorted
// newest first. Income and expense get a +/− sign as well as a color, so the
// difference doesn't rely on color alone.
export default function TransactionList({ transactions, loading, error }) {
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
      {transactions.map((t) => {
        const isIncome = t.type === 'income';
        return (
          <li key={t.id} className="tx-item">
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
          </li>
        );
      })}
    </ul>
  );
}
