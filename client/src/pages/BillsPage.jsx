import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import AddBillForm from '../components/AddBillForm.jsx';
import BillItem from '../components/BillItem.jsx';

// US-7: add recurring bills, see what's overdue and what's coming up, and mark
// them paid. The server decides overdue vs upcoming and sends two lists.
export default function BillsPage() {
  const [overdue, setOverdue] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  function loadBills() {
    return api.get('/bills').then((data) => {
      setOverdue(data.overdue);
      setUpcoming(data.upcoming);
    });
  }

  useEffect(() => {
    let ignore = false;
    api
      .get('/bills')
      .then((data) => {
        if (ignore) return;
        setOverdue(data.overdue);
        setUpcoming(data.upcoming);
      })
      .catch(() => {
        if (!ignore) setLoadError("Couldn't load your bills. Check that the API is running, then refresh.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  // After pay / delete the bill can move between lists, so just reload both.
  function handleChanged() {
    loadBills().catch(() => setLoadError("Couldn't refresh your bills. Please reload the page."));
  }

  const empty = !loading && !loadError && overdue.length === 0 && upcoming.length === 0;

  return (
    <div className="page">
      <h1>Bills</h1>

      <section className="card" aria-labelledby="add-bill-heading" data-tour="bills">
        <h2 id="add-bill-heading">Add a bill</h2>
        {/* reload so the new bill lands in the right list in the right order */}
        <AddBillForm onAdded={loadBills} />
      </section>

      {loading && <p role="status">Loading bills…</p>}
      {loadError && (
        <p className="error-text" role="alert">
          {loadError}
        </p>
      )}
      {empty && (
        <section className="card">
          <p className="tx-empty">No bills yet. Add your first one above.</p>
        </section>
      )}

      {overdue.length > 0 && (
        <section className="card bills-section--overdue" aria-labelledby="overdue-heading">
          <h2 id="overdue-heading">Overdue ({overdue.length})</h2>
          <ul className="bill-list">
            {overdue.map((bill) => (
              <BillItem key={bill.id} bill={bill} onChanged={handleChanged} />
            ))}
          </ul>
        </section>
      )}

      {upcoming.length > 0 && (
        <section className="card" aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading">Upcoming ({upcoming.length})</h2>
          <ul className="bill-list">
            {upcoming.map((bill) => (
              <BillItem key={bill.id} bill={bill} onChanged={handleChanged} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
