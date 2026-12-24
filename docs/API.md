# Dime Detective API

- All routes live under `/api`. In dev, Vite proxies `/api` to Express on `:5000`.
- Call them through `api` in [`client/src/api/client.js`](../client/src/api/client.js). It throws `ApiError` with `.status` and `.message` on any non-2xx.
- Auth uses a session cookie (`dd.sid`, `httpOnly`). The browser sends it automatically; the client never reads or stores it.
- Every route except `/api/health` (returns `{ "status": "ok" }`), `/api/contact` (returns `{ "email" }`, the address on the privacy page, or `null`), `/api/bot-check` (below), sign-up, verifying an email, resetting a password, login and logout requires a logged-in user. The user always comes from the session, never from the request body or query.
- Every answer under `/api` has `Cache-Control: no-store`. In production, `GET` on any other address returns that file from the built client, or the app's page. A missing file under `/assets` is a `404`.

## Errors

Always `{ "error": "message" }`. A 500 is always `Internal server error`.

| Status | Meaning |
|--------|---------|
| `400` | Invalid input; the message says what is wrong |
| `401` | Not logged in (`{ "error": "Not logged in" }`), or wrong email/password on login |
| `403` | A login before the email is verified, or (in production) a change sent from another site's page |
| `404` | Not found, including another user's data |
| `409` | Conflict, e.g. the email already has an account |
| `429` | Too many attempts. `Retry-After` says how many seconds to wait, and the message says it in words |
| `503` | Sign-ups are used up for today, or the bot check isn't working. The message says which |

## Auth

A `user` in any response is always `{ "id", "name", "email", "theme", "onboarding" }`. `theme` is the theme saved in Settings (US-10), or `null` if none has been picked yet. `onboarding` is the stage of the first-run guide that comes next, or `done`. The password hash is never returned.

Signing up takes two steps, so every account has an email its owner can read.

### GET /api/bot-check

Returns `{ "siteKey" }`, the public key for the [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) box, or `null` if the server has no bot check, as in development. With one, the two routes that email a typed address, `signup/start` and `password/forgot`, also need `botToken`: the token from the box, which works once. A bad or missing one returns `400`, and nothing is counted or sent.

### POST /api/auth/signup/start

| Field | Rules |
|-------|-------|
| `email` | valid email, max 254 chars, saved in lowercase |
| `botToken` | needed if there is a bot check |

Returns `202 { "message": "Check your email" }`, the same whether or not the address has an account. The email has a link for the next step, or says that there already is an account. Each address gets one link a minute and five a day, and one place can ask 10 times an hour. After that it's a `429`. All sign-ups together get 60 emails a day, counted from midnight UTC, and then a `503` until the next day. That keeps the rest of the email service's 100 for password resets.

### POST /api/auth/signup/finish

| Field | Rules |
|-------|-------|
| `token` | from the link. It works once, for 24 hours, and a newer link replaces it |
| `name` | required, max 50 chars |
| `password` | at least 15 characters, at most 72 bytes (72 plain letters; accented letters and emoji take more), and not in a known data leak |

Creates the account with the email the link was sent to, and logs the user in. Returns `201 { "user": {...} }` and sets the session cookie. A link that no longer works returns `400`. If the address got an account in the meantime, it's a `409`. A name or password that is refused doesn't use up the link.

### POST /api/auth/verify

Body: `{ "token" }`, from the link that login sends to an account made before emails were verified. Returns `204`. The user then logs in as usual.

### POST /api/auth/login

Body: `{ "email", "password" }`. Returns `200 { "user": {...} }` and sets a fresh session cookie. A wrong email or wrong password both return the same `401 { "error": "Invalid email or password" }`. The right password for an account whose email isn't verified returns `403`, sends a link and opens no session.

After five wrong passwords in a row, the account has to wait before the next try, and gets a `429` until then: 30 seconds at first, doubling each time up to 15 minutes. It's the same for an email without an account. The right password, after the wait, starts the count again. Login, sign-up, verifying and resetting together also allow 20 requests per address in 15 minutes.

### POST /api/auth/password/forgot

Body: `{ "email" }`, and `botToken` if there is a bot check. Returns `202 { "message": "Check your email" }`, the same whether or not the address has an account. If it has one, it gets a link. It has the same limits as `signup/start`: one a minute and five a day for each address, counted separately from sign-up, and ten requests an hour from one place, counted together with it.

### POST /api/auth/password/reset

Body: `{ "token", "password" }`. The token is from the link and works once, for 30 minutes. The password follows the sign-up rules, and one that is refused doesn't use up the link. Returns `204`, logs out every browser and ends any wait after wrong passwords. The user then logs in. A link that no longer works returns `400`.

### POST /api/auth/logout

Ends the session and clears the cookie. Returns `204` with no body, even if you were already logged out.

### GET /api/auth/me

Returns `200 { "user": {...} }` for the logged-in user, or `401` if not logged in. The client calls this on page load to restore a session after a refresh.

```sh
curl -X POST localhost:5000/api/auth/signup/start -H 'Content-Type: application/json' -d '{"email":"dana@example.com"}'
# in development, the link is printed where the server runs; the token is the part after the #
curl -c jar.txt -X POST localhost:5000/api/auth/signup/finish -H 'Content-Type: application/json' \
  -d '{"token":"<token>","name":"Dana","password":"correct horse battery"}'
curl -b jar.txt localhost:5000/api/auth/me
```

### PATCH /api/auth/me

Settings (US-10): change the logged-in user's name and/or theme. The first-run guide saves its stage here too. Send any of them; nothing else in the body is read (an `email` or `passwordHash` sent here is ignored).

| Field | Rules |
|-------|-------|
| `name` | same as sign-up: required if sent, max 50 chars, trimmed |
| `theme` | one of `detective`, `light-modern`, `dark-modern`, `monokai`, `solarized-light`, `dracula` |
| `onboarding` | one of `look`, `transaction`, `budget`, `bill`, `goal`, `tour`, `done` |

Returns `200 { "user": {...} }`. A bad value returns `400` naming the field; a body with none of them returns `400 { "error": "Send a name, a theme or an onboarding stage to update" }`. Logged out returns `401`.

```sh
curl -b jar.txt -X PATCH localhost:5000/api/auth/me -H 'Content-Type: application/json' -d '{"theme":"dracula"}'
```

### POST /api/auth/me/password

Settings (US-10): change the password. Body `{ "currentPassword", "newPassword" }`; `newPassword` follows the sign-up rule.

Returns `204`. Every other browser is logged out, and password reset links sent earlier stop working. This one gets a new session (like at login) and stays logged in. Wrong current passwords are limited like logins. A missing current password returns `400 { "error": "Enter your current password" }`. A wrong one returns `400 { "error": "Current password is incorrect" }`: a `400`, not a `401`, because `401` means the session ended, and the client sends the user to the login page on a `401` from any route except login and sign-up. Logged out returns `401`.

### DELETE /api/auth/me

Deletes the account, everything in it and all its sessions. Body `{ "password", "userId" }`. `userId` is optional: if it isn't the logged-in user, nothing is deleted (`400`), which protects someone in an old tab. Returns `204`, clears the cookie and tells the owner by email. A missing or wrong password returns `400` and deletes nothing, and wrong ones are limited together with the password change. After a `500`, log in and try again: the account itself is deleted last.

## Limits on records

A user can have up to 10,000 transactions, 200 bills, 200 goals and 1,000 budgets. Adding one more returns `400`, for example `{ "error": "You can have up to 200 bills. Delete some to add more." }`. Paying a bill adds a transaction, so it counts too.

## Transactions

All transaction routes require login and only ever see the logged-in user's transactions.

## POST /api/transactions

| Field | Rules |
|-------|-------|
| `amount` | dollars, string or number, > 0, max 2 decimals (stored as integer cents) |
| `type` | `income` or `expense` |
| `category` | required, max 50 chars |
| `date` | `YYYY-MM-DD` only |
| `note` | optional, max 200 chars |
| `requestId` | optional but recommended: 8 to 64 letters, digits or dashes (e.g. `crypto.randomUUID()`) |

Invalid input returns `400` with a message naming the field. Success returns `201`:

```json
{ "transaction": { "id": "abc123", "amountCents": 1250, "type": "expense", "category": "Food", "date": "2026-10-09", "note": "Lunch", "createdAt": "2026-10-09T18:30:00.000Z" } }
```

**Duplicate protection:** send the same `requestId` again (a retry after a slow response, a double-click) and nothing new is saved. The response is `200` with the transaction saved the first time. Each user's `requestId`s are separate. Make a new `requestId` for each new transaction.

```sh
curl -b jar.txt -X POST localhost:5000/api/transactions -H 'Content-Type: application/json' \
  -d '{"amount":"12.50","type":"expense","category":"Food","date":"2026-10-09","note":"Lunch","requestId":"3f6c2a1e-8d4b-4c2f-9a7e-1b2c3d4e5f60"}'
```

## GET /api/transactions

Returns `200 { "transactions": [...] }`, newest first. Empty is `[]`.

```sh
curl -b jar.txt localhost:5000/api/transactions
```

## GET /api/transactions/categories

The choices for the category menu on the transaction and budget forms. Returns `200 { "categories": ["Bills", "Coffee", "Entertainment", "Food", ...] }`, A to Z:

- every category the user already has on a transaction or a budget, plus a starter list (`Bills`, `Entertainment`, `Food`, `Gas`, `Health`, `Paycheck`, `Rent`, `Shopping`, `Utilities`)
- each name once, ignoring capital letters in any alphabet; it shows the spelling the user uses most (three "Food" and one "FOOD" show as "Food"), and the user's spelling wins over a starter ("food" stays "food")
- savings goal names are left out (their transactions are goal money, added on the Goals page)

Nothing here is stored; the list is built from the user's data on each request. Logged out returns `401`.

```sh
curl -b jar.txt localhost:5000/api/transactions/categories
```

## PATCH /api/transactions/:id

Send only the fields to change (`amount`, `type`, `category`, `date`, `note`), with the same rules as POST. Returns `200 { "transaction": {...} }` with the updated transaction. An empty body returns `400`.

Another user's transaction, a deleted one, or a malformed id all return `404 { "error": "Transaction not found" }`. The API never reveals whether someone else's id exists.

```sh
curl -b jar.txt -X PATCH localhost:5000/api/transactions/abc123 -H 'Content-Type: application/json' -d '{"amount":"15.75"}'
```

## DELETE /api/transactions/:id

Deletes the transaction. Returns `204` with no body, or `404` as above (including a second delete of the same id).

```sh
curl -b jar.txt -X DELETE localhost:5000/api/transactions/abc123
```

## Budgets

All budget routes require login and only ever see the logged-in user's budgets. A budget is a monthly limit for one category. `period` is a month as `YYYY-MM`.

A budget in any response is:

```json
{ "id": "abc123", "category": "Food", "period": "2026-11", "limitCents": 25000, "spentCents": 4200, "remainingCents": 20800, "overLimit": false }
```

`spentCents` is never stored. It is the total of that month's `expense` transactions in the same category (capital letters ignored: "Food" and "food" count together). Income and other months are not counted.

**Category decision (T19):** categories stay free text, not a fixed list. Budgets and transactions are matched by name ignoring capital letters, so "Food" and "food" count together and a user can have only one budget per category and month. Trade-off: a typo ("Fod") creates a separate category, so the budget shows $0 spent. Capital letters are only folded for plain English letters (A to Z): an expense in "CAFÉ" is not counted by any budget, not even one named "CAFÉ". **Sprint 3 update:** the forms now pick a category from a menu (`GET /api/transactions/categories`) instead of free typing, so repeat entries reuse the same spelling; a brand-new category is still typed once. The server still accepts any name, so the API rules above are unchanged. `overLimit` is true only when spent is more than the limit, and `remainingCents` is negative then.

## GET /api/budgets

Optional `?period=YYYY-MM` (default: the current month). Returns `200 { "period": "2026-11", "budgets": [...] }` sorted by category. A malformed period returns `400`.

```sh
curl -b jar.txt 'localhost:5000/api/budgets?period=2026-11'
```

## POST /api/budgets

| Field | Rules |
|-------|-------|
| `category` | required, max 50 chars |
| `limit` | dollars, string or number, > 0, max 2 decimals (stored as integer cents) |
| `period` | optional `YYYY-MM`, default the current month |

Returns `201 { "budget": {...} }`. Invalid input returns `400` naming the field. A second budget for the same category and month (ignoring capital letters) returns `409 { "error": "You already have a Food budget for 2026-11" }`.

```sh
curl -b jar.txt -X POST localhost:5000/api/budgets -H 'Content-Type: application/json' -d '{"category":"Food","limit":"250.00","period":"2026-11"}'
```

## PATCH /api/budgets/:id

Body `{ "limit" }`, same rule as POST. Only the limit can change; for another category or month, create a new budget. Returns `200 { "budget": {...} }`. Another user's budget, a deleted one, or a malformed id all return `404 { "error": "Budget not found" }`.

## DELETE /api/budgets/:id

Returns `204`, or `404` as above (including a second delete).

## Bills

All bill routes require login and only ever see the logged-in user's bills. A bill is a recurring payment with a *next* due date. It never gets "finished": paying it moves the due date forward one cycle.

A bill in any response is:

```json
{ "id": "abc123", "name": "Rent", "amountCents": 120000, "dueDate": "2026-12-01", "frequency": "monthly", "lastPaidDate": "2026-11-01", "overdue": false }
```

`overdue` is true when `dueDate` is before today (UTC). `lastPaidDate` is `null` until the bill has been paid once.

**Next due date rule (T29):** `weekly` adds 7 days, `biweekly` adds 14. `monthly` keeps the same day of the month; if the next month is shorter it uses that month's last day (Jan 31 → Feb 28, or Feb 29 in a leap year). Plain `setMonth(+1)` would give Mar 3, which is wrong for a bill. See `server/src/services/recurrence.js`.

## GET /api/bills

Returns `200 { "overdue": [...], "upcoming": [...] }`, each sorted soonest due first.

```sh
curl -b jar.txt localhost:5000/api/bills
```

## POST /api/bills

| Field | Rules |
|-------|-------|
| `name` | required, max 50 chars |
| `amount` | dollars, string or number, > 0, max 2 decimals (stored as integer cents) |
| `dueDate` | required `YYYY-MM-DD` |
| `frequency` | required: `weekly`, `biweekly` or `monthly` |

Returns `201 { "bill": {...} }`. Invalid input returns `400` naming the field.

```sh
curl -b jar.txt -X POST localhost:5000/api/bills -H 'Content-Type: application/json' -d '{"name":"Rent","amount":"1200","dueDate":"2026-12-01","frequency":"monthly"}'
```

## PATCH /api/bills/:id

Any subset of the POST fields, same rules. Returns `200 { "bill": {...} }`, unchanged if the body is empty. Another user's bill, a deleted one, or a malformed id all return `404 { "error": "Bill not found" }`.

## DELETE /api/bills/:id

Returns `204`, or `404` as above.

## POST /api/bills/:id/pay

Body `{ "requestId" }` (optional but the client always sends one, same format as transactions: 8 to 64 letters, digits or dashes).

Writes an `expense` transaction for today (category `Bills`, note = bill name, amount = bill amount) and moves `dueDate` forward one cycle. Returns `201 { "bill": {...}, "transaction": {...} }`.

If a transaction with that `requestId` already exists, nothing is written or moved and it returns `200` with the existing transaction and the bill as it is. That's how a double-click on "Mark paid" only charges once. A new `requestId` pays the next cycle.

```sh
curl -b jar.txt -X POST localhost:5000/api/bills/abc123/pay -H 'Content-Type: application/json' -d '{"requestId":"4d1f2a3b-0000-4000-8000-000000000001"}'
```

## Savings goals

All goal routes require login and only ever see the logged-in user's goals. A goal is a name, a target amount and a deadline. It is returned as:

```json
{ "id": "abc123", "name": "Emergency fund", "targetCents": 100000, "deadline": "2027-06-01",
  "createdAt": "2026-11-01T18:00:00.000Z",
  "savedCents": 25000, "remainingCents": 75000, "reached": false,
  "entries": [{ "id": "t1", "type": "expense", "amountCents": 25000, "category": "Emergency fund", "date": "2026-11-02", "note": "", "createdAt": "2026-11-02T18:00:00.000Z" }] }
```

`savedCents` is never stored. Like a budget's `spentCents`, it is computed from the user's transactions whose **category matches the goal's name** (capital letters ignored, all dates). An `expense` adds to the goal, an `income` takes money out, and the total never shows below 0. `entries` are those transactions, newest first. To change a goal's progress, add, edit or delete transactions with the transaction routes above.

Things to know: a typo in a transaction's category creates a separate category that no goal matches, and a goal also counts older transactions in its category, even ones from before the goal was created.

## GET /api/goals

Returns `200 { "goals": [...] }`, soonest deadline first.

```sh
curl -b jar.txt localhost:5000/api/goals
```

## POST /api/goals

| Field | Rules |
|-------|-------|
| `name` | required, max 50 chars |
| `targetAmount` | dollars, string or number, > 0, max 2 decimals (stored as integer cents) |
| `deadline` | required `YYYY-MM-DD` |

Returns `201 { "goal": {...} }`. Invalid input returns `400` naming the field. A second goal with the same name (ignoring capital letters) returns `409 { "error": "You already have a Emergency fund goal" }`.

```sh
curl -b jar.txt -X POST localhost:5000/api/goals -H 'Content-Type: application/json' -d '{"name":"Emergency fund","targetAmount":"1000","deadline":"2027-06-01"}'
```

## DELETE /api/goals/:id

Deletes the goal and nothing else. Transactions are never deleted or changed: they keep their category and stay in the ledger. Creating a goal with the same name later picks them up again. Returns `204`. Another user's goal, a deleted one (including a second delete), or a malformed id all return `404 { "error": "Goal not found" }`.

## Reports

All report routes require login and only ever read the logged-in user's transactions. Nothing is stored: every number is computed from the ledger on each request.

## GET /api/reports/summary

Optional `?month=YYYY-MM` (default: the current month, in UTC). Returns `200`:

```json
{ "month": "2026-11", "incomeCents": 100000, "expenseCents": 5250, "savedToGoalsCents": 25000, "netCents": 69750,
  "byCategory": [{ "category": "Gas", "expenseCents": 4000 }, { "category": "Food", "expenseCents": 1250 }] }
```

- A transaction counts in a month from the 1st through the last day, dates in UTC (Nov 30 is in November, Dec 1 is not).
- `byCategory` is spending only, largest first. Categories are grouped ignoring capital letters in any alphabet ("Food" and "food", "Café" and "CAFÉ" are one category), and each row shows the spelling used most often.
- **Goal money (D-1):** a transaction whose category matches one of the user's savings goal names (see Savings goals; capital letters ignored the same way the Goals page does) is not income or spending. Expenses in that category add to `savedToGoalsCents`; income in it (taking money back out) subtracts. Those categories are left out of `byCategory`.
- **Goals are matched as they are today, for every month.** Goals have no history, so deleting a goal makes its past money count as spending again in every month (and a new goal named like an old category turns that category's past spending into savings). `netCents` is the same either way.
- `netCents` = `incomeCents - expenseCents - savedToGoalsCents`, which is every dollar in minus every dollar out that month. It can be negative.
- An empty month returns all zeros and `"byCategory": []`. A malformed month (`2026-13`, `2026-1`, `abc`, empty) returns `400 { "error": "month must be YYYY-MM" }`. Logged out returns `401`.

```sh
curl -b jar.txt 'localhost:5000/api/reports/summary?month=2026-11'
```

## GET /api/reports/trend

Optional `?months=` (whole number 1 to 12, default `6`) and `?end=YYYY-MM` (default: the current month). Returns the `months` months ending with `end`, both included, **oldest first**:

```json
{ "months": [
  { "month": "2026-06", "incomeCents": 0, "expenseCents": 0, "savedToGoalsCents": 0, "netCents": 0 },
  { "month": "2026-07", "incomeCents": 300000, "expenseCents": 120000, "savedToGoalsCents": 0, "netCents": 180000 }
] }
```

- Every month in the window is listed, even with no transactions (all zeros), so a chart always has the same number of bars.
- Each month uses exactly the same rules as `GET /api/reports/summary` (UTC months, goal money as `savedToGoalsCents`), so a month here always equals that month's summary totals.
- A bad `months` (`0`, `13`, `2.5`, `abc`) returns `400 { "error": "months must be a whole number from 1 to 12" }`; a bad `end` returns `400 { "error": "end must be YYYY-MM" }`. Logged out returns `401`.

```sh
curl -b jar.txt 'localhost:5000/api/reports/trend?months=6&end=2026-11'
```

## Case Files (insights)

## GET /api/insights

US-9. Optional `?month=YYYY-MM` (default: the current month, UTC). Runs every Case Files rule on the logged-in user's data and returns the clues that apply, most serious first:

```json
{ "month": "2026-11", "clues": [
  { "id": "over-budget", "title": "Over budget", "severity": "high", "reason": "Food is $100.00 over its $200.00 limit." },
  { "id": "spending-jump", "title": "Biggest spending jump", "severity": "medium", "reason": "Food spending jumped from $100.00 last month to $300.00 (+200%)." }
] }
```

| Rule `id` | Severity | Flags when |
|---|---|---|
| `over-budget` | high | a budget for that month is over its limit (exactly at the limit is not over) |
| `overdue-bills` | high | a bill's due date has passed without being paid (as of today, whatever `month` is asked for) |
| `spending-over-income` | medium | that month's spending is more than its income (money saved to goals is not spending) |
| `spending-jump` | medium | the category whose spending went up the most vs. the month before, if it went up by at least $50 **and** at least 50% (or from $0) |

The numbers come from the same code as the dashboard (`/api/reports/summary`), budgets and bills, so a clue always matches those pages. Nothing is stored. `clues` is `[]` when nothing applies. A malformed month returns `400 { "error": "month must be YYYY-MM" }`; logged out returns `401`.

```sh
curl -b jar.txt 'localhost:5000/api/insights?month=2026-11'
```

## GET /api/insights/findings

Case Files Studio. Optional `?month=YYYY-MM` (default: the current month, UTC). Compares the month with the user's own history and explains each result with evidence. `GET /api/insights` above is separate and unchanged. Returns `200`:

```json
{ "month": "2026-11", "asOf": "2026-11-18",
  "history": { "state": "ready", "monthsUsed": 6, "monthsNeeded": 3 },
  "forecast": {
    "expectedCents": 102000, "lowCents": 98000, "highCents": 118000,
    "title": "Where this month may end",
    "summary": "Your past months would put November 2026 between $980.00 and $1,180.00, with $1,020.00 in the middle.",
    "confidence": { "level": "medium", "basis": "Based on 6 months" },
    "evidence": [{ "label": "Recorded so far", "value": "$600.00" }, { "label": "Usually still to come", "value": "$340.00" },
                 { "label": "Bills still due", "value": "$80.00" }, { "label": "Usual month", "value": "$910.00" }],
    "method": "What is recorded, plus bills still due, plus what your past months usually still had to come. The real total can fall outside this range." },
  "findings": [{
    "id": "unusual-charge.9f2c4e1ab03d5c77.6920f0c2a1b2c3d4e5f60718", "kind": "unusual-charge", "severity": "medium",
    "title": "Unusually large Food charge",
    "summary": "$120.00 on Nov 12, 2026 is well above your typical Food charge of $20.00.",
    "confidence": { "level": "medium", "basis": "Based on 24 earlier charges" },
    "evidence": [{ "label": "Date", "value": "Nov 12, 2026" }, { "label": "Amount", "value": "$120.00" }, { "label": "Typical charge", "value": "$20.00" },
                 { "label": "Largest earlier charge", "value": "$31.00" }, { "label": "Charges compared", "value": "24" }],
    "method": "Flagged because it reached $70.00 and is larger than every earlier charge in this category.",
    "dismissible": true, "feedback": null, "relatedClue": null }],
  "feedbackCount": 1 }
```

| `kind` | Severity | Flags when |
|---|---|---|
| `bill-upcoming` | medium at 2 days or less, else low | a bill is due within 7 days (2 for a weekly bill), counted from today whatever `month` is |
| `possible-duplicate` | medium | the same date, amount, category and note is recorded more than once, at $10.00 or more ($50.00 without a note), and no earlier day has a repeat like it (repeats that were refunded or paid a bill don't count) |
| `unusual-charge` | medium | a charge is far above the typical one in its category (at least $50 more) and larger than all of the 8 or more before it |
| `category-high` | medium | a category is well above its typical month (at least $25 more), refunds left out |
| `recurring-price-up` | low | a steady recurring charge went up by at least 5% and $1 |
| `recurring-untracked` | low | a steady weekly, biweekly or monthly charge has no matching bill |

- At most 2 `unusual-charge`, 2 `possible-duplicate`, 3 `category-high` and 3 recurring findings (both kinds together) are returned.
- `history.state` is `none` (no transactions in the 12 months before `month` or in it), `learning` (fewer than 3 full months) or `ready`. A full month has at least 3 transactions, not counting goal money.
- `forecast` is `null` for any month but the current one, on the last day of the month, with fewer than 3 full months, when nothing is still to come (`lowCents` would equal `highCents`), and whenever the data is unclear.
- A bill payment typed by hand counts toward one due date that month. It can be late by any number of days, or early by up to 3 (weekly), 7 (biweekly) or 14 (monthly). If its note is the bill's name the amount can differ, and payments add up until they reach half the bill. If only its category matches, the category must usually have 3 charges a month or fewer, and the amount must be within 10% (at least $1).
- `confidence.level` is `certain`, `high`, `medium` or `low`. The forecast is never `high`. `severity` is never `high`; that belongs to the four rules.
- `dismissible` is `false` for a bill due within 2 days. `feedback` is `"useful"` or `null`. `feedbackCount` is how many answers of both kinds the user has stored.
- `relatedClue` is `"spending-jump"` when the finding is about the same category as that rule, otherwise `null`.
- Category totals use the dashboard's rules, so they match `/api/reports/summary`. At most 5,000 transactions are read; past that, the oldest month loaded is left out.
- A malformed month returns `400 { "error": "month must be YYYY-MM" }`; logged out returns `401`.

```sh
curl -b jar.txt 'localhost:5000/api/insights/findings?month=2026-11'
```

## POST /api/insights/feedback

| Field | Rules |
|-------|-------|
| `findingId` | the `id` of a finding |
| `verdict` | `useful` or `dismiss` |

Saves the answer for 180 days. Sending it again replaces the verdict and restarts the 180 days. Returns `200`:

```json
{ "feedback": { "findingId": "category-high.9f2c4e1ab03d5c77.2026-11", "verdict": "dismiss" }, "feedbackCount": 2 }
```

- `dismiss` hides that finding. For `category-high`, `unusual-charge` and `recurring-price-up`, later findings about the same subject also need a bigger difference: 1.5 times the usual one after one dismissal, 2 times after two.
- `useful` lists the subject first within its severity, lowers the difference needed to 0.8 times, and cancels earlier dismissals.
- Feedback never hides a clue from `GET /api/insights`, a bill due within 2 days, or the forecast, and never changes a total.
- Errors: `400 { "error": "findingId is not valid" }` or `400 { "error": "verdict must be 'useful' or 'dismiss'" }`. The server doesn't check that the finding exists right now.

```sh
curl -b jar.txt -X POST localhost:5000/api/insights/feedback -H 'Content-Type: application/json' -d '{"findingId":"category-high.9f2c4e1ab03d5c77.2026-11","verdict":"dismiss"}'
```

## DELETE /api/insights/feedback/:findingId

Takes one answer back. Returns `200 { "feedbackCount": 1 }`, even if there was nothing to delete. A malformed id returns `400` as above.

## DELETE /api/insights/feedback

"Start fresh": deletes all of the user's answers. Returns `204`.

## Frontend notes

Format cents as dollars:

```js
new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amountCents / 100)
```

`date` is a plain `YYYY-MM-DD` string. Show it as is, or pass `timeZone: 'UTC'` if you format it with `Date`.
