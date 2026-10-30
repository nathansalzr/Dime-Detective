# Dime Detective API

- All routes live under `/api`. In dev, Vite proxies `/api` to Express on `:5000`.
- Call them through `api` in [`client/src/api/client.js`](../client/src/api/client.js). It throws `ApiError` with `.status` and `.message` on any non-2xx.
- Auth uses a session cookie (`dd.sid`, `httpOnly`). The browser sends it automatically; the client never reads or stores it.
- Every route except `/api/health` and `/api/auth/*` requires a logged-in user. The user always comes from the session, never from the request body or query.

## Errors

Always `{ "error": "message" }`. A 500 is always `Internal server error`.

| Status | Meaning |
|--------|---------|
| `400` | Invalid input; the message names the field |
| `401` | Not logged in (`{ "error": "Not logged in" }`), or wrong email/password on login |
| `404` | Not found, including another user's data |
| `409` | Conflict, e.g. the email already has an account |

## Auth

A `user` in any response is always `{ "id", "name", "email" }`. The password hash is never returned.

### POST /api/auth/signup

| Field | Rules |
|-------|-------|
| `name` | required, max 50 chars |
| `email` | valid email, max 254 chars, stored lowercase, unique |
| `password` | 8 to 72 characters |

Creates the account and logs the user in. Returns `201 { "user": {...} }` and sets the session cookie. An email that already has an account returns `409 { "error": "An account with this email already exists" }`.

### POST /api/auth/login

Body: `{ "email", "password" }`. Returns `200 { "user": {...} }` and sets a fresh session cookie. A wrong email or wrong password both return the same `401 { "error": "Invalid email or password" }`.

### POST /api/auth/logout

Ends the session and clears the cookie. Returns `204` with no body, even if you were already logged out.

### GET /api/auth/me

Returns `200 { "user": {...} }` for the logged-in user, or `401` if not logged in. The client calls this on page load to restore a session after a refresh.

```sh
curl -c jar.txt -X POST localhost:5000/api/auth/signup -H 'Content-Type: application/json' \
  -d '{"name":"Dana","email":"dana@example.com","password":"correct horse"}'
curl -b jar.txt localhost:5000/api/auth/me
```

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

## Frontend notes

Format cents as dollars:

```js
new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amountCents / 100)
```

`date` is a plain `YYYY-MM-DD` string. Show it as is, or pass `timeZone: 'UTC'` if you format it with `Date`.
