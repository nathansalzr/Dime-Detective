# Category menu walkthrough: pick a category instead of typing it

What we built so categories stay consistent, which files belong to which part, what each piece does, and why.
Budgets (US-5), savings goals (US-6), the dashboard (US-8) and Case Files (US-9) all group money **by category name**. They all read those names from transactions, so one typo ("Fod" instead of "Food") quietly splits a category: the budget shows $0 spent and the dashboard shows two bars. This change stops that at the source.

## What it does

- The **Category** field on the transaction form (add and edit) and the **Budgets** form is now a **menu** of the user's own categories, A to Z, plus a starter list for new accounts.
- **"New category…"** at the bottom opens a **New category name** box for something new.
- Typing a name the user already has, in any capitals ("food"), **uses the existing spelling** ("Food") and says so: *You already have "Food", so it will be used.*
- When editing an old transaction, its current category stays in the menu **the whole time the form is open**, even if it's unusual or a goal name, so a wrong pick can always be undone.
- If the menu can't load (API down), it still offers the starter list and "New category…", so the form keeps working.

```
Form opens
  │ GET /api/transactions/categories ─────► server: distinct names from transactions + budgets
  │                                          + starter list, minus goal names, A to Z
  │ ◄──────────────────────────────────── { categories: ["Bills", "Coffee", "Food", ...] }
  ▼
[ Category ▾ ]  pick "Food" ──────────────────────────► form value "Food"
                pick "New category…" → [ New category name ]
                                         type "food" ──► form value "Food" (existing spelling)
                                         type "Books" ─► form value "Books"
```

## Files

| Part | Files | What's in them |
|---|---|---|
| Server | `server/src/services/categories.js`, `server/src/controllers/transactions.js`, `server/src/routes/transactions.js` | `listCategories(userId)` and the `GET /api/transactions/categories` route (behind `requireAuth`) |
| Server tests | `server/tests/transactions.categories.test.js` | Starter list, own categories, one entry per name, most-used spelling, non-English capitals, goal names left out (any capitals), starter lists match, other users isolated, 401 |
| Menu | `client/src/components/CategorySelect.jsx`, `client/src/index.css` (`.category-select__new`) | The menu, the New category box, the existing-spelling match, the offline fallback |
| Menu tests | `client/src/components/CategorySelect.test.jsx` | A to Z order, pick, edit keeps old value, new name, capital-letter match, back to list, API down |
| Forms | `client/src/components/TransactionForm.jsx`, `client/src/pages/BudgetsPage.jsx` | Use `CategorySelect` instead of a text box |
| Test helper | `client/src/test/categoryMenu.js` | Answers the menu's request in tests and picks a category like a user would |
| Docs | `docs/API.md` | The new route and an update to the T19 category decision |

## What each piece does

| Piece | Job |
|---|---|
| `listCategories(userId)` | Two small aggregations (transactions, budgets) count how often each **exact spelling** is used. JavaScript then merges spellings that differ only in capitals, keeps the **most-used** one, fills gaps from the starter list, removes goal names, and sorts A to Z |
| `client/src/lib/starterCategories.js` | The client's copy of the starter list (the offline fallback). A server test checks it matches the server's |
| `CategorySelect` | Loads the list once when the form opens. Shows "Loading…" until then, so nobody picks from an empty menu |
| "New category…" | Swaps the menu to a name box with **Choose from list** to go back. What's typed becomes the form's value, matched to an existing name when it's the same word |
| `key` on the menu | After a transaction or budget is added, the form gets a **fresh menu**, which also picks up a category that was just created |

## Design decisions (and why)

- **Fix it where the names are born:** every feature reads categories from transactions, so the transaction form is where typos start. A menu there helps budgets, goals, the dashboard and Case Files at once, with no change to their code.
- **A menu with "New category…", not a fixed list:** in Sprint 2 (T19) the team chose free-text categories so people can track what matters to them. A fixed list would undo that; a menu of *their own* names keeps the freedom and removes the retyping.
- **Matching ignores capital letters, the same rule as the server:** budgets and reports already treat "Food" and "food" as one category. The menu uses the same rule, and it snaps "food" to the user's existing "Food", so the transaction list doesn't show both spellings either.
- **The user's spelling beats the starter list:** if someone has always written "food", the menu shows "food", not a second "Food".
- **Most-used spelling, folded in one place (code review fix):** our first version let the database pick the spelling with `$min`, and capitals sort first, so one stray "FOOD" replaced three "Food"s and the menu spread the stray spelling. It also lowercased with MongoDB's `$toLower`, which only knows A to Z, so a goal named "CAFÉ FUND" wasn't left out. Now the database only counts exact spellings, and JavaScript does all the folding and picks the most-used one.
- **The original category is remembered (code review fix):** the first version only kept the current value in the menu, so picking "Food" by mistake while editing a "Trip" row made "Trip" disappear. The menu now remembers the category the form opened with.
- **Goal names are left out:** money for a goal is added on the Goals page, which writes the category itself. Showing goal names here would invite people to record savings as spending (the D-1 issue).
- **The server still accepts any category:** the menu is a convenience, not a security control. Validation stays on the server (required, max 50 characters), because anyone can call the API without our form.
- **It fails safe:** if the categories request fails, the form still works with the starter list and "New category…", instead of blocking someone from recording a transaction.
- **Same look as the other fields:** a plain `<select>` with the existing `.field` / `.input` styles, like the Type menu beside it, so it follows every theme and keyboard and screen-reader users get the browser's own menu.

## Security

- **Confidentiality:** the list is built only from the logged-in user's data (`req.session.userId`). A test seeds another user's "Secret hobby" category and proves it never appears; logged out returns `401`.
- **Integrity:** the menu doesn't replace server validation; a hand-made request still goes through the same checks as before.

## Tests

- **Server (6):** new account gets the starter list A to Z; own categories from transactions and budgets are added; "coffee"/"COFFEE" appear once and "food" keeps the user's spelling; goal names are left out; another user's categories never show; 401 when logged out.
- **Menu (7):** A to Z then "New category…"; picking sets the value; editing keeps an old category selected; a new name becomes the value; "food" becomes "Food" with the hint; "Choose from list" goes back and clears; with the API down, the starter list still shows.
- **Forms:** the existing transaction, add-form and budget tests now pick categories from the menu, the way a user would.

Code-review follow-ups: most-used spelling wins; "Café"/"CAFÉ" are one entry; a "Café fund" goal is left out in any capitals; the client and server starter lists match; while editing, the original category survives switching away and back, and isn't shown twice in other capitals.

Full suite: 157 server + 88 client tests pass; lint and build clean.

**What this doesn't prevent:** a typo the **first** time a new category is typed. After that, the menu offers the typo too, so it can be fixed by editing the transaction. The menu now ignores capitals in any alphabet, but the Sprint 2 Budgets code still folds A to Z only, so "Café" and "CAFÉ" share one menu entry while a budget would still treat them separately.

**Known limitation (accepted):** each form loads the menu once when it opens. A new category created while *editing* a row doesn't appear in the *add* form's menu until the page is reloaded or the next transaction is added. Typing it again in the add form still works.

## What's next

- Roman reviews the Budgets form change (his page).
- Possible follow-up: rename or merge a category everywhere at once (fixes an old typo in one step).
