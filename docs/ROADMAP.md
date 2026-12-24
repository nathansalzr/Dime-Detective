# Dime Detective Roadmap

How Dime Detective was built, one layer at a time, and what is still open. Each phase says what it covers, what it teaches, and how we know it's done.

- **Course project:** Sep 23 to Dec 11, 2026, for CECS 443 (Software Project Management and Testing), in three sprints. Work after that is listed under "After the sprints".
- **Stack:** Node 24, Express 5, MongoDB + Mongoose, React 19 + Vite, Vitest + Supertest, GitHub Actions.
- **Rule for every phase:** work on a branch, open a PR, and merge only when CI is green.
- **Who built what:** from Sprint 2 on, each person owned whole user stories, front end and back end, with one branch per story.

## What is still open

- **Hosting:** put it online. The server is ready for a host (Phase 10)
- **Hardening:** a limit on records per user (Phase 10)
- **Accounts:** a second login step (authenticator app)
- **Transactions:** filters and pages (Phase 4)
- **Case Files:** clues for a goal that is nearly done or has stalled (Phase 9)
- **Budgets:** ignore capitals in every alphabet, as the dashboard already does
- **Bills:** use the user's own date instead of UTC
- **Tooling:** a request logger (Phase 1) and a test coverage report (Phase 10)

## Phases

| # | Phase | Planned for | Status |
|---|---|---|---|
| 0 | Project foundation | Sep 23 | Done |
| 1 | Backend fundamentals + database | Sep 28 | Done, except the request logger |
| 2 | Data model design | Oct 5 | Done |
| 3 | Authentication | Oct 12 to Oct 19 | Done |
| 4 | Transactions API (the ledger) | Oct 19 | Done, except filters and paging |
| 5 | Frontend foundation | Oct 26 | Done |
| 6 | Feature slices: budgets, goals, bills | Nov 2 to Nov 16 | Done |
| 7 | Recurring dates | Nov 16 | Done for bills, without scheduled jobs |
| 8 | Reports + dashboard | Nov 23 | Done |
| 9 | Detective insights | Nov 30 | Done, except clues about goals |
| 10 | Deploy + hardening | Dec 7 | Demo and README done; hosting and hardening open |

## Progress by sprint

**Sprint 1 (Oct 7 to 13, tag `v0.1-sprint1`): done.** A user can add a transaction and immediately see it in their list (US-1, US-2).
- Backend: `HttpError` + JSON error handling, `Transaction` model (integer cents, `income`/`expense`), `POST` and `GET /api/transactions`, in-memory MongoDB for tests, `docs/API.md`, `docs/data-model.md`.
- Frontend: routing and app shell, dashboard with a tile per feature, a placeholder login (replaced in Sprint 2), theme picker, add-transaction form, transaction list.
- How and why: [`docs/sprint-1-walkthrough.md`](sprint-1-walkthrough.md).

**Sprint 2 (Oct 28 to Nov 3, tag `v0.2-sprint2`): done.** A user can create an account and log in, fix or remove their own transactions, and plan with a monthly category budget and a savings goal.
- US-3 sign up, log in, log out, and US-4 edit or delete a transaction. How and why: [accounts and sessions](auth-and-sessions.md).
- US-5 monthly budgets, US-6 savings goals.

**Sprint 3 (November 2026, tag `v0.3-sprint3`): done.** One screen answers "where does my month stand?" and points out what needs a closer look.
- US-7 recurring bills.
- US-8 [dashboard with totals and charts](us8-walkthrough.md).
- US-9 [Case Files, the four rules](us9-walkthrough.md).
- US-10 [Settings, with the theme saved to the account](us10-walkthrough.md).
- [Category menu](category-select-walkthrough.md), so one category keeps one spelling.

**After the sprints (December 2026)**
- [Case Files findings and forecast](case-files-studio-walkthrough.md), which compare a month with the user's own history.
- [Dark 3D look, menu, top bar, 3D charts and the Motion setting](depth-and-motion-walkthrough.md).
- A demo on made-up data (`server/scripts/demo.js`), checked in CI.

## How to work on a story
1. Pull the latest `main` and create your branch: `feat/<story-id>-<short-desc>`.
2. Read `docs/API.md` before you write a route. If you add or change one, update `docs/API.md` in the same PR so everyone else can build against it.
3. Every protected route goes behind `requireAuth` and takes the user from `req.session.userId`, never from the request body or query.
4. Ship tests with the feature: Vitest + Supertest for the server, Testing Library for the client.
5. Run `npm run lint`, `npm test`, and `npm run build` from the root before you push.
6. Open a PR, ask a teammate to review it within 24 hours, and merge only when CI is green. Nobody merges their own PR.
7. Stacked PRs: merge bottom-up into `main`, and retarget the next PR to `main` before deleting a merged branch. Deleting first closes the PR above it.

---

## Phase 0: Project foundation (done)

**Learn:** monorepo layout, npm workspaces, why `app.js` is separate from `server.js`, env config.

- [x] `server/` (Express API) and `client/` (React + Vite) as npm workspaces
- [x] `npm run dev` starts both; Vite proxies `/api/*` to `localhost:5000`
- [x] `GET /api/health` + central 404/error middleware
- [x] `loadEnv()` fails loudly when env vars are missing
- [x] Vitest + Supertest (server) and Vitest + Testing Library (client)
- [x] oxlint, `.editorconfig`, `.gitattributes`, `.nvmrc`, a `.gitignore` that blocks `.env`
- [x] GitHub Actions CI: lint, test, build on every push to `main` and every PR

**Getting started on your machine:**
- [ ] Create your own `server/.env` from `server/.env.example`. Never commit it.
- [ ] Run `npm install`, then `npm run dev`, and check that the footer says "API status: ok".
- [ ] Read through `server/src` and `client/src` once so you know where each layer lives.

**Why it's built this way:** small files with one job each, secrets kept out of git, no hard-coded URLs, and tests from day one.

---

## Phase 1: Backend fundamentals + database

**Learn:** the HTTP request lifecycle, Express middleware order, routers, async errors, MongoDB Atlas.

- [x] Free MongoDB Atlas cluster, IP access list, connection string in `server/.env`
- [x] `npm run dev:server` connects (you see `MongoDB connected`)
- [ ] A `requestLogger` middleware (method, path, status, ms), placed in the right spot in `app.js` (not built yet)
- [x] An `HttpError` class (`new HttpError(400, 'msg')`) that `errorHandler` understands
- [x] Tests for the 404 and error shapes (`server/tests/app.test.js`, `server/tests/errors.test.js`)

**Think about:** why must error-handling middleware be registered after every route? What happens to errors from routes registered below it?

**Done when:** the server boots against Atlas and every error comes back as `{ error }` JSON with the right status.

---

## Phase 2: Data model design

**Learn:** document modeling, references vs. embedding, schema validation, indexes, storing money correctly.

Design before coding: keep the models in `docs/data-model.md` up to date. The Mermaid ER diagram there also counts as a CECS 443 artifact.

| Model | Key fields | Design notes |
|---|---|---|
| `User` | nameEncrypted, emailEncrypted, emailLookup (unique), passwordHash, theme | Built (US-3). No arrays of references to other collections; query them by `userId` instead |
| `Transaction` | userId, date, **amountCents** (int), **type** (`income`/`expense`), category, note, requestId | Built (US-1, US-4). Integer cents, always positive, with a `type` instead of mixed signs |
| `Budget` | userId, category, limitCents, period (`YYYY-MM`) | Built (US-5). Don't store a running `amountSpent` (it drifts out of sync); compute spent from transactions |
| `Goal` | userId, name, targetCents, deadline | Built (US-6). Use a real deadline date, not a duration + unit. Don't store a saved amount: compute it from transactions whose category matches the goal name, like Budget |
| `Bill` | userId, name, amountCents, dueDate, dueDay, frequency, lastPaidDate | Built (US-7). No stored status: paying moves `dueDate` forward. Date math lives in `services/recurrence.js` |
| `InsightFeedback` | userId, findingId, verdict | Built (Case Files findings). Expires after 180 days |

- [x] Transaction and User models in `server/src/models/`
- [x] Indexes: `{ userId, date, createdAt }` on Transaction, unique `emailLookup` on User, unique `{ userId, requestId }` on Transaction
- [x] Budget model, with unique `{ userId, category, period }`
- [x] Goal model
- [x] Bill model (US-7)
- [x] `mongodb-memory-server` and `tests/setup-db.js`, so tests use a throwaway in-memory database
- [x] Model tests: required fields, enums, cents must be an integer

**Done when:** every model has tests against the in-memory database, and the diagram matches the code.

---

## Phase 3: Authentication (US-3)

**Learn:** password hashing, sessions vs. tokens, cookies, auth middleware, input validation.

- [x] `bcryptjs`, `express-session`, `connect-mongo` in the server workspace
- [x] Sessions stored in MongoDB (`connect-mongo`), signed with `SESSION_SECRET` from env, never hard-coded
- [x] `POST /api/auth/signup/start` and `/finish`, `POST /api/auth/verify`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- [x] `requireAuth` middleware that reads only `req.session.userId`. Never trust a `userId` from the body or query: that's an IDOR hole, where anyone could read anyone's data
- [x] Cookie: `httpOnly`, `sameSite: 'lax'`, `secure` in production
- [x] Tests: sign up, log in, `/me`, log out, wrong password, duplicate email, protected route without a cookie returns 401
- [x] Login rate limiting: removed in Sprint 2 because it got in the way of testing. Back since December 2026 as an option of `createApp()` that most tests switch off
- [x] Email verification before an account is made
- [x] Password reset by email
- [ ] Stretch: Google sign-in

**Done when:** every new route can be locked with one `requireAuth`, and the auth tests pass.

---

## Phase 4: Transactions API (the ledger)

**Learn:** REST design, CRUD, pagination, filtering, ownership checks, test-driven development.

Every feature (budgets, goals, bills, recurring items) eventually reads or writes transactions, so the ledger comes first.

- [x] `POST` and `GET /api/transactions`, newest first (US-1, US-2)
- [x] `PATCH` and `DELETE /api/transactions/:id`, always filtered by `userId: req.session.userId` (US-4)
- [x] Duplicate-safe add: a `requestId` per add, so a retried request can't save twice
- [x] Routes, then controllers, then services: routes stay thin and the rules live in services
- [x] Test that user A can't edit or delete user B's transaction
- [ ] `GET /api/transactions?from=&to=&type=&category=&page=` (filters and paging)

**Done when:** full CRUD with ownership enforced, and tests cover the normal path and the edge cases.

---

## Phase 5: Frontend foundation

**Learn:** React components, state, effects, React Router, context, controlled forms, protected routes.

- [x] React Router, a shared layout with nav, and a page outlet
- [x] `AuthContext` + `useAuth()` backed by `/api/auth/me`
- [x] Login and Sign-up pages with validation and error messages
- [x] `ProtectedRoute` that redirects to `/login`
- [x] Transactions page: list, add, edit, delete
- [x] Component tests: login and sign-up errors, protected-route redirect, edit and delete

**Done when:** you can sign up, log in, add a transaction, refresh, and stay logged in.

---

## Phase 6: Feature slices

**Learn:** building one feature vertically (model, API, tests, UI) before starting the next.

Each story is its own branch and PR.

1. **Budgets (US-5, Sprint 2)**
   - [x] CRUD API; `spent` computed with an aggregation over that month's expense transactions
   - [x] UI: progress bars, over-limit warning; enable the dashboard tile
2. **Savings goals (US-6, Sprint 2)**
   - [x] Create, list, and delete API; `saved` computed from transactions in the goal's category (expenses add, income takes out)
   - [x] UI: progress bars, days left; enable the dashboard tile
3. **Bills (US-7, Sprint 3)**
   - [x] CRUD + `POST /bills/:id/pay` (writes a transaction, moves the due date one cycle; double-click safe via `requestId`)
   - [x] Upcoming and overdue list
   - [x] `services/recurrence.js` with `nextDueDate` and month-end / leap-year tests (T29)
   - [x] UI: Bills page (add form, overdue + upcoming, Mark paid); dashboard tile enabled

**Done when:** each slice has API tests, at least one UI test, and is merged through a green PR.

---

## Phase 7: Recurring dates

**Learn:** date math, pure functions, idempotency (doing something twice must not charge twice).

- [x] `services/recurrence.js` with `nextDueDate(date, frequency, dueDay)`, a pure function tested on month ends, leap years and Jan 31 to Feb 28
- [x] Paying a bill writes the expense and moves its due date one cycle. A `requestId` makes a double-click safe
- [x] The forecast uses the same function to find the due dates left in a month

**Changed from the plan:** we first planned a scheduled job that would create due bills and income by itself. It was not built. The user confirms each payment, so the list only holds money that really moved. Recurring income isn't supported.

---

## Phase 8: Reports + dashboard

**Learn:** MongoDB aggregation pipelines, charting, shaping data for the UI.

- [x] `GET /api/reports/summary?month=`: income, expenses, net, and totals by category (one `$group` aggregation; US-8)
- [x] `GET /api/reports/trend?months=6`: monthly income vs. expense (US-8, empty months filled with 0)
- [x] Dashboard: summary cards, a category chart, a 6-month bar chart (US-8). First as plain CSS bars; since December 2026 in 3D with `three`, with the CSS bars as the fallback
- [x] Tests with seeded transactions and exact expected totals (summary and trend: `server/tests/reports.test.js`, TE-01)

**Done when:** the dashboard numbers match a hand-calculated test fixture.

---

## Phase 9: Detective insights

**Learn:** a rules engine, turning data into advice. This is the feature that makes the product ours.

Build **"Case Files"**: clues about your money.
- [x] `services/insights/` with each rule as `{ id, title, severity, check(data) → clue | null }` (US-9, Sprint 3)
- [x] Starter rules: overspending vs. income, exceeded budgets, overdue bills
- [ ] More starter rules: a goal nearly done, a stalled goal
- [x] Detective rule: biggest spending jump vs. last month
- [x] More detective rules: a recurring charge that went up or isn't on the Bills page, an unusual one-off expense, built as findings from the user's own history ([plan](case-files-studio-plan.md))
- [x] `GET /api/insights` + a Case Files panel on the dashboard
- [x] One unit test per rule (`server/tests/insights.rules.test.js`)

**Done when:** every rule is unit-tested and the dashboard shows relevant clues for a seeded demo account.

---

## Phase 10: Deploy + hardening

**Learn:** production builds, separate environments, hosting, security basics.

- [x] Express serves `client/dist` in production (one origin, so session cookies just work)
- [x] `trust proxy`, so the `secure` login cookie is set behind the host's HTTPS proxy
- [ ] Deploy to a host such as Render or Railway
- [ ] Production env vars set in the host's dashboard, never in git
- [x] `secure` cookies in production
- [x] `helmet` with a content security policy, and a check that changes come from this site
- [x] A clean stop when the host replaces the server, and `railway.json` with the build, start and health check
- [x] Login rate limiting, longer passwords checked against known leaks, and sessions that end
- [x] Demo accounts on made-up data (`node server/scripts/demo.js`)
- [ ] Test coverage report (`vitest --coverage`) for the final deliverable
- [x] README: screenshots, how to run, architecture diagram
- [ ] Live URL in the README

**Done when:** the live URL works with the demo account and CI is green on `main`.

---

## Ideas for later

Debt payoff planner (snowball vs. avalanche), CSV import from a bank export, email or in-app notifications, Google sign-in, global search.
