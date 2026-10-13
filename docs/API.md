# Dime Detective API

- All routes live under `/api`. In dev, Vite proxies `/api` to Express on `:5000`.
- Call them through `api` in [`client/src/api/client.js`](../client/src/api/client.js). It throws `ApiError` with `.status` and `.message` on any non-2xx.
- No auth yet: everything belongs to one demo user. Login comes later.

## Errors

Always `{ "error": "message" }`. A 500 is always `Internal server error`.

## POST /api/transactions

| Field | Rules |
|-------|-------|
| `amount` | dollars, string or number, > 0, max 2 decimals (stored as integer cents) |
| `type` | `income` or `expense` |
| `category` | required, max 50 chars |
| `date` | `YYYY-MM-DD` only |
| `note` | optional, max 200 chars |

Invalid input returns `400` with a message naming the field. Success returns `201`:

```json
{ "transaction": { "id": "abc123", "amountCents": 1250, "type": "expense", "category": "Food", "date": "2026-10-09", "note": "Lunch", "createdAt": "2026-10-09T18:30:00.000Z" } }
```

```sh
curl -X POST localhost:5000/api/transactions -H 'Content-Type: application/json' \
  -d '{"amount":"12.50","type":"expense","category":"Food","date":"2026-10-09","note":"Lunch"}'
```

## GET /api/transactions

Returns `200 { "transactions": [...] }`, newest first. Empty is `[]`.

```sh
curl localhost:5000/api/transactions
```

## Frontend notes

Format cents as dollars:

```js
new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amountCents / 100)
```

`date` is a plain `YYYY-MM-DD` string. Show it as is, or pass `timeZone: 'UTC'` if you format it with `Date`.
