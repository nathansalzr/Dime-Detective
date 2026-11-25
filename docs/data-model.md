# Data model

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    USER ||--o{ BUDGET : owns
    USER ||--o{ GOAL : owns
    USER ||--o{ BILL : owns
    USER {
        ObjectId _id
        string name "required, max 50"
        string email "unique, lowercase, max 254"
        string passwordHash "bcrypt, never returned"
        string theme "optional, one of the 6 theme ids (US-10)"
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
    GOAL {
        ObjectId _id
        ObjectId userId "required, from the session"
        string name "required, max 50, unique per user"
        int targetCents "integer >= 1"
        date deadline "required"
        date createdAt
        date updatedAt
    }
    BILL {
        ObjectId _id
        ObjectId userId "required, from the session"
        string name "required, max 50"
        int amountCents "integer >= 1"
        date dueDate "next due date"
        int dueDay "1-31, day a monthly bill repeats on"
        string frequency "weekly | biweekly | monthly"
        date lastPaidDate "optional"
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
- `Goal`: unique `{ userId, name }` with a case-insensitive collation, so a user can't have two "Vacation" goals and a category matches only one goal.
- `Bill`: `{ userId, dueDate }` for the soonest-first list.

A budget stores only its limit. Spent is computed from the month's expense transactions when budgets are listed, so it can never drift out of sync with the ledger.

A goal stores only its target and deadline. Saved is computed from the transactions whose category matches the goal's name (an expense adds, an income takes out) when goals are listed, so it can never drift out of sync with the ledger.

A bill stores only its *next* due date. Paying it writes a normal expense transaction (category `Bills`, note = the bill name, carrying the client's `requestId`) and moves `dueDate` forward one cycle, so the ledger stays the single source of truth for what was actually spent. `overdue` is not stored; it's `dueDate < today` at list time.

A monthly bill also stores `dueDay`, the day of the month it's really due. A bill due the 31st is moved to Feb 28 in February; `dueDay` brings it back to Mar 31 instead of leaving it on the 28th. It's set from the due date when the bill is created, and reset whenever the due date or frequency is edited.

Sessions are stored by `connect-mongo` in a `sessions` collection, and MongoDB removes them when they expire.
