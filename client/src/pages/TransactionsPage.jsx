// Sprint 1 home: add a transaction (US-1) and see the list (US-2).
// The two sections below are where AddTransactionForm (T5) and TransactionList (T7) go.
export default function TransactionsPage() {
  return (
    <div className="page">
      <h1>Transactions</h1>

      <section className="card" aria-labelledby="add-heading">
        <h2 id="add-heading">Add a transaction</h2>
        {/* T5: <AddTransactionForm onAdded={...} /> */}
        <p className="muted">The add-transaction form goes here (T5).</p>
      </section>

      <section className="card" aria-labelledby="list-heading">
        <h2 id="list-heading">Your transactions</h2>
        {/* T7: <TransactionList transactions={...} /> */}
        <p className="muted">The transaction list goes here (T7).</p>
      </section>
    </div>
  );
}
