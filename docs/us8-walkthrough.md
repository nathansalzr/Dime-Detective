# US-8 walkthrough: dashboard with totals and charts

What we're building for US-8 (Sprint 3, Nathan), which files belong to which task, what each piece does, and why.
US-8 is the **core of the Sprint 3 release target**: every earlier feature (transactions, budgets, goals, bills) feeds one screen that answers "where does my month stand?"
Status: **all US-8 tasks built: T34 summary API, T35 trend API, T36 tests, T37 dashboard UI, T38 failure states.** Waiting on review (and D-1 sign-off) before merge.

## What it does

- `GET /api/reports/summary?month=YYYY-MM` returns one month's **income, spending, money saved to goals, net**, and **spending by category** (largest first) for the logged-in user.
- Every number is **computed from the ledger on each request**. Nothing is stored, so a total can't drift out of date after an edit or delete.
- Money moved into a savings goal is reported as **"saved to goals"**, not as spending (D-1), so saving doesn't make the month look worse.
- `GET /api/reports/trend?months=6&end=YYYY-MM` returns the **last 6 months of income, spending, saved and net**, oldest first, with empty months filled with 0 so the chart always has 6 bars.
- Both endpoints share one set of rules, so **any month in the trend equals that month's summary**.
- The **Dashboard page** now opens with four cards (income, spending, saved to goals, net), a **spending-by-category** bar chart and a **6-month income vs. spending** chart, above the feature tiles.
- **When something goes wrong (T38),** each part of the dashboard loads on its own: a failed trend still leaves the cards and category chart on screen. The message says whether the server can't be reached or had a problem, a **Try again** button reloads just that part, and a slow server gets "Still loading…" after 5 seconds.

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
| **T35** Trend API | same service, controller and route files | `GET /api/reports/trend`: window of 1-12 months ending at `end`, empty months filled |
| **T36** Tests (TE-01) | `server/tests/reports.test.js` | One test per input category: normal month, empty month, month edges, leap-year February, invalid month, another user's data, goal money, logged out; plus the trend cases below |
| **T37** Dashboard UI | `client/src/pages/DashboardPage.jsx`, `client/src/components/CategoryChart.jsx`, `client/src/components/TrendChart.jsx`, `client/src/lib/format.js` (`formatMonth`), `client/src/index.css` (dashboard overview section), `client/src/pages/DashboardPage.test.jsx`, `client/src/App.test.jsx` | Loads both reports in parallel; summary cards; two CSS bar charts; loading, empty and error states |
| **T38** Failure paths | `client/src/hooks/useApiData.js`, `client/src/components/LoadNotice.jsx`, `client/src/pages/DashboardPage.jsx`, `client/src/index.css` (`.load-notice`), `client/src/pages/DashboardPage.test.jsx` | Per-part loading, error messages by cause, Try again, "Still loading…" |
| **T44 / D-1** Goal money rule | `server/src/services/reports.js`, `docs/API.md` | Goal-category transactions go to `savedToGoalsCents` (proposed; Albert confirms in review) |
| Docs | `docs/API.md` (Reports section), `docs/ROADMAP.md` (Phase 8 ticks), this file | The API contract the dashboard UI builds against |

## What each piece does

### `server/src/services/reports.js` (T34)

| Function | Job |
|---|---|
| `cleanMonth(value, field)` | No value means the current month (same as budgets). Anything that isn't `YYYY-MM` with a real month 01-12 is a `400 { error }` |
| `cleanMonthCount(value)` | `months` for the trend: a whole number 1-12, default 6 |
| `shiftMonth(month, by)` | Moves a month forward or back as a UTC date on the 1st, so "6 months ending Mar 2026" correctly starts in Oct 2025 |
| `totals(userId, start, end)` | **The one aggregation both endpoints use:** transactions from `start` up to (not including) `end`, added up per month, exact spelling and type; the goal-name lookup runs **in parallel**. Then spellings that differ only in capital letters are merged in JavaScript, labeled with the most-used spelling |
| `fold(name)` | The **one** way capital letters are ignored in reports, for both categories and goal names (JavaScript `toLowerCase`, which handles every alphabet) |
| `addRow(month, row, goalNames)` | **The one place the money rules live:** a row is goal money, income or spending |
| `getSummary(userId, query)` | One month: totals plus `byCategory`, largest first |
| `getTrend(userId, query)` | Builds the full list of months first (all zeros), then fills in the aggregated rows, oldest first |

### Controller and route

- `routes/reports.js` puts **`requireAuth` in front of every report route**, so a logged-out request is a `401` before any database work happens.
- `controllers/reports.js` passes only `req.session.userId` and the query to the service. It never reads a user id from the request.

### Dashboard UI (T37)

| Piece | Job |
|---|---|
| `DashboardPage` | Works out **this month in the user's own time zone**, then loads `/reports/summary?month=` and `/reports/trend?months=6&end=` with two separate `useApiData` calls, so each part shows "Loading…", its data, or its own error (see T38 below) |
| `Stat` (inside the page) | One card: label + dollar amount. Income is green, spending red, and net is green or red depending on its sign |
| `CategoryChart` | One horizontal bar per category, largest first. Bar length is relative to the **largest category**; the row also shows the amount and its **share of all spending** ("$250.00 (20%)") |
| `TrendChart` | One column per month with an income bar and a spending bar on **one shared scale**, a legend, and a text label per month for screen readers |
| `formatMonth` | "2026-11" to "Nov 2026" / "November 2026", in UTC so it never shows the wrong month |

### Failure paths (T38): the Sprint 3 failure-path improvement

| Piece | Job |
|---|---|
| `useApiData(path)` | A small React hook: loads one GET route and tracks `data`, `error`, `loading`, `slow`, plus `retry()`. The dashboard uses it twice, so the summary and the trend succeed or fail **independently** |
| `describeError(err)` | Turns a failure into a message the user can act on: **no response** (offline or API stopped) = "Can't reach the server…"; **5xx** = "The server had a problem…"; a 401 never shows here because `api/client.js` already sends the user to login |
| `LoadNotice` | What a part shows before its data: "Loading…", then "Still loading… this is taking longer than usual." after 5 s, or the error with **Try again** (disabled and labeled "Trying again…" while the retry runs) |

| Failure | Before T38 | After T38 |
|---|---|---|
| One report fails | The whole overview disappears behind one message | The other part still shows; only the failed card shows an error |
| API stopped / offline | "Couldn't load…, then refresh" | "Can't reach the server…" + Try again, no page refresh (also when a proxy answers 502/503/504, which is what Vite does in dev when Express is stopped) |
| Server error (500) | Same generic message | "The server had a problem…" + Try again |
| Slow server | "Loading…" forever | "Still loading…" after 5 s |
| Double-click Try again | (no button) | The button is disabled during the retry, so one click = one request |

## Design decisions (and why)

- **Compute, don't store:** totals are derived from transactions every time, like budget `spentCents` and goal `savedCents`. One source of truth means AC4 ("totals match the underlying transactions exactly") holds by design, not by keeping two copies in sync.
- **One aggregation, grouped by category and type:** MongoDB adds up thousands of transactions in one pass and returns a handful of rows. Pulling every transaction into Node and looping would be slower and use more memory as the ledger grows.
- **UTC month boundaries:** dates are stored as midnight UTC, so the month is `[Nov 1 00:00 UTC, Dec 1 00:00 UTC)`. Using local time would let a Nov 30 expense slip into December for some users. The boundary tests check exactly this.
- **Categories ignore capital letters, folded in one place:** "Food" and "food" are one row, the same idea as the budgets rule from Sprint 2 (T19) (budgets still fold A to Z only; see "What these tests don't prove"). Code review found that MongoDB's `$toLower` only lowercases A to Z while JavaScript lowercases every alphabet, so a goal named "Über trip" counted as *saved* on the Goals page but as *spending* on the dashboard. Now the database adds up exact spellings and JavaScript does all the folding, for categories and goal names alike. The label is the most-used spelling, so one stray "FOOD" doesn't replace three "Food"s.
- **Goals are matched as they exist today (D-1 trade-off):** goals have no history, so deleting a goal makes its past money show as spending again. We kept this (documented in `docs/API.md` and pinned by a test) because fixing it needs dated goal records, which is bigger than this sprint. Net is correct either way.
- **Goal money is "saved", not "spent" (D-1):** US-6 records a contribution as an expense in a category named after the goal. Counting it as spending would punish saving, which the Sprint 2 review flagged. We split it out, and **net stays every dollar in minus every dollar out**, so the ledger still balances.
- **Same validation style as budgets:** a malformed month is a `400` with a clear message, never a crash or an empty result that looks like "no spending".
- **Summary and trend share one aggregation and one rule function:** if the two endpoints each had their own math, the dashboard cards and the chart could disagree about the same month. A test checks that one trend month equals the summary for that month, goal money included.
- **Empty months are filled in on the server:** the database only returns months that have transactions. Building the list of months first and filling in what exists means the chart always gets exactly 6 bars, and the UI doesn't need its own date math.
- **The month is grouped in UTC inside the database** (`$dateToString` with `timezone: 'UTC'`), matching the UTC month window, so a transaction on the 1st can't land in the previous month's bar.
- **`end` is a parameter, not just "today":** tests pin exact months (including a year boundary) without faking the clock, and the UI can later show older windows.
- **`months` is capped at 12:** a dashboard needs 6; the cap keeps one request from asking the database to scan years of history.
- **The browser picks the month, not the server:** the server's default month is UTC, which is already December on the evening of Nov 30 in California. The dashboard sends the user's local month (the same way the Budgets page does), so it never jumps to an empty next month early.
- **Plain CSS bars instead of a chart library:** no new package to install, audit or keep updated, and nothing extra in the bundle. The bars use only the theme tokens (`--color-income`, `--color-expense`, `--color-chip`), so they follow every theme in the picker, and they're simple `<li>` elements a test can check exactly.
- **Numbers are always text too:** every bar has its amount next to it (category chart) or in a label a screen reader reads (trend chart). Color is never the only way to tell income from spending; the cards also say the word.
- **Two scales on purpose:** category bars compare against the largest category, so small categories are still visible; trend bars share one scale across all six months, so a tall bar always means more money than a short one.
- **Each report loads and fails on its own (T38):** our first version loaded both with `Promise.all`, so one failed request hid everything. Splitting them means a trend outage still leaves this month's numbers visible, which is the part users check most. This is "fail safely" from Sprint 2 applied to the UI: degrade one piece, keep the rest working.
- **Errors say what happened, not how:** the user learns whether to check their connection or just wait, but never sees stack traces or database errors (the API already replaces 500 details with "Internal server error").
- **Retry keeps the error on screen and disables the button:** the button doesn't jump around while it works, and a second click can't fire a duplicate request (the same double-submit idea as the `requestId` on transactions).
- **Slow isn't the same as broken:** after 5 seconds we say "Still loading…" instead of showing an error, because the request may still succeed (a sleeping free-tier database, for example).
- **The "Reports & Charts" tile was removed:** the dashboard *is* that feature now. Case Files now says "Coming in Sprint 3" (US-9).

## Security: where this lands on the CIA triad

- **Confidentiality:** this is the most sensitive endpoint so far. One call returns a person's whole month: income, spending habits, savings. So the user comes **only** from the server-side session (`req.session.userId`), and the aggregation's `$match` always filters by that user. Test TE-01e seeds another user's $500 expense and proves it never shows up; the logged-out test proves a `401`. TE-05 repeats this check on the release candidate.
- **Integrity:** the endpoint is read-only and computes from stored transactions; it accepts no amounts from the browser.
- **Availability / input handling:** bad `month`, `end` or `months` values (including arrays from `?month=a&month=b`) are rejected before any query runs, and the 12-month cap limits how much one request can make the database scan.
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

Trend (T35):

| Partition | Case | Expected |
|---|---|---|
| Normal window | July income + rent, November food, `end=2026-11` | Jun-Nov in order; empty June all 0; July net 180000; November net -5000 |
| Year boundary + window edges | Sep 30 2025, Oct 1 2025, Mar 31 2026, Apr 1 2026, `end=2026-03` | Oct 2025-Mar 2026; only the two inside dates count |
| Consistency | one month with a goal deposit | trend month equals the summary totals for that month |
| Defaults | no query | 6 months, ending this month |
| Another user | other user's $500 expense | every month 0 |
| Invalid | `months` 0, 13, 2.5, abc; `end` 2026-13, abc | `400 { error }` each |
| Logged out | no session | `401` |

Dashboard UI (T37), `client/src/pages/DashboardPage.test.jsx` with a fake API:

| Check | Expected |
|---|---|
| AC1 cards | income $3,000.00, spending $1,250.00, saved $200.00, net $1,550.00; requests use the local month |
| AC1 loss | a negative net shows "-$1,450.00" in the loss style |
| AC2 categories | Rent then Food, "$1,000.00 (80%)" and "$250.00 (20%)"; bars 100% and 25% |
| AC3 trend | 6 months oldest first; "Jul 2026: income $3,000.00, spending $1,500.00"; shared scale (100% and 50%) |
| Empty account | "No spending this month yet" and "No income or spending in the last 6 months yet"; net $0.00 |
| Navigation | feature tiles still link to Budgets and Bills |

Failure paths (T38):

| Check | Expected |
|---|---|
| Server error (500) | "The server had a problem…" with a Try again in each failed part |
| No connection (fetch throws) | "Can't reach the server…" |
| Try again | the summary is fetched again and the cards appear; the trend is **not** re-fetched |
| One part fails | cards and category chart show; only the "Last 6 months" card has the error and Try again |
| Double-click Try again | exactly one extra request |
| Slow server (fake timers) | "Loading…" then "Still loading…" after 5 s, in both parts |

Full suite: 168 server + 94 client tests pass; lint and build clean.

**Still to check by hand:** the layout in a real browser across themes and on a phone-width window (tests check content and bar sizes, not looks).

Code-review follow-ups: a goal named "Über trip" is matched in any capitals; "Café" x2 + "CAFÉ" x1 is one row labeled "Café"; another user's goal named "Food" never turns this user's Food spending into savings; deleting a goal makes its past money count as spending (pinned on purpose); and 502/503/504 from a proxy show "Can't reach the server".

**What these tests don't prove:** time zones are only tested in UTC (a user entering dates in another zone isn't simulated). The Budgets page (Sprint 2) still folds capital letters A to Z only, so for categories like "Café" vs "CAFÉ" the dashboard groups them but a budget doesn't; that's a separate fix in `services/budgets.js`. A dashboard tab left open past midnight on the 1st keeps showing last month until it's refreshed.

## What's next

- Open the PR for `feat/us8-dashboard`; Albert reviews it (T46) and confirms the D-1 goal-money rule (T44).
- Record TE-01 results on the Test Evidence sheet (`npm test` output); TE-02 uses the dashboard plus a stopped API to show the T38 error path.
- US-9 Case Files (Roman) adds its panel to this page.
