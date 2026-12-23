# Dime Detective Roadmap

This is our plan for building Dime Detective one layer at a time. Each phase says what we're building, what to learn along the way, and how we know it's done. If you're picking up a story, find its phase here first, then check the Sprint backlog for who owns it.

- **Window:** Sep 23 to Dec 11, 2026 (the CECS 443 final).
- **Stack:** Node 24, Express 5, MongoDB Atlas + Mongoose, React 19 + Vite, Vitest + Supertest, GitHub Actions.
- **Rule for every phase:** work on a branch, open a PR, and merge only when CI is green. That habit is the CECS 443 content: project management and testing.
- **Who builds what:** from Sprint 2 on, each person owns whole user stories, front end and back end. One branch per story (`feat/us3-auth`, `feat/us5-budgets`, ...).

| # | Phase | Target week | Status |
|---|---|---|---|
| 0 | Project foundation | Sep 23 | Done |
| 1 | Backend fundamentals + database | Sep 28 | Mostly done (request logger not built) |
| 2 | Data model design | Oct 5 | In progress: Transaction and User models done; Budget and Goal in Sprint 2 |
| 3 | Authentication | Oct 12 to Oct 19 | Built in Sprint 2 (US-3), in review |
| 4 | Transactions API (the ledger) | Oct 19 | Create, list, edit, delete built (US-1, US-2, US-4); filters and paging not started |
| 5 | Frontend foundation | Oct 26 | Built: routing, layout, login/sign-up, protected pages, transactions page |
| 6 | Feature slices: budgets, goals, bills | Nov 2 to Nov 16 | Budgets (US-5) and goals (US-6) in Sprint 2; bills (US-7) in Sprint 3 |
| 7 | Recurring engine + scheduled jobs | Nov 16 | Not started |
| 8 | Reports + dashboard | Nov 23 | Not started |
| 9 | Detective insights | Nov 30 | Not started |
| 10 | Deploy + hardening | Dec 7 | Not started |

Target weeks are a starting guess. We'll line them up with the CECS 443 syllabus milestones as we get them.

## Progress by sprint

**Sprint 1 (Oct 7 to 13, tag `v0.1-sprint1`): done.** A user can add a transaction and immediately see it in their list (US-1, US-2).
- Backend: `HttpError` + JSON error handling, `Transaction` model (integer cents, `income`/`expense`), `POST` and `GET /api/transactions`, in-memory MongoDB for tests, `docs/API.md`, `docs/data-model.md`.
- Frontend: routing and app shell, dashboard with a tile per feature, placeholder login, theme picker, add-transaction form, transaction list.
- How and why: [`docs/sprint-1-walkthrough.md`](sprint-1-walkthrough.md).

**Sprint 2 (Oct 28 to Nov 3, tag `v0.2-sprint2`): in progress.** A user can create an account and log in, fix or remove their own transactions, and start planning with a monthly category budget and a savings goal.
- US-3 sign up, log in, log out and US-4 edit or delete a transaction (Nathan): built, in review. How and why: [`docs/auth-and-sessions.md`](auth-and-sessions.md).
- US-5 monthly budgets (Roman): built, in review. API in `docs/API.md`, model in `docs/data-model.md`.
- US-6 savings goals (Albert): built, in review. API in `docs/API.md`, model in `docs/data-model.md`.
- US-7 recurring bills (Emre): built early, in review. API in `docs/API.md`, model in `docs/data-model.md`.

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
- [x] GitHub Actions CI: lint, test, build on every push and PR

**Getting started on your machine:**
- [ ] Create your own `server/.env` from `server/.env.example`. Get the real values from Nathan privately, never in the group chat or the repo.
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
| `User` | name, email (unique, lowercase), passwordHash | Built (US-3). No arrays of references to other collections; query them by `userId` instead |
| `Transaction` | userId, date, **amountCents** (int), **type** (`income`/`expense`), category, note, requestId | Built (US-1, US-4). Integer cents, always positive, with a `type` instead of mixed signs |
| `Budget` | userId, category, limitCents, period (`YYYY-MM`) | US-5. Don't store a running `amountSpent` (it drifts out of sync); compute spent from transactions |
| `Goal` | userId, name, targetCents, deadline | US-6. Use a real deadline date, not a duration + unit. Don't store a saved amount: compute it from transactions whose category matches the goal name, like Budget |
| `Bill` | userId, name, amountCents, dueDate, frequency, lastPaidDate | US-7. No stored status: paying moves `dueDate` forward. Date math lives in `services/recurrence.js` |
| `recurrence` (sub-schema) | frequency (`weekly`/`biweekly`/`monthly`), startDate, nextDate | One definition shared by every recurring model |

- [x] Transaction and User models in `server/src/models/`
- [x] Indexes: `{ userId, date, createdAt }` on Transaction, unique `email` on User, unique `{ userId, requestId }` on Transaction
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
- [x] `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- [x] `requireAuth` middleware that reads only `req.session.userId`. Never trust a `userId` from the body or query: that's an IDOR hole, where anyone could read anyone's data
- [x] Cookie: `httpOnly`, `sameSite: 'lax'`, `secure` in production
- [x] Tests: sign up, log in, `/me`, log out, wrong password, duplicate email, protected route without a cookie returns 401
- [ ] Login rate limiting: removed in Sprint 2 because it got in the way of testing. Planned for later as a limiter that's switched off only in tests
- [ ] Stretch: email verification and password reset; Google sign-in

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

1. **Budgets (US-5, Roman, Sprint 2)**
   - [x] CRUD API; `spent` computed with an aggregation over that month's expense transactions
   - [x] UI: progress bars, over-limit warning; enable the dashboard tile
2. **Savings goals (US-6, Albert, Sprint 2)**
   - [x] Create, list, and delete API; `saved` computed from transactions in the goal's category (expenses add, income takes out)
   - [x] UI: progress bars, days left; enable the dashboard tile
3. **Bills (US-7, Emre, Sprint 3)**
   - [x] CRUD + `POST /bills/:id/pay` (writes a transaction, moves the due date one cycle; double-click safe via `requestId`)
   - [x] Upcoming and overdue list
   - [x] `services/recurrence.js` with `nextDueDate` and month-end / leap-year tests (T29)
   - [x] UI: Bills page (add form, overdue + upcoming, Mark paid); dashboard tile enabled

**Done when:** each slice has API tests, at least one UI test, and is merged through a green PR.

---

## Phase 7: Recurring engine + scheduled jobs

**Learn:** date math, pure functions, cron, idempotency (running a job twice must not double-charge).

- [ ] `services/recurrence.js` with `nextOccurrence(date, frequency)`, a pure function with thorough unit tests (month-end, leap years, Jan 31 to Feb 28)
- [ ] One `jobs/recurring.js` that creates due bills and income
- [ ] Idempotency: track `nextDate` so a re-run does nothing, and test it
- [ ] Start cron only in `server.js`, never in `app.js`, so tests stay clean

**Done when:** one engine drives all recurring items (salary, expenses, bills) and the edge cases are tested.

---

## Phase 8: Reports + dashboard

**Learn:** MongoDB aggregation pipelines, charting, shaping data for the UI.

- [x] `GET /api/reports/summary?month=`: income, expenses, net, and totals by category (one `$group` aggregation; US-8 T34, Nathan, Sprint 3)
- [x] `GET /api/reports/trend?months=6`: monthly income vs. expense (US-8 T35, empty months filled with 0)
- [x] Dashboard: summary cards, a category chart, a 6-month bar chart (US-8 T37; plain CSS bars, no chart library)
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
- [x] More detective rules: "subscription creep" (small recurring charges), an unusual one-off expense, built as findings from the user's own history ([plan](case-files-studio-plan.md))
- [x] `GET /api/insights` + a Case Files panel on the dashboard
- [x] One unit test per rule (`server/tests/insights.rules.test.js`)

**Done when:** every rule is unit-tested and the dashboard shows relevant clues for a seeded demo account.

---

## Phase 10: Deploy + hardening

**Learn:** production builds, separate environments, hosting, security basics.

- [ ] Express serves `client/dist` in production (one origin, so session cookies just work)
- [ ] Deploy to Render or Railway
- [ ] Production env vars set in the host's dashboard, never in git
- [ ] `helmet`, CORS locked to our domain, `secure` cookies, login rate limiting
- [ ] Seed script for a demo account (for the class presentation)
- [ ] Test coverage report (`vitest --coverage`) for the final deliverable
- [ ] README: live URL, screenshots, how to run, architecture diagram

**Done when:** the live URL works with the demo account and CI is green on `main`.

---

## Stretch ideas (if we're ahead)

Debt payoff planner (snowball vs. avalanche), CSV import from a bank export, email or in-app notifications, Google sign-in, global search.
