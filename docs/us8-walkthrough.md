# US-8 walkthrough: dashboard with totals and charts

What we're building for US-8 (Sprint 3, Nathan), which files belong to which task, what each piece does, and why.
US-8 is the **core of the Sprint 3 release target**: every earlier feature (transactions, budgets, goals, bills) feeds one screen that answers "where does my month stand?"
Status: **T34 summary API and T36 tests done**. T35 trend API, T37 dashboard UI and T38 failure states are next; this page grows with each one.

## What it does

- `GET /api/reports/summary?month=YYYY-MM` returns one month's **income, spending, money saved to goals, net**, and **spending by category** (largest first) for the logged-in user.
- Every number is **computed from the ledger on each request**. Nothing is stored, so a total can't drift out of date after an edit or delete.
- Money moved into a savings goal is reported as **"saved to goals"**, not as spending (D-1), so saving doesn't make the month look worse.
- Coming next: a 6-month income vs. spending trend (T35), and the dashboard cards and charts that show all of this (T37, T38).

```
Browser (dashboard)                 Express API                                   MongoDB
  │ GET /api/reports/summary?month=2026-11
  │ ───────────────────────────────► requireAuth: user = req.session.userId
  │                                  service: validate month, build UTC range
  │                                  ├── aggregate transactions ($match user + month,
  │                                  │   $group by category + type) ──────────────► transactions
  │                                  └── find the user's goal names ─────────────► goals
  │                                  split rows: goal money | income | spending
  │ ◄─────────────────────────────── 200 { incomeCents, expenseCents, savedToGoalsCents, netCents, byCategory }
```

**Key point:** the database does the adding up (one `$group` pass over that month), and the service only sorts the few resulting rows into buckets. Dollars never come from the browser, and the user never comes from the URL.

## Files by task

| Task | Files | What's in them |
|---|---|---|
| **T34** Summary API | `server/src/services/reports.js`, `server/src/controllers/reports.js`, `server/src/routes/reports.js`, `server/src/routes/index.js` | Month validation, UTC month range, the aggregation, the goal-money split; route mounted at `/api/reports` behind `requireAuth` |
| **T36** Tests (TE-01) | `server/tests/reports.test.js` | One test per input category: normal month, empty month, month edges, leap-year February, invalid month, another user's data, goal money, logged out |
| **T44 / D-1** Goal money rule | `server/src/services/reports.js`, `docs/API.md` | Goal-category transactions go to `savedToGoalsCents` (proposed; Albert confirms in review) |
| Docs | `docs/API.md` (Reports section), `docs/ROADMAP.md` (Phase 8 ticks), this file | The API contract the dashboard UI builds against |

## What each piece does

### `server/src/services/reports.js` (T34)

| Function | Job |
|---|---|
| `cleanMonth(value)` | No month means the current month (same as budgets). Anything that isn't `YYYY-MM` with a real month 01-12 is a `400 { error }` |
| `monthRange(month)` | First day of the month up to (not including) the first day of the next, in **UTC**, the same way every transaction date is stored |
| `getSummary(userId, query)` | Runs the aggregation and the goal lookup **in parallel**, then sorts each row into goal money, income or spending and builds `byCategory` |

### Controller and route

- `routes/reports.js` puts **`requireAuth` in front of every report route**, so a logged-out request is a `401` before any database work happens.
- `controllers/reports.js` passes only `req.session.userId` and the query to the service. It never reads a user id from the request.

## Design decisions (and why)

- **Compute, don't store:** totals are derived from transactions every time, like budget `spentCents` and goal `savedCents`. One source of truth means AC4 ("totals match the underlying transactions exactly") holds by design, not by keeping two copies in sync.
- **One aggregation, grouped by category and type:** MongoDB adds up thousands of transactions in one pass and returns a handful of rows. Pulling every transaction into Node and looping would be slower and use more memory as the ledger grows.
- **UTC month boundaries:** dates are stored as midnight UTC, so the month is `[Nov 1 00:00 UTC, Dec 1 00:00 UTC)`. Using local time would let a Nov 30 expense slip into December for some users. The boundary tests check exactly this.
- **Categories ignore capital letters:** "Food" and "food" are one row, matching the budgets rule from Sprint 2 (T19), so the dashboard and the Budgets page agree. `$min` picks one spelling to show so the label doesn't change between requests.
- **Goal money is "saved", not "spent" (D-1):** US-6 records a contribution as an expense in a category named after the goal. Counting it as spending would punish saving, which the Sprint 2 review flagged. We split it out, and **net stays every dollar in minus every dollar out**, so the ledger still balances.
- **Same validation style as budgets:** a malformed month is a `400` with a clear message, never a crash or an empty result that looks like "no spending".

## Security: where this lands on the CIA triad

- **Confidentiality:** this is the most sensitive endpoint so far. One call returns a person's whole month: income, spending habits, savings. So the user comes **only** from the server-side session (`req.session.userId`), and the aggregation's `$match` always filters by that user. Test TE-01e seeds another user's $500 expense and proves it never shows up; the logged-out test proves a `401`. TE-05 repeats this check on the release candidate.
- **Integrity:** the endpoint is read-only and computes from stored transactions; it accepts no amounts from the browser.
- **Availability / input handling:** bad `month` values (including arrays from `?month=a&month=b`) are rejected before any query runs.
- **Known limitation (project-wide):** login has no rate limit (team decision in Sprint 2), so a guessed password would expose this data too. Recorded in the Sprint 3 risk log.

## Tests

`server/tests/reports.test.js` (TE-01 on the Test Evidence sheet). Each test is Arrange (seed transactions), Act (call the API), Assert (exact cents).

| Partition | Case | Expected |
|---|---|---|
| Normal month (TE-01a) | $1,000 income, $12.50 Food, $40 Gas | income 100000, spending 5250, net 94750; Gas then Food |
| Normal month, mixed case | "Food" + "food" | one Food row, 1500 |
| Empty month (TE-01b) | data only in another month | all 0, `byCategory: []` |
| Month edges (TE-01c) | Oct 31, Nov 1, Nov 30, Dec 1 | only Nov 1 + Nov 30 count |
| Leap year (TE-01c) | Feb 29 vs Mar 1, 2028 | only Feb 29 counts |
| Invalid month (TE-01d) | `2026-13`, `2026-00`, `2026-1`, `abc`, empty | `400 { error }` each |
| No month (TE-01d) | no query | current month |
| Another user (TE-01e) | other user's $500 expense | not included |
| Goal money (D-1) | $300 into a goal, $50 back out | saved 25000, not spending; net still 73000 |
| Logged out | no session | `401` |

Full suite: 157 server + 79 client tests pass; lint and build clean.

**What these tests don't prove:** time zones are only tested in UTC (a user entering dates in another zone isn't simulated), and goal matching ignores capital letters only for plain A-Z letters (same as budgets).

## What's next

- **T35:** `GET /api/reports/trend?months=6`, monthly income vs. spending with empty months filled with 0.
- **T37:** dashboard summary cards, a spending-by-category chart and a 6-month bar chart (plain CSS/SVG bars using the theme colors, pending team agreement).
- **T38:** clear error, empty and slow states on the dashboard (the Sprint 3 failure-path improvement), with client tests.
