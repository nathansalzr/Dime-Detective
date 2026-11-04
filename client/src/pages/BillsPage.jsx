import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import BillItem from '../components/BillItem.jsx';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

// Today as YYYY-MM-DD in the user's own timezone, for the date input default.
const todayText = () => new Date().toLocaleDateString('en-CA');

// US-7: add recurring bills, see what's overdue and what's coming up, and mark
// them paid. The server decides overdue vs upcoming and sends two lists.
export default function BillsPage() {
  const [overdue, setOverdue] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(todayText);
  const [frequency, setFrequency] = useState('monthly');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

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

  async function handleAdd(event) {
    event.preventDefault();
    const cleanAmount = amount.trim();
    if (name.trim() === '') return setFormError('Name is required.');
    if (!AMOUNT_PATTERN.test(cleanAmount) || Number(cleanAmount) <= 0) {
      return setFormError('Enter an amount like 45.00 (more than 0, up to 2 decimals).');
    }
    if (dueDate === '') return setFormError('Pick a due date.');

    setSaving(true);
    setFormError('');
    try {
      await api.post('/bills', { name: name.trim(), amount: cleanAmount, dueDate, frequency });
      // reload so the new bill lands in the right list in the right order
      await loadBills();
      setName('');
      setAmount('');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  // After pay / delete the bill can move between lists, so just reload both.
  function handleChanged() {
    loadBills().catch(() => setLoadError("Couldn't refresh your bills. Please reload the page."));
  }

  const empty = !loading && !loadError && overdue.length === 0 && upcoming.length === 0;

  return (
    <div className="page">
      <h1>Bills</h1>

      <section className="card" aria-labelledby="add-bill-heading">
        <h2 id="add-bill-heading">Add a bill</h2>
        <form className="tx-form" onSubmit={handleAdd} noValidate>
          <label className="field">
            <span className="field__label">Name</span>
            <input className="input" maxLength={50} placeholder="Rent" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span className="field__label">Amount ($)</span>
            <input className="input" inputMode="decimal" placeholder="1200.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="field">
            <span className="field__label">Next due date</span>
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field__label">Repeats</span>
            <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          <div className="tx-form__wide tx-form__actions">
            {formError && (
              <p className="error-text" role="alert">
                {formError}
              </p>
            )}
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Saving…' : 'Add bill'}
            </button>
          </div>
        </form>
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
