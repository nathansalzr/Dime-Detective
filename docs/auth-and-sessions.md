# Accounts, Sessions, and Editing Transactions (Sprint 2: US-3, US-4)

**Stories:** US-3 (sign up, log in, log out) and US-4 (edit or delete a transaction) · **Owner:** Nathan Salazar · **Sprint:** 2 (`v0.2-sprint2`)

> Written in Sprint 2 and kept current. Settings (name, theme, password change) came later: see the [Settings walkthrough](us10-walkthrough.md).

## The problem we're solving
- HTTP has no memory: every request arrives on its own, and the server can't tell who sent it.
- In Sprint 1 that didn't matter, because everything belonged to one hard-coded demo user. Real users need private data, so the server needs a safe way to know "this request is from Dana" without Dana sending her password on every click.
- **Our answer: server-side sessions with a cookie.** After login, the server keeps a small record ("this visitor is user 123") and the browser holds only a random ID that points to it.

## How a logged-in request flows
```
Browser ──cookie: dd.sid=<random id>──▶ Vite proxy (:5173) ──▶ Express (:5000)
   │
   ├─ session middleware: looks up the id in MongoDB's "sessions" collection → req.session.userId
   ├─ requireAuth: no userId? → 401 { error: "Not logged in" }
   ├─ controller: reads req.session.userId (never the body or query)
   ├─ service: queries with { userId } so only this user's data matches
   └─ MongoDB
```

## The packages and why each one is here
| Package | What it does | Why we need it |
|---|---|---|
| `express-session` | Gives every logged-in browser a session. The server stores who you are; the browser only gets a signed, random session ID in a cookie. | Lets every later request say who you are. Logging out just deletes the server's record, which ends the session immediately. |
| `connect-mongo` | Stores those session records in a `sessions` collection in our MongoDB Atlas database. MongoDB deletes each one automatically when it expires (a week without use). The browser's cookie lasts a week from the login. | The default store keeps sessions in server memory. Every restart would log everyone out, and memory use keeps growing. |
| `bcryptjs` | Turns a password into a salted, one-way hash, slowly on purpose (12 rounds). | If the database ever leaked, attackers would get hashes, not passwords, and every guess would be expensive. Pure JavaScript, so it installs the same way on Windows and macOS. |

- **Why sessions instead of JWT tokens:** sessions are simpler to get right for a single web app, logout really ends the session (a JWT stays valid until it expires), and the cookie can be `httpOnly` so page scripts can never read it.

## Design decisions (US-3)
- **One shared database, data tagged by owner.** Every user's transactions live in the same collection with a `userId` field. That's the standard design for web apps (shared-schema multi-tenancy). The `userId` filter is the wall between users, so it is applied in every query.
- **The user always comes from the session, never from the request.** If the server trusted a `userId` sent by the browser, anyone could change it and read someone else's data (IDOR, a form of broken access control).
- **`requireAuth` protects the whole transactions router**, not route by route, so a new route can't be added unprotected by mistake.
- **`createApp()` still never touches the database.** `server.js` builds the MongoDB session store and passes it in. Tests use an in-memory store instead, so they stay fast and isolated.
- **Signing up also logs you in**, so a new user lands straight on the dashboard.
- **On the frontend:**
  - `AuthContext` is the one place that knows who is logged in.
  - On page load it asks `GET /api/auth/me`, which is how a refresh keeps you logged in.
  - `ProtectedRoute` sends logged-out visitors to `/login` and returns them to the page they wanted after login.
  - If any request comes back `401` mid-visit (session expired, or logged out in another tab), the app returns to the login page.

## Security decisions (US-3)
| Decision | What it prevents |
|---|---|
| Passwords hashed with bcrypt, salted, 12 rounds | Stolen passwords if the database leaks (hashing vs. encryption: a hash can't be reversed) |
| The same message, "Invalid email or password," for a wrong email or a wrong password, and both take the same time | User enumeration: an attacker can't learn which emails have accounts |
| A brand-new session ID at every login, sign-up and password change | Session fixation: an ID planted before login is thrown away, not upgraded |
| Cookie is `httpOnly`, `sameSite: lax`, and `secure` in production | Cookie theft through XSS, cross-site request forgery, sending the cookie over plain HTTP |
| After five wrong passwords, an account waits 30 seconds, then twice as long each time, up to 15 minutes. One address gets 20 logins and sign-ups in 15 minutes | Guessing one account's password, and trying one common password on many accounts |
| New passwords have at least 15 characters and aren't in a known leak. Only five characters of a hash are sent to check | Easy guesses, and passwords stolen from other sites |
| A password change logs out every other browser, and no session lasts longer than 30 days | Someone staying logged in with a stolen password or session |
| A forgotten password is replaced through a link to the account's email. It works once, for 30 minutes, logs out every browser, and the owner is told by email | Someone taking over an account, or staying in one after the owner took it back |
| Only plain strings accepted for email and password | NoSQL injection, e.g. `{"$gt": ""}` in the email field |
| In production, a change whose `Origin` isn't this site is refused with `403` | Cross-site request forgery that `sameSite` doesn't cover, such as a page on a sibling subdomain |
| The password hash is never sent to the browser | Leaking hashes through the API |
| The session secret lives only in `server/.env` | Forged session cookies (the secret signs them) |
| Sign-up answers the same, and before looking, whether or not the address has an account. The email tells only its owner | Finding out who uses the app |
| In production, asking for a link needs a passed bot check, and all sign-ups together get 60 emails a day | Bots using up the day's emails, or sending ours to strangers. Password resets keep working when sign-ups run out |
| Email links work once, expire, and are stored only as a hash | Using a link twice, or one from a stolen database |
| Names and emails are encrypted before they are saved. The keys are in the settings, not the database | Someone reading a stolen copy of the database |

## Reliable programming: failing safely
- **Fail closed on login:** if the password check itself throws (for example a corrupted hash), the answer is "no match," never "let them in." A test replaces a stored hash with garbage and confirms login is denied with a normal 401, not a crash.
- **Expected errors handled on purpose:**
  - If an address gets an account while its link is still open, the link returns `409 "An account with this email already exists"` instead of a 500. The unique index makes this hold even if two sign-ups arrive at the same moment.
  - A malformed transaction id returns 404 instead of crashing.
- **Email first, password second:** the password is chosen after the email is proven, so nobody can prepare an account on someone else's address. An unfinished sign-up leaves no account behind.
- **Links need a button press:** some mail programs open links by themselves, so opening the page doesn't use the link up. The secret comes after a `#`, which browsers don't send to servers, so it stays out of logs.
- **Finding an encrypted email:** the same email encrypts differently every time, so login can't search for it. Next to it is `emailLookup`, a hash made with a second key. It's always the same for one email, and useless without the key.
- **Encrypted values belong to one record:** a value copied to another user's record, or changed at all, is refused.
- **Logging out before changing a password:** if the database fails halfway, the old password and the link still work and the person can try again. The other way round, an intruder could stay logged in after the owner changed the password.
- **Deleting an account in an order that can be repeated:** sessions first, then the records, and the user last. After a failure halfway, the person can log in and try again. A second round catches a login or a save from meanwhile. A request that saves even later checks that its user still exists, and otherwise removes what it saved.
- **Counting before checking:** a login is counted first and forgotten if the password was right. Counting afterwards would let many guesses sent at the same moment all through.
- **A leak check that can't lock anyone out:** if Have I Been Pwned doesn't answer within three seconds, the new password is accepted.
- **Input limits that match the library:** bcrypt silently ignores anything past 72 bytes of a password, so longer passwords are rejected instead of quietly cut short.

## Edit and delete (US-4)
- **Inline edit:** the row turns into the same form used for adding, pre-filled, with Save and Cancel. You stay on the list, so fixing a typo is quick.
- **Delete asks first:** the row shows "Delete this transaction?" with Cancel (focused, so pressing Enter by accident doesn't delete) and a red Delete.
- **One set of rules for add and edit.** The field checks moved out of the add code into one shared validator on the server, and one shared `TransactionForm` on the client. An edit can never store something an add would reject (like `"abc"` or `-5`), and the error messages are identical.
- **Ownership:** edit and delete look up the transaction by its id **and** the logged-in user. Another user's transaction looks exactly like one that doesn't exist (404, not 403), so the API never confirms that someone else's id is real.
- **The list stays in sync without a reload:** an edited transaction is swapped in and re-sorted (a new date can move it), and a deleted one is removed. If a delete returns 404 because it was already deleted in another tab, the row is simply removed.

## Reliable programming: no duplicate transactions
- **The failure we're preventing:** a slow connection makes the user click "Add" again, or the browser retries a request that actually reached the server. Two copies get saved, and every total built on transactions (monthly spending, budgets) is now wrong.
- **Our fix, an idempotency key (`requestId`):**
  - The add form creates a random ID (`crypto.randomUUID()`) for each new transaction and sends it with the request.
  - A retry of the same values reuses the same ID; a new transaction or changed values get a new one.
  - The server stores the ID with the transaction, under a unique database index on `{ userId, requestId }`.
  - If the same ID arrives again, the server returns the transaction it already saved (`200`) instead of creating a second one (`201`).
  - If two copies arrive at the exact same moment, both miss the "already saved?" check, the unique index rejects the second insert, and the server returns the first.
- **Plus a first line of defense:** the Save button is disabled while a request is in flight.
- **Edit and delete don't need a key:** saving the same edit twice gives the same result, and a second delete just returns 404.

## Testing
- **Server tests** use a throwaway in-memory MongoDB and include:
  - every US-3 and US-4 acceptance criterion
  - session fixation, fail-closed login, NoSQL injection attempts
  - two users never seeing or changing each other's data
  - three copies of the same add sent at once, with exactly one saved
- **Client tests** include:
  - logged-out redirects, login and sign-up errors, refresh keeps you logged in, logout
  - inline edit, cancel, the delete confirmation
  - the add form reusing its `requestId` on a retry
- **Manual check in the browser** against a throwaway database:
  - sign up, add, refresh, log out, wrong password, log back in
  - edit (an invalid amount is blocked), delete with confirmation
  - a second account getting 404 on the first account's transaction
  - the layout at phone width

## Known limitations
- **Someone who knows your email can make you wait.** Wrong guesses count against the account, whoever makes them. One wait lasts 15 minutes at most.
- **The limit per address is counted in memory,** so it starts again when the server restarts, and it needs a single copy of the server.
- **Someone who knows your email can use up your five reset links for the day.** The links still go only to you, and the newest one works for 30 minutes.
- **An email that fails to send still counts** toward the five a day for that address.
- **If two tabs edit the same transaction,** the last save wins.
- **`crypto.randomUUID()` only works on HTTPS or localhost.** That's fine for development and the demo. A hosted version needs HTTPS.
