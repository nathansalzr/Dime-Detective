# Sprint 1 Walkthrough

> **History.** This describes the first version, from October 2026. The placeholder login and the demo user are gone, the category box is now a menu, and the header was redesigned. For today's app see the [README](../README.md) and the [docs index](README.md).

**Sprint goal:** a user can record a transaction in Dime Detective and immediately see it saved in their transaction list.
**Version:** `v0.1-sprint1` · **Dates:** Oct 7 – 13, 2026 · **Stories:** US-1 (add a transaction), US-2 (view my transactions)

## Team and roles
- **Nathan Salazar:** sprint facilitator, UI (app shell, dashboard, themes, transaction form and list), database setup, demo video
- **Roman:** backend (error handling, Transaction model, POST/GET API, API documentation)
- **Albert Vo:** integration (merging to `main`, tag)
- **Justin Pongos, Emre Yolcuoglu, Albert Vo:** quality checks and the sprint report

## How a request flows
- The browser only talks to the React app (Vite, port 5173). Anything under `/api` is forwarded to the Express API (port 5000), so the frontend never hard-codes the server's address.
- Express passes the request through **routes → controllers → services → models**:
  - routes decide which URL goes where
  - controllers read the request and send the response
  - services hold the rules (validation, dollars → cents)
  - models define what's stored in MongoDB
- **Why layers:** each file has one job, so a bug in validation is always in the service, and tests can check each piece separately.

## Backend (Roman)
- **One error shape everywhere:** every error comes back as `{ "error": "message" }` with the right HTTP status. A small `HttpError` class lets any layer say "this is a 400, and here's why." Server errors (500s) never expose internal details.
- **Money is stored as integer cents** (`$12.50` → `1250`) with an explicit `income`/`expense` type. Decimal math in JavaScript is inexact (`0.1 + 0.2` isn't exactly `0.3`), and whole numbers avoid that entirely. The amount is always positive; the type carries the sign.
- **Validation happens on the server**, even though the form also checks input: blank, zero, negative, non-numeric and over-precise amounts, invalid types, missing categories, and invalid dates are all rejected with a 400. The server is the real gatekeeper, because anyone can send a request without using our form.
- **Dates are returned as plain `YYYY-MM-DD`**, so the browser can't shift a transaction to the previous day because of time zones.
- **The server ignores any `userId` sent by the browser** and uses its own demo user. This sets up the security rule for Sprint 2: the user always comes from the login session, never from the request.
- **The API contract is written down** in `docs/API.md` (URLs, request and response JSON, error messages), so the frontend could be built at the same time as the backend.

## Frontend (Nathan)
- **App shell:** page routing with a shared header (Dashboard, Transactions, Theme, Log out) and a footer that pings `/api/health`, so you can see at a glance whether the app is connected to the API.
- **Dashboard (home after login):** one tile per planned feature from the Product Backlog. Only Transactions is clickable; the others are clearly labeled "Coming in Sprint N."
  - *Why:* it gives the app its final navigation structure now, without pretending unbuilt features work.
- **Placeholder login:** the screen looks real (email, password, Log in), but any input enters the app, and a note on the page says so.
  - *Why:* real authentication is its own story (US-3, Sprint 2). The UI was built so the real login call can be added later without redesigning the page.
- **Theme picker:** six color themes (the default plus five based on popular editor themes), saved in the browser.
  - *How:* every color in the app is a CSS variable, and a theme only swaps those variables, so no component has to know which theme is active.
  - Each theme was checked for readable contrast (at least 4.5:1, the accessibility standard for normal text).
- **Add Transaction form (T5):** amount, type, category, date (defaults to today in the user's time zone) and an optional note.
  - It checks input with the same rules as the server, so mistakes show immediately, and it still displays the server's message if the server rejects something.
  - The button is disabled while saving to prevent double submissions.
- **Transaction list (T7):** loads saved transactions from the API.
  - Shows date, category and note, and amounts as dollars. Income is green with a **+**, expense red with a **−**; the sign means the difference doesn't rely on color alone.
  - **Newest first**, matching the server's sort. A transaction entered with an older date lands in its correct place, not at the top.
  - New transactions appear **without reloading the page**: the page keeps the list in its own state and inserts the new item when the form reports success.
  - Has empty ("No transactions yet"), loading and error states.

## Testing and quality checks
- **Automated tests:** 31 server tests (with a temporary in-memory MongoDB, so tests never touch real data) and 28 client tests (form validation, list formatting and order, routing, themes). They run on every pull request in GitHub Actions.
- **Manual checks against every acceptance criterion**, in the browser against the real database:
  - invalid amounts are rejected
  - `$12.50` is stored as `1250`
  - newest-first order holds, including an older-dated transaction
  - data persists after a refresh
  - the layout works at phone, tablet and desktop widths
- **Bugs found and fixed during checks:** inputs overflowing on narrow screens, the header wrapping awkwardly on phones, and hard-to-read link colors on dark themes.

## How we worked
- **One branch and one pull request per task** (`feat/t2-http-error`, `feat/t5-add-transaction-form`, …). Every PR ran CI (lint, tests, build) and was reviewed by a teammate before merging. Nobody merged their own work.
- **Stacked PRs:** each task's branch was built on the previous one, so frontend work could use the newest backend code before it was merged.
- **Lesson learned:** deleting a merged branch closed the PR stacked on top of it, and merging the stack in mixed directions left one task (T7) off `main` until a follow-up PR. Next sprint: merge bottom-up into `main` and retarget the next PR *before* deleting any branch.

## Security decisions
- Secrets (database URI, session secret) live only in `server/.env`, which git ignores. The repo only has a placeholder `.env.example`.
- MongoDB Atlas only accepts connections from IP addresses on its Network Access list. The connection string is never in the repo.
- Server-side validation and ignoring client-sent user IDs prevent users from writing bad data or acting as another user.
- Dependencies are checked with `npm audit`, and known vulnerabilities are patched (patch management for third-party components).

## Known limitations (carried into Sprint 2)
- Login is a placeholder, and all data belongs to one demo user. **US-3** adds real accounts.
- Transactions can't be edited or deleted yet. **US-4**.
- Categories are free text, so "Food" and "food" count separately. A fixed category list needs a decision before Budgets (US-5).
- Themes are saved per browser, not per user.
- Dashboard tiles other than Transactions are placeholders.
