import { useEffect, useId, useState } from 'react';
import { api } from '../api/client.js';

export const NEW_OPTION = 'New category…';
const NEW_VALUE = '__new__';

// Same list the server offers new accounts, used if the menu can't load (so the form
// still works with the API down).
const STARTERS = ['Bills', 'Entertainment', 'Food', 'Gas', 'Health', 'Paycheck', 'Rent', 'Shopping', 'Utilities'];

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const byName = (a, b) => a.localeCompare(b);

// The category field for transactions and budgets: a menu of the user's own categories
// (GET /api/transactions/categories), so they pick "Food" instead of retyping it and
// risking "food" or "Fod". "New category…" opens a name box for something new; typing a
// name they already have uses the existing spelling. Styled like the other form fields.
export default function CategorySelect({ value, onChange, label = 'Category' }) {
  const [choices, setChoices] = useState(null); // null until loaded
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const newId = useId();

  useEffect(() => {
    let ignore = false;
    api
      .get('/transactions/categories')
      .then((data) => Array.isArray(data?.categories) ? data.categories : STARTERS)
      .catch(() => STARTERS)
      .then((list) => {
        if (!ignore) setChoices([...list].sort(byName));
      });
    return () => {
      ignore = true;
    };
  }, []);

  const list = choices ?? [];
  // A transaction being edited keeps its category in the menu, even an old one.
  const options = value && !adding && !list.some((c) => c === value) ? [...list, value].sort(byName) : list;
  const match = draft.trim() === '' ? undefined : list.find((c) => sameName(c, draft.trim()));

  function pick(event) {
    if (event.target.value === NEW_VALUE) {
      setAdding(true);
      setDraft('');
      onChange('');
    } else {
      onChange(event.target.value);
    }
  }

  function type(event) {
    const text = event.target.value;
    setDraft(text);
    const existing = list.find((c) => sameName(c, text.trim()));
    onChange(existing ?? text.trim());
  }

  function backToList() {
    setAdding(false);
    setDraft('');
    onChange('');
  }

  return (
    <div className="category-select">
      <label className="field">
        <span className="field__label">{label}</span>
        <select className="input" value={adding ? NEW_VALUE : value} onChange={pick} disabled={choices === null}>
          <option value="">{choices === null ? 'Loading…' : 'Choose a category…'}</option>
          {options.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={NEW_VALUE}>{NEW_OPTION}</option>
        </select>
      </label>

      {adding && (
        <div className="field">
          <label className="field__label" htmlFor={newId}>
            New category name
          </label>
          <div className="category-select__new">
            <input id={newId} className="input" maxLength={50} placeholder="Books" value={draft} onChange={type} autoFocus />
            <button type="button" className="btn btn--ghost btn--small" onClick={backToList}>
              Choose from list
            </button>
          </div>
          {match && <p className="field__hint">You already have “{match}”, so it will be used.</p>}
        </div>
      )}
    </div>
  );
}
