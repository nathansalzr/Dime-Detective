import { useEffect, useId, useState } from 'react';
import { api } from '../api/client.js';
import { STARTER_CATEGORIES as STARTERS } from '../lib/starterCategories.js';

export const NEW_OPTION = 'New category…';
const NEW_VALUE = '__new__';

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
  // The category the form opened with (when editing). It stays in the menu the whole
  // time, so picking something else by mistake can always be undone, even for a name
  // the list leaves out (a goal name) or doesn't have (an old, unusual one).
  const [original] = useState(value);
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
  // Add the original category if it isn't there yet. If the list has it in other capitals
  // ("Food" while editing a "food" row), show the transaction's own spelling instead of
  // both, so the menu never lists the same category twice.
  const options = original ? [...list.filter((c) => !sameName(c, original)), original].sort(byName) : list;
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
