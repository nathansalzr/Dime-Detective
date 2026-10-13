# Data model

```mermaid
erDiagram
    USER ||--o{ TRANSACTION : owns
    TRANSACTION {
        ObjectId _id
        ObjectId userId "required"
        int amountCents "integer >= 1"
        string type "income | expense"
        string category "required, max 50"
        date date "required"
        string note "max 200"
        date createdAt
        date updatedAt
    }
```

Amounts are positive integer cents (`1250` = $12.50); `type` says income or expense.
The API returns `date` as `YYYY-MM-DD`.
