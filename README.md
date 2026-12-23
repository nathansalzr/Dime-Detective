# 🔍 Dime Detective

A personal finance planning app: track transactions, budgets, savings goals, and bills, and get "detective" insights about where your money goes.

CECS 443 (Software Project Management & Testing), CSULB, Fall 2026.

**Build plan:** [`docs/ROADMAP.md`](docs/ROADMAP.md)

**Case Files Studio (findings, forecast, 3D charts):** [plan](docs/case-files-studio-plan.md), [walkthrough](docs/case-files-studio-walkthrough.md)

**Look, 3D menu and Motion setting:** [walkthrough](docs/depth-and-motion-walkthrough.md)

**API reference:** [`docs/API.md`](docs/API.md)

**Sprint 1 walkthrough:** [`docs/sprint-1-walkthrough.md`](docs/sprint-1-walkthrough.md)

**Accounts, sessions, and editing transactions (Sprint 2):** [`docs/auth-and-sessions.md`](docs/auth-and-sessions.md)

## Stack

| Layer | Tech |
|---|---|
| API | Node 24, Express 5, Mongoose → MongoDB Atlas |
| Web | React 19, Vite |
| Tests | Vitest, Supertest, Testing Library |
| CI | GitHub Actions (lint → test → build) |

## Project structure

```
Dime-Detective/
├── server/                  Express API
│   ├── src/
│   │   ├── app.js           builds the Express app (no DB, no listen: easy to test)
│   │   ├── server.js        entry point: load env → connect DB → listen
│   │   ├── config/          env.js (all env vars), db.js (Mongo connection)
│   │   ├── routes/          URL → controller wiring; index.js mounts everything under /api
│   │   ├── controllers/     read the request, call a service, send the response
│   │   ├── services/        business logic (budget math, recurrence, insights)
│   │   ├── models/          Mongoose schemas
│   │   ├── middleware/      errors, auth, validation
│   │   └── jobs/            scheduled (cron) jobs
│   └── tests/
├── client/                  React app
│   └── src/
│       ├── api/             fetch wrapper; all calls go through here
│       ├── pages/           one component per route
│       ├── components/      reusable UI
│       ├── context/         app-wide state (auth)
│       ├── hooks/           custom hooks
│       └── test/            test setup
├── docs/                    roadmap, data model, class deliverables
└── .github/workflows/ci.yml
```

## Getting started

```bash
npm install
```

Create `server/.env` (gitignored) with:

```
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/dime-detective
SESSION_SECRET=<long random string>
CLIENT_ORIGIN=http://localhost:5173
```

Generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Commit a copy with placeholder values as `server/.env.example` so teammates know what's needed.

## Scripts (run from the repo root)

| Command | What it does |
|---|---|
| `npm run dev` | API on :5000 + web on :5173 (Vite proxies `/api` to the API) |
| `npm test` | all server + client tests |
| `npm run lint` | oxlint on both workspaces |
| `npm run build` | production build of the client |

## Demo with made-up data

No `.env` and no real database needed: the data lives in memory and is gone when you stop it. Use two terminals, both starting at the repo root:

```bash
node server/scripts/demo.js
```

```bash
cd client && npx vite --config vite.demo.config.js
```

Open `http://127.0.0.1:5273`. The first terminal prints the demo logins.
