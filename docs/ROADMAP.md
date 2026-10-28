# Dime Detective Roadmap

Build Dime Detective one layer at a time and relearn the full stack along the way.

- **Window:** Sep 23 → Dec 11, 2026 (CECS 443 final)
- **Stack:** Node 24 · Express 5 · MongoDB Atlas + Mongoose · React 19 + Vite · Vitest + Supertest · GitHub Actions
- **Rule for every phase:** work on a branch, open a PR, and merge only when CI is green. That habit *is* the CECS 443 content (project management + testing).

| # | Phase | Target week | Status |
|---|---|---|---|
| 0 | Project foundation | Sep 23 | ✅ done |
| 1 | Backend fundamentals + database | Sep 28 | 🟡 mostly done in Sprint 1: Atlas, HttpError, error tests (request logger not built) |
| 2 | Data model design | Oct 5 | 🟡 partial: Transaction model + ER diagram (Sprint 1) |
| 3 | Authentication | Oct 12 – Oct 19 | ⬜ Sprint 2 (US-3) |
| 4 | Transactions API (the ledger) | Oct 19 | 🟡 partial: POST + GET (Sprint 1); edit/delete in Sprint 2 (US-4) |
| 5 | Frontend foundation | Oct 26 | 🟡 partial: routing, layout, dashboard, transactions page (Sprint 1); real login in Sprint 2 |
| 6 | Feature slices: budgets, goals, bills | Nov 2 – Nov 16 | ⬜ |
| 7 | Recurring engine + scheduled jobs | Nov 16 | ⬜ |
| 8 | Reports + dashboard | Nov 23 | ⬜ |
| 9 | Detective insights | Nov 30 | ⬜ |
| 10 | Deploy + hardening | Dec 7 | ⬜ |

> Target weeks are a starting guess. Line them up with the CECS 443 syllabus milestones once you have them.

### Progress by sprint

**Sprint 1 (Oct 7 – 13, tag `v0.1-sprint1`): done.** A user can add a transaction and immediately see it in their list (US-1, US-2). Built across phases 1, 2, 4, and 5:
- Backend: `HttpError` + JSON error handling, `Transaction` model (integer cents, `income`/`expense`), `POST` and `GET /api/transactions`, in-memory MongoDB for tests, `docs/API.md`, `docs/data-model.md`.
- Frontend: routing and app shell, dashboard with a tile per feature, placeholder login (UI only), theme picker, add-transaction form, transaction list.
- Walkthrough of how and why: [`docs/sprint-1-walkthrough.md`](sprint-1-walkthrough.md).

**Sprint 2: next.** Picks up where Sprint 1 stopped: real sign-up/login (US-3, Phase 3) to replace the demo user, then edit/delete transactions (US-4, rest of Phase 4).

---

## Phase 0: Project foundation ✅

**Learn:** monorepo layout, npm workspaces, why `app.js` is separate from `server.js`, env config.

Already set up:
- [x] `server/` (Express API) and `client/` (React + Vite) as npm workspaces
- [x] `npm run dev` starts both; Vite proxies `/api/*` → `localhost:5000`
- [x] `GET /api/health` + central 404/error middleware
- [x] `loadEnv()` fails loudly when env vars are missing
- [x] Vitest + Supertest (server) and Vitest + Testing Library (client), passing tests on both
- [x] oxlint, `.editorconfig`, `.gitattributes`, `.nvmrc`, Node `.gitignore` that blocks `.env`
- [x] GitHub Actions CI: lint → test → build on every push/PR

Your to-dos:
- [x] Create your real `server/.env` from `server/.env.example`
- [ ] Read every file in `server/src` and `client/src` and explain each one out loud or in comments
- [x] Commit, push, and watch CI run on GitHub

**Why it's built this way:** small files with one job each, secrets kept out of git, no hard-coded URLs, and tests from day one.

---

## Phase 1: Backend fundamentals + database

**Learn:** the HTTP request lifecycle, Express middleware order, routers, async errors, MongoDB Atlas.

- [x] Create a free MongoDB Atlas cluster, whitelist your IP, put the URI in `server/.env`
- [x] `npm run dev:server` connects (you see `MongoDB connected`)
- [ ] Add a `requestLogger` middleware (method, path, status, ms) and understand *where* it goes in `app.js` (not built yet)
- [x] ~~Add a throwaway `/api/echo` route that throws~~ (covered instead by a test app that throws in `server/tests/errors.test.js`)
- [x] Write an `HttpError` class (`new HttpError(400, 'msg')`) that `errorHandler` understands
- [x] Tests: 404 shape, error shape (`server/tests/app.test.js`, `server/tests/errors.test.js`)

**Think about:** why must error-handling middleware be registered *after* every route? What happens to errors from routes registered below it?
**Done when:** the server boots against Atlas and every error comes back as `{ error }` JSON with the right status.

---

## Phase 2: Data model design

**Learn:** document modeling, references vs. embedding, schema validation, indexes, storing money correctly.

Design before coding: draw the models in `docs/data-model.md` (a Mermaid ER diagram also counts as a CECS 443 artifact).

Proposed models:

| Model | Key fields | Design notes |
|---|---|---|
| `User` | name, email (unique, lowercase), passwordHash, googleId?, verified, settings | No arrays of references to other collections; query them by `userId` instead |
| `Transaction` | userId, date, **amountCents** (int), **type** (`income`/`expense`), category, description, account?, source (`manual`/`bill`/`goal`/`debt`/`recurring`), sourceId? | Integer cents, always positive, with a `type` instead of mixed signs. `category` is required |
| `Budget` | userId, category, limitCents, period (`YYYY-MM`) | Don't store a running `amountSpent` (it drifts out of sync). Compute spent from transactions |
| `Goal` | userId, name, targetCents, savedCents, deadline, color | Use a real deadline date, not a duration + unit |
| `Bill` | userId, name, amountCents, dueDate, status, recurrence? | Uses the shared `recurrence` sub-schema |
| `recurrence` (sub-schema) | frequency (`weekly`/`biweekly`/`monthly`), startDate, nextDate | One definition shared by every recurring model |
| `Debt` *(stretch)* | userId, name, originalCents, remainingCents, apr | |

- [ ] Write the Mongoose models in `server/src/models/`
- [ ] Add indexes: `{ userId: 1, date: -1 }` on Transaction, unique `{ userId, category, period }` on Budget
- [ ] Add `mongodb-memory-server` and a `tests/setup-db.js` helper so tests use a throwaway in-memory database
- [ ] Model tests: required fields, enums, cents must be an integer

**Done when:** models + tests pass against the in-memory DB, and the diagram is committed.

---

## Phase 3: Authentication

**Learn:** password hashing, sessions vs. JWT, cookies, auth middleware, rate limiting, input validation.

- [ ] `npm i bcrypt express-session connect-mongo express-rate-limit zod -w server`
- [ ] Sessions stored in Mongo (`connect-mongo`) using `SESSION_SECRET` from env, never hard-coded
- [ ] `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- [ ] `validate(schema)` middleware using zod, reused by every route after this
- [ ] `requireAuth` middleware that reads **only** `req.session.userId`. Never trust a `userId` from the query/body (that's an IDOR hole: anyone could read anyone's data)
- [ ] Login rate limiter (e.g. 5 attempts per hour)
- [ ] Cookie: `httpOnly`, `sameSite: 'lax'`, `secure` in production
- [ ] Tests: signup → login → `/me` → logout, wrong password, duplicate email, protected route without a cookie returns 401
- [ ] *Stretch:* email verification + password reset (e.g. SendGrid); Google sign-in

**Done when:** every future route can be locked with one `requireAuth`, and the auth tests pass.

---

## Phase 4: Transactions API (the ledger)

**Learn:** REST design, CRUD, pagination, filtering, ownership checks, test-driven development.

Every feature (budgets, goals, bills, recurring items) eventually writes a Transaction. Build the ledger first so every feature can plug into it.

- [ ] `GET /api/transactions?from=&to=&type=&category=&page=` (paginated, newest first)
- [ ] `POST / PATCH / DELETE /api/transactions/:id`, always filtered by `userId: req.session.userId`
- [ ] Route → controller → service layering (routes stay thin)
- [ ] Write the tests *first* for at least two endpoints (TDD practice for 443)
- [ ] Test that user A cannot read or delete user B's transaction

**Done when:** full CRUD with ownership enforced and tests covering the happy path + edge cases.

---

## Phase 5: Frontend foundation

**Learn:** React components, state, effects, React Router, context, controlled forms, protected routes.

- [ ] `npm i react-router -w client`
- [ ] Layout: sidebar/nav + page outlet
- [ ] `AuthContext` + `useAuth()` hook backed by `/api/auth/me`
- [ ] Login + Signup pages with validation and error messages
- [ ] `<ProtectedRoute>` that redirects to `/login`
- [ ] Transactions page: list, add form, edit, delete (this uses the Phase 4 API end-to-end)
- [ ] Component tests: login form errors, protected-route redirect

**Done when:** you can sign up, log in, add a transaction in the browser, refresh, and stay logged in.

---

## Phase 6: Feature slices

**Learn:** building one feature *vertically* (model → API → tests → UI) before starting the next.

Each slice = its own branch + PR.

1. **Budgets (spending limits)** (Nov 2)
   - [ ] CRUD API; `spent` computed with an aggregation over that month's expense transactions
   - [ ] UI: progress bars, over-limit warning
2. **Savings goals** (Nov 9)
   - [ ] CRUD + `POST /goals/:id/contribute` (writes a Transaction with `source: 'goal'`)
   - [ ] UI: progress %, days left, color
3. **Bills** (Nov 16)
   - [ ] CRUD + `POST /bills/:id/pay` (sets status, writes a Transaction)
   - [ ] Upcoming/overdue endpoint

**Done when:** each slice has API tests, at least one UI test, and is merged through a green PR.

---

## Phase 7: Recurring engine + scheduled jobs

**Learn:** date math, pure functions, cron, idempotency (running a job twice must not double-charge).

- [ ] `services/recurrence.js` → `nextOccurrence(date, frequency)`, a pure function with thorough unit tests (month-end, leap years, Jan 31 → Feb 28)
- [ ] One `jobs/recurring.js` that generates due bills and income; `npm i node-cron -w server`
- [ ] Idempotency: track `nextDate` so a re-run is a no-op, and test it
- [ ] Only start cron in `server.js`, never in `app.js` (keeps tests clean)

**Done when:** one engine drives all recurring items (salary, expenses, bills) and has tests for the edge cases.

---

## Phase 8: Reports + dashboard

**Learn:** MongoDB aggregation pipelines, charting, data shaping for the UI.

- [ ] `GET /api/reports/summary?month=` → income, expenses, net, by-category totals (one `$group` aggregation)
- [ ] `GET /api/reports/trend?months=6` → monthly income vs. expense
- [ ] Dashboard: summary cards, category donut, 6-month bar chart (`npm i recharts -w client`, or Chart.js)
- [ ] Tests with seeded transactions and exact expected totals

**Done when:** the dashboard numbers match a hand-calculated test fixture.

---

## Phase 9: Detective insights 🔍

**Learn:** a rules engine, turning data into advice, the product's hook.

Build **"Case Files"**: clues about your money.
- [ ] `services/insights/` with each rule as `{ id, title, severity, check(data) → clue | null }`
- [ ] Starter rules: overspending vs. income, exceeded budgets, overdue bills, goal nearly done, stalled goal
- [ ] Detective rules: biggest spending jump vs. last month, "subscription creep" (small recurring charges), unusual one-off expense
- [ ] `GET /api/insights` + a Case Files panel on the dashboard
- [ ] One unit test per rule

**Done when:** rules are unit-tested and the dashboard shows relevant clues for a seeded demo user.

---

## Phase 10: Deploy + hardening

**Learn:** production builds, environment separation, hosting, security basics.

- [ ] Express serves `client/dist` in production (one origin, so session cookies just work)
- [ ] Deploy to Render or Railway (simplest), or EC2 + PM2 (more to learn)
- [ ] Production env vars set in the host dashboard, never in git
- [ ] `helmet`, CORS locked to your domain, `secure` cookies, rate limits on auth
- [ ] Seed script for a demo account (for the class presentation)
- [ ] Test coverage report (`vitest --coverage`) → screenshot for the final deliverable
- [ ] README: live URL, screenshots, how to run, architecture diagram

**Done when:** the live URL works with the demo account and CI is green on `main`.

---

## Stretch ideas (after Dec 11 or if ahead)

Debt payoff planner (snowball vs. avalanche) · CSV import from a bank export · email/in-app notifications · Google sign-in · dark mode · global search as a command palette
