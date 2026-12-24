# Dime Detective

**A personal finance app that investigates your spending.** Record income and expenses, set monthly budgets, save toward goals and keep track of recurring bills. The **Case Files** panel then reads your own numbers and points out what deserves a closer look: a budget you went over, a bill that is past due, a charge far above your usual one, or where the month is likely to end.

![The dashboard: month totals above the Case Files panel](docs/images/dashboard.png)

Built with React 19 and Vite, Express 5, and MongoDB. More than 700 automated tests run in CI on every pull request.

[Features](#features) · [Architecture](#architecture) · [Database](#database) · [Security](#security) · [Tests](#tests) · [Run it](#run-it) · [Known limits](#known-limits) · [Documentation](docs/README.md)

*Every screenshot shows made-up demo data.*

## Features

| Feature | What you can do |
|---|---|
| **Transactions** | Add, edit and delete income and expenses. The category menu learns the categories you use. |
| **Budgets** | Set a monthly limit per category and see what is spent and what is left. |
| **Savings goals** | Set a target and a deadline, add money or take it out, and follow the progress. |
| **Recurring bills** | Track weekly, biweekly and monthly bills, split into overdue and upcoming. Marking one paid records the expense and moves the due date. |
| **Dashboard** | See income, spending, savings and net for the month, spending by category, and the last six months. |
| **Case Files** | Get clues about your month, each with its reason and the evidence behind it. |
| **Setup and tour** | Start with five short steps that add your first records, then a tour of every page. Skip it or replay it any time. |
| **Settings** | Change your name, password and color theme. The theme follows your account to other browsers. |

### Case Files

![Case Files opened, showing the evidence for a bill that is due soon](docs/images/case-files.png)

Case Files has two layers. No AI service is involved, and no financial data leaves the app.

**Four fixed rules** check the month:

| Rule | Shows up when | Severity |
|---|---|---|
| Over budget | A category is over its monthly limit | High |
| Bills past due | A bill's due date has passed | High |
| Spending more than you earn | The month's spending is more than its income | Medium |
| Biggest spending jump | A category rose by at least $50 and at least 50% since last month, or by at least $50 from nothing | Medium |

**Findings** compare the month with your own history: a bill due soon, a possible repeat, an unusually large charge, a category above its normal month, a recurring charge that went up, and a recurring charge that isn't on your Bills page. They use medians, so one odd month doesn't distort what counts as normal. Each finding lists its evidence and a confidence level, and marking it **Useful** or **Dismiss** affects what appears later. For some kinds it also changes how large a difference is needed.

A **forecast** gives a range for where the month may end. It says nothing without at least three full months of history, on the last day of a month, or when the data is unclear.

### Charts

![Spending by category and the last six months as 3D bar charts](docs/images/charts.png)

The bars are 3D, but their front faces keep the exact proportions of the amounts. The 3D library loads only after the page is usable. If a device can't run it, the same charts appear flat, with the same labels and amounts.

### On every screen

| Budgets | Savings goals |
|---|---|
| ![Budgets page with one category over its limit](docs/images/budgets.png) | ![Savings goals page with a goal at 45 percent](docs/images/goals.png) |

| Menu | Phone |
|---|---|
| ![The menu open, with the page swung back in 3D behind it](docs/images/menu.png) | <img src="docs/images/phone.png" alt="The dashboard on a phone" width="280"> |

There are six color themes. Movement follows the device's "reduce motion" setting, and a switch in the menu overrides it.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>React 19"] -->|"/api + session cookie"| S["Session<br/>who is this?"]
    subgraph API["Express 5 API"]
        S --> R["Routes<br/>requireAuth"]
        R --> C["Controllers<br/>read request, send response"]
        C --> V["Services<br/>validation, money and date math,<br/>reports, Case Files"]
        V --> M["Mongoose models"]
    end
    M --> D[("MongoDB")]
    S <--> D
```

- **Each layer has one job.** Controllers stay thin and the rules live in services.
- **`app.js` builds the API without connecting to a database or opening a port.** `server.js` does both. Tests can therefore start the real app against a throwaway database.
- **Case Files rules and detectors take plain data and return plain data,** so each one is tested without a database.

```
client/src/
  api/          the one fetch wrapper every call goes through
  pages/        one component per page
  components/   shared UI, charts, Case Files
  charts3d/     the 3D bars, loaded on demand
  context/      who is logged in
  hooks/ lib/   data loading, formatting, themes, motion
  styles/       themes and layout
server/src/
  routes/ controllers/ services/ models/
  middleware/   login check, attempt limits, security headers, errors
  config/       environment, database, session
server/scripts/ demo.js, the app on made-up data
docs/           API reference, data model, design notes
```

## Database

Six Mongoose models hold the app's data, all in one MongoDB database. Every record except the user carries a `userId`, and every query filters on it. Three small ones support logging in: `LoginAttempt` counts wrong passwords, `AuthToken` holds hashed email links and `EmailCount` limits how many are sent.

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    USER ||--o{ BUDGET : owns
    USER ||--o{ GOAL : owns
    USER ||--o{ BILL : owns
    USER ||--o{ INSIGHT_FEEDBACK : owns
    TRANSACTION {
        int amountCents
        string type "income or expense"
        string category
        date date
        string requestId "blocks duplicates"
    }
    BUDGET {
        string category
        int limitCents
        string period "YYYY-MM"
    }
    GOAL {
        string name
        int targetCents
        date deadline
    }
    BILL {
        string name
        int amountCents
        date dueDate
        int dueDay
        string frequency
    }
    INSIGHT_FEEDBACK {
        string findingId "holds a hash, not your words"
        string verdict "useful or dismiss"
    }
```

- **Money is stored as whole cents.** `"12.50"` is read as text and stored as `1250`, so rounding errors such as `0.1 + 0.2` can't reach a total.
- **Totals are calculated, not stored.** What you spent, saved and have left comes from the transactions each time, so it can't drift out of step after an edit. Budgets and reports use MongoDB aggregation (`$match`, then `$group`). The dashboard summary and the six-month trend share one pipeline and one set of rules, so they always agree.
- **Indexes also enforce rules:**

| Collection | Index | Why |
|---|---|---|
| Users | unique `emailLookup` | One account per email, even if two sign-ups arrive together |
| Transactions | `userId, date, createdAt` | Newest-first lists and date ranges |
| Transactions | unique `userId, requestId`, where one exists | A retry or double-click can't save twice |
| Budgets | unique `userId, category, period`, ignoring capitals | One budget per category and month |
| Goals | unique `userId, name`, ignoring capitals | One goal per name |
| Goals | `userId` | Loading one user's goals |
| Bills | `userId, dueDate` | Soonest first |
| Feedback | unique `userId, findingId`, and expiry on `updatedAt` | One answer per finding, deleted after 180 days |
| Login attempts | expiry on `expiresAt` | Forgotten a day after the last try |
| Email links and counts | expiry on `expiresAt` and `dayEnds` | Deleted once they no longer count |

- **Bills keep their real day.** A bill due on the 31st moves to February 28 or 29, then back to March 31.

More in the [data model](docs/data-model.md).

## Security

- Passwords are hashed with bcrypt (12 rounds) and never returned. New ones need 15 characters and are checked against known data leaks through [Have I Been Pwned](https://haveibeenpwned.com/Passwords), which only receives five characters of a hash.
- Repeated wrong passwords make an account wait, from 30 seconds up to 15 minutes. One address gets 20 logins and sign-ups in 15 minutes, and links by email are limited too.
- In production, asking for a link by email needs a passed [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) check, so bots can't easily use up the emails. Sign-ups can use 60 of the 100 a day; the rest is kept for password resets and other messages.
- Signing up starts with an email. The link in it works once, for 24 hours, and the name and password come after it. The page never says whether an address has an account.
- A forgotten password is replaced through a link by email that works once, for 30 minutes. It logs out every browser.
- Names and emails are encrypted in the database (AES-256-GCM). Amounts, dates and categories are not, because totals and Case Files are computed from them.
- Login gives the same message, and does the same hashing work, for a wrong email and a wrong password.
- Sessions live in MongoDB. The browser holds only a signed random id in an `HttpOnly`, `SameSite=Lax` cookie, which is also `Secure` in production. The id is replaced at login, sign-up and password change. A password change logs out every other browser, and a session ends after 30 days at most.
- Deleting an account asks for the password and removes everything in it. A privacy page says what is stored and who handles it.
- The user always comes from the session, never from the request. Someone else's record looks the same as one that doesn't exist (`404`).
- In production, a change sent from another site's page is refused, and login cookies travel only over HTTPS.
- Security headers limit the page to this site's own scripts, styles and data, plus the bot check (a content security policy), and keep it out of other sites' frames. API answers are never cached.
- Input is checked for type and format before it reaches a query, so an object such as `{ "$gt": "" }` can't be used to change one.
- Unexpected errors return a generic message without internal details.

The reasons are in [Accounts and sessions](docs/auth-and-sessions.md).

## Tests

| Part | Tools | What is covered |
|---|---|---|
| Server | Vitest, Supertest, in-memory MongoDB | Routes, validation, two users never seeing each other's data, duplicate requests, month ends and leap years, every Case Files rule and detector |
| Client | Vitest, Testing Library | Pages, forms, navigation, failure and retry, chart geometry and fallback, color contrast in all six themes |

GitHub Actions runs lint, all tests and the production build on every pull request and every push to `main`. It also fails if the 3D library ends up in the first page load, or if the demo data no longer produces every kind of finding.

## Run it

You need Node 24 or newer.

```bash
git clone https://github.com/nathansalzr/Dime-Detective.git
cd Dime-Detective
npm install
```

### Try the demo

No account and no database setup. It runs on made-up data in memory, which is gone when you stop it. The in-memory database needs a MongoDB program, which is downloaded once, during `npm install` or at the first start. The tests use it too. Use two terminals, both in the project folder:

```bash
node server/scripts/demo.js
```

```bash
cd client && npx vite --config vite.demo.config.js
```

Open `http://127.0.0.1:5273` and log in with an account the first terminal prints.

### Run it with your own database

Copy `server/.env.example` to `server/.env` and fill it in:

| Variable | Value |
|---|---|
| `MONGODB_URI` | Your MongoDB connection string. A free Atlas cluster works. |
| `SESSION_SECRET` | A long random string, for example from `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `FIELD_KEY`, `LOOKUP_KEY` | Two more strings made the same way, both different. They encrypt names and emails. For a new database, make your own. If you share a database, everyone needs the same two |
| `PORT` | `5000`, the port the client expects in development |
| `NODE_ENV` | `development` |

Emails need nothing in development: sign-up links are printed in the terminal where the server runs. To send real ones, set `RESEND_API_KEY` and `EMAIL_FROM` for [Resend](https://resend.com). `CONTACT_EMAIL` is shown on the privacy page. `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` turn on the bot check. Production needs all five.

`CLIENT_ORIGIN` can stay as it is in development. In production it is the site's address, such as `https://example.com`.

Keep a copy of both keys in a password manager. **Without `FIELD_KEY`, names and emails can't be recovered.**

If the database has accounts from before names and emails were encrypted, the server says so and stops. Run `npm run encrypt-users -w server`, which changes nothing and lists what to do first. If others share the database, agree on it with them before going on: older copies of the app stop working with it.

Then start both parts and open `http://localhost:5173`:

```bash
npm run dev
```

On a Mac, AirPlay Receiver may already use port 5000. Turn it off, or change `PORT` and the proxy address in `client/vite.config.js` to the same other port.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the API and the web app together |
| `npm test` | Runs all server and client tests |
| `npm run lint` | Checks the code with oxlint |
| `npm run build` | Builds the client into `client/dist` |

## Known limits

- **Not online yet.** `railway.json` describes the build and start for Railway. In production mode the API serves the built client and works behind a host's HTTPS proxy, but it has only been tried on one computer.
- **Transactions** load as one list, without filters or pages, up to the limit of 10,000 per user.
- **Goals and bills** can't be edited in the app, only added and deleted.
- **Budgets** miss an expense whose category has an accented capital letter, such as "CAFÉ". The dashboard counts it correctly.
- **Bills** use the UTC date, so on an evening in the Americas a bill can already show as overdue, and a payment can get the next day's date.
- **Case Files thresholds** were chosen by hand, not tuned on real use, and the forecast range is not a promise.
- **Not tested** on real phones, in Safari or Firefox, or with a screen reader.

What comes next is in the [roadmap](docs/ROADMAP.md).

## Team

Started as a team project for CECS 443, Software Project Management and Testing, at California State University, Long Beach, Fall 2026. It was built in three sprints and developed further afterwards.

- **Nathan Salazar:** project setup and CI, app layout and themes, accounts and sessions, transaction editing, dashboard and reports, Case Files, settings, category menu, 3D charts and the current look
- **Roman:** transaction model and API, budgets
- **Albert Vo:** savings goals
- **Emre Yolcuoglu:** recurring bills
- **Justin Pongos:** quality checks in Sprint 1
