# Data model

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    USER ||--o{ BUDGET : owns
    USER ||--o{ GOAL : owns
    USER ||--o{ BILL : owns
    USER ||--o{ INSIGHT_FEEDBACK : owns
    USER {
        ObjectId _id
        string nameEncrypted "AES-256-GCM"
        string emailEncrypted "AES-256-GCM"
        string emailLookup "unique, keyed hash of the email"
        date emailVerifiedAt "needed to log in"
        string passwordHash "bcrypt, never returned"
        string theme "optional, one of the 6 theme ids (US-10)"
        string onboarding "optional, next stage of the first-run guide; missing means done"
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
    INSIGHT_FEEDBACK {
        ObjectId _id
        ObjectId userId "required, from the session"
        string findingId "kind.subject.instance, unique per user"
        string verdict "useful | dismiss"
        date createdAt
        date updatedAt "expires 180 days after this"
    }
```

Amounts are positive integer cents (`1250` = $12.50); `type` says income or expense.
The API returns `date` as `YYYY-MM-DD`.

**Indexes**
- `User`: unique `emailLookup`, so two accounts can never share an email.
- `Transaction`: `{ userId, date, createdAt }` for the newest-first list.
- `Transaction`: unique `{ userId, requestId }`, only where `requestId` exists, so a retried add can't create a duplicate.
- `Budget`: unique `{ userId, category, period }` with a case-insensitive collation, so a user can't have two "Food" budgets for one month.
- `Goal`: unique `{ userId, name }` with a case-insensitive collation, so a user can't have two "Vacation" goals and a category matches only one goal.
- `Goal`: `{ userId }` for loading one user's goals.
- `Bill`: `{ userId, dueDate }` for the soonest-first list.
- `InsightFeedback`: unique `{ userId, findingId }`, so a user has one answer per finding.
- `InsightFeedback`: `{ updatedAt }` with `expireAfterSeconds` of 180 days, so MongoDB deletes old answers by itself.

A budget stores only its limit. Spent is computed from the month's expense transactions when budgets are listed, so it can never drift out of sync with the ledger.

A goal stores only its target and deadline. Saved is computed from the transactions whose category matches the goal's name (an expense adds, an income takes out) when goals are listed, so it can never drift out of sync with the ledger.

A bill stores only its *next* due date. Paying it writes a normal expense transaction (category `Bills`, note = the bill name, carrying the client's `requestId`) and moves `dueDate` forward one cycle, so the ledger stays the single source of truth for what was actually spent. `overdue` is not stored; it's `dueDate < today` at list time.

A monthly bill also stores `dueDay`, the day of the month it's really due. A bill due the 31st is moved to Feb 28 in February; `dueDay` brings it back to Mar 31 instead of leaving it on the 28th. It's set from the due date when the bill is created, and reset whenever the due date or frequency is edited.

`InsightFeedback` holds what a user answered on a Case Files finding (Useful or Dismiss). Findings themselves are never stored: they are computed on each request. The `subject` in a `findingId` is the first 16 hex characters of a SHA-256 hash that includes the user's id, so no category, note or amount is stored as plain text and the same category gives two users different ids. This is not encryption: someone with the database could guess short words and check them. A user keeps about 500 answers at most; saving another deletes the oldest. Deleting an account deletes them too.

**Deleting an account** removes every record with the user's `userId` from every model that has that field, so a new model is covered as long as it uses the same name. It also removes the sessions and email links, and the user last.

Sessions are stored by `connect-mongo` in a `sessions` collection, and MongoDB removes them when they expire. Each holds `userId` and `startedAt` as fields, so a password change can delete all of a user's sessions.

`LoginAttempt` counts wrong passwords in a row for one account: `fails`, `waitUntil` and `expiresAt`. Its `_id` is a hash of the email (or user id, for the current password in Settings) made with `LOOKUP_KEY`, so the email can't be found from it without the key. MongoDB deletes a record a day after the last try.

`AuthToken` holds one link sent by email: `kind` (`signup`, `verify` or `reset`), the encrypted email and `expiresAt`. Its `_id` is a hash of the secret in the link, so a copy of the database holds no working links. `EmailCount` limits how many links one address gets, and in one shared record how many sign-up emails go out in a day.
