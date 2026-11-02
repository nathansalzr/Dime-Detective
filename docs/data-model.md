# Data model

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    USER ||--o{ BUDGET : owns
    USER {
        ObjectId _id
        string name "required, max 50"
        string email "unique, lowercase, max 254"
        string passwordHash "bcrypt, never returned"
        date createdAt
        date updatedAt
    }
    TRANSACTION {
        ObjectId _id
        ObjectId userId "required, from the session"
        int amountCents "integer >= 1"
        string type "income | expense"
        string category "required, max 50"
        date date "required"
        string note "max 200"
        string requestId "optional, unique per user"
        date createdAt
        date updatedAt
    }
    BUDGET {
        ObjectId _id
        ObjectId userId "required, from the session"
        string category "required, max 50"
        int limitCents "integer >= 1"
        string period "YYYY-MM"
        date createdAt
        date updatedAt
    }
```

Amounts are positive integer cents (`1250` = $12.50); `type` says income or expense.
The API returns `date` as `YYYY-MM-DD`.

**Indexes**
- `User`: unique `email`, so two accounts can never share an email.
- `Transaction`: `{ userId, date, createdAt }` for the newest-first list.
- `Transaction`: unique `{ userId, requestId }`, only where `requestId` exists, so a retried add can't create a duplicate.
- `Budget`: unique `{ userId, category, period }` with a case-insensitive collation, so a user can't have two "Food" budgets for one month.

A budget stores only its limit. Spent is computed from the month's expense transactions when budgets are listed, so it can never drift out of sync with the ledger.

Sessions are stored by `connect-mongo` in a `sessions` collection, and MongoDB removes them when they expire.
