# Demo video script (T26)

Sprint 2 demo, around 3 min. Shows sign up, transactions, budgets, edit/delete, log out.

## Setup

- `npm run dev` from the root, open http://localhost:5173
- use an empty db for MONGODB_URI so the empty states actually show up
- make sure you're logged out before recording
- keep the month picker on the current month and date all the transactions this month, otherwise the bar won't move

## Script

**0:00 - intro**
"This is Dime Detective, our Sprint 2 build. Accounts, transactions and monthly budgets."

**0:10 - sign up**
Sign up with name Dana Demo, email dana@example.com, whatever password. Should land on the dashboard.
Mention that sessions are cookies on the server side and dashboard is a protected route.

**0:35 - dashboard**
Point out Transactions and Budgets tiles are clickable now, the other 3 still say coming in sprint 3/4.

**0:45 - make a budget**
Click Budgets. Month is already on current month, list says no budgets yet.
Category: Food, limit: 100.00, add. Bar is empty, says $100.00 left.
Mention spent isn't stored anywhere, it gets calculated from that month's expenses.

**1:10 - add a transaction**
Go to Transactions. Add 60.00, expense, category "food" (lowercase on purpose), today's date, note Groceries.

**1:30 - bar moves**
Back to Budgets. Bar is at 60%, $40.00 left. Point out lowercase food still counted toward Food.
Go back and add another one, 55.00 expense Food, note Dinner. Back to Budgets, bar is full and red, over budget by $15.00.

**2:05 - edit**
Budgets: edit limit to 150.00, save. Bar goes down to ~77%, $35.00 left, red warning gone.
Transactions: edit the dinner one to 25.00. Back to Budgets, $65.00 left.

**2:35 - delete**
Transactions: delete Groceries, confirm. Budgets: delete the Food budget, confirm, list is empty again.

**2:55 - validation (skip if short on time)**
Try limit "abc" on budgets, shows error. Try adding Food again, shows the already exists error.

**3:05 - log out**
Log out, you're back on login. Try typing /dashboard in the url, it kicks you back to login.

**3:15 - end**
"CI runs lint, tests and build on every PR. Next sprint is savings goals and bills."
