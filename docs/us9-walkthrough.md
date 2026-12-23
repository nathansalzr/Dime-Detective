# US-9 walkthrough: Case Files, clues about your money

What we built for US-9 ("Case Files" spending insights, Sprint 3), which files belong to which part, what each piece does, and why.
This is the feature that makes Dime Detective a *detective*: instead of only showing numbers, the dashboard points out what deserves a closer look and explains why.

> **Added since then:** below these four clues the panel now shows findings from the user's own history and a forecast. See [Case Files: findings and forecast](case-files-studio-walkthrough.md). The four rules and their route are unchanged. The empty text is now "No open cases from the four checks."

## What it does

- A **Case Files** panel on the dashboard lists **clues** for this month, most serious first. Each clue has a title, a severity written as a word (High / Medium), and a **reason** with the actual numbers (AC2).
- Four rules run on the user's own data (AC1 asks for at least three):

| Rule | Severity | Example clue |
|---|---|---|
| Over budget | High | "Food is $100.00 over its $200.00 limit." |
| Bills past due | High | "Phone ($45.00, due Jan 1, 2020) is past due." |
| Spending more than you earn | Medium | "You spent $250.00 more than you earned in November 2026 ($1,250.00 spent, $1,000.00 earned)." |
| Biggest spending jump | Medium | "Food spending jumped from $100.00 last month to $250.00 (+150%)." |

- Nothing to flag shows **"No open cases from the four checks."** instead of an empty box or an error (AC4).
- Like the other dashboard parts, the panel loads on its own, shows "Still loading…" when slow, and has **Try again** if it fails (the T38 pattern).

```
Dashboard ── GET /api/insights?month=2026-11 ──► requireAuth
                                                getInsights(userId)
                                                ├─ gatherData (all in parallel, all scoped to this user)
                                                │    getSummary(this month)    ← US-8 reports
                                                │    getSummary(last month)    ← US-8 reports
                                                │    listBudgets(this month)   ← US-5
                                                │    listBills() → overdue     ← US-7
                                                ├─ for each rule: rule.check(data) → { reason } | null
                                                └─ drop nulls, sort high → medium
          ◄── { month, clues: [{ id, title, severity, reason }, ...] }
```

**Key point:** the rules don't query the database. All the data is loaded once, by code that other pages already use, and handed to each rule. A rule is just a function from data to "clue or nothing".

## Files

| Part | Files | What's in them |
|---|---|---|
| Rules | `server/src/services/insights/rules/overBudget.js`, `overdueBills.js`, `spendingOverIncome.js`, `spendingJump.js` | One rule per file: `{ id, title, severity, check(data) }` |
| Engine | `server/src/services/insights/index.js` | `RULES`, `gatherData`, `getInsights` (run, filter, sort) |
| Text | `server/src/services/insights/format.js` | Money, dates and months written the same way the pages show them |
| Route | `server/src/controllers/insights.js`, `server/src/routes/insights.js`, `server/src/routes/index.js` | `GET /api/insights` behind `requireAuth` |
| Shared month math | `server/src/services/reports.js` | `cleanMonth`, `shiftMonth`, `toMonth` now exported for the engine |
| Server tests | `server/tests/insights.rules.test.js` (unit, one group per rule), `server/tests/insights.test.js` (API) | 22 unit + 7 API tests |
| Panel | `client/src/components/CaseFilesPanel.jsx`, `client/src/index.css` (Case Files section), `client/src/pages/DashboardPage.jsx` | The panel and its place on the dashboard; the "coming soon" Case Files tile is gone |
| Client tests | `client/src/components/CaseFilesPanel.test.jsx`, `client/src/pages/DashboardPage.test.jsx`, `client/src/App.test.jsx` | Panel states; dashboard part counts now include Case Files |

## What each piece does

| Piece | Job |
|---|---|
| `overBudget` | Lists every budget with `overLimit` (US-5's rule: more than the limit) and by how much |
| `overdueBills` | Names each overdue bill with its amount and due date; one sentence for one bill, a list for several |
| `spendingOverIncome` | Compares the month's spending with its income, using the dashboard's numbers, so goal savings don't count as spending |
| `spendingJump` | Compares each category with last month (ignoring capital letters) and keeps the **largest dollar increase** that is at least $50 **and** at least 50% (or from $0) |
| `gatherData` | Loads this month's and last month's summaries, this month's budgets and the overdue bills, all at the same time |
| `getInsights` | Validates `month`, runs every rule, keeps the clues, sorts high before medium |
| `CaseFilesPanel` | Calls `/api/insights` for the dashboard's month and shows loading, error + Try again, "No open cases", or the list |

## Design decisions (and why)

- **One rule, one file, one shape:** adding a rule means writing one small file and adding it to `RULES`. Nothing else changes, and each rule can be tested on its own (the roadmap's "one unit test per rule").
- **Rules are pure functions:** they get plain data and return a clue or `null`, with no database calls. The unit tests build that data by hand, so they're fast, need no database, and can test exact edges.
- **Reuse the numbers the user already sees:** the engine calls the same summary (US-8), budgets (US-5) and bills (US-7) code as those pages. A clue saying "Food is $100.00 over" always matches the Budgets page, and goal savings are treated the same way everywhere (D-1).
- **A jump must be big in dollars *and* percent:** a $3 coffee that doubled isn't interesting, and rent going from $1,000 to $1,050 is normal. Requiring at least $50 **and** at least 50% filters both. The thresholds are constants at the top of the rule, and the tests check the exact boundary ($50 and 50% is flagged; $49.99 isn't).
- **Only the single biggest jump:** a list of every category that went up would bury the signal. One clue points at the one place worth checking first.
- **The reason is written by the server:** every clue explains itself with real amounts (AC2), so the panel doesn't need to know how any rule works. A future mobile app would get the same explanations.
- **Severity as a word, not just a color:** "High" / "Medium" badges plus a colored edge, so it reads correctly for colorblind users and screen readers.
- **Overdue bills are "as of today":** a bill is overdue or not right now, whatever month is open. This is documented in `docs/API.md`.

## Security

- **Confidentiality:** the route is behind `requireAuth`, uses only `req.session.userId`, and every data source it calls is already scoped to that user. A test seeds another user with a month that would trigger every rule and checks this user gets no clues.
- **Input handling:** `month` is validated before any query (`400 { error }` for bad values, including empty).
- **No new data stored:** clues are computed on each request, so there's nothing extra to protect or keep in sync.

## Tests

- **Rule unit tests (`insights.rules.test.js`, 22):** every rule has the required shape. Over budget: two over, one exactly at the limit (not over), none. Overdue: two bills, one bill (grammar), none. Spending over income: over, no income at all, equal or under, goal savings not counted, empty month. Jump: biggest of several, capital letters ignored, new category from $0, too small in dollars ($49.99), too small in percent (+40%), exact boundary ($50 and 50%), spending that went down, empty months.
- **API tests (`insights.test.js`, 7):** a month that triggers all four rules (order high → medium, each clue's shape and text); a new account gets `[]`; the comparison crosses a year boundary (December → January); another user's data is never used; bad month 400; default month; 401 logged out.
- **Panel tests (`CaseFilesPanel.test.jsx`, 4):** clues with titles and severity words; each reason shown; "No open cases" without an error; failure message and Try again.

**Not covered:** the panel's look across themes and at phone width (checked by hand). The rules are tested on seeded data, not on months of real use, so the $50 / 50% thresholds may need tuning.

## What's next

- Two more rules: a goal that is nearly done and a goal that has stalled. Each is one new file plus its tests.
