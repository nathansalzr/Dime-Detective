# US-10 walkthrough: Settings page with the theme saved to your account

What we built for US-10 ("Theme saved to my account", Sprint 3), which files belong to which part, what each piece does, and why.
The story came from the Sprint 1 review: themes were saved per browser only, so a user who switched laptops lost their colors. We built it as a **Settings page** so the theme sits next to the other things people expect to manage about their account.

> **Changed since then:** the link in the header is now a gear tab, the greeting moved into the menu ("Signed in as …"), and Appearance also has the [Motion setting](depth-and-motion-walkthrough.md).

## What it does

- **Settings** in the header (a gear) opens `/settings`, with four sections:
  - **Profile:** change your name (shown in the menu); your email is shown but can't be changed here.
  - **Appearance:** the six themes with color previews. Picking one previews it **immediately** and saves it **to your account**. If the account has no theme yet, the page says "Not saved to your account yet".
  - **Security:** change your password (current password, new password, confirm).
  - **Session:** log out of this browser.
- **US-10 AC2:** when you log in on another browser, the app applies the theme saved on your account.
- The header's old Theme button is gone: the theme lives in one place now.

```
Settings > Appearance: click "Dracula"
  ├─ applyTheme('dracula')        page changes color right away
  ├─ saveTheme('dracula')         this browser remembers it (login page, next visit)
  └─ PATCH /api/auth/me { theme } ──► requireAuth ─► updateProfile ─► User.theme = 'dracula'
                                   ◄── { user: { ..., theme: 'dracula' } }

Another browser: log in ──► { user: { ..., theme: 'dracula' } } ─► AuthContext applies it
```

## Files

| Part | Files | What's in them |
|---|---|---|
| Account model | `server/src/models/User.js` | `theme` field limited to `THEMES` (the 6 theme ids); returned as `theme` (or `null`) |
| Rules | `server/src/services/auth.js` | `updateProfile` (name, theme), `changePassword` (checks the current password); `cleanName` / `checkNewPassword` shared with sign-up |
| Routes | `server/src/controllers/auth.js`, `server/src/routes/auth.js` | `PATCH /api/auth/me`, `POST /api/auth/me/password`, both behind `requireAuth` |
| Server tests | `server/tests/settings.test.js`, `server/tests/auth.test.js` | Theme save + login on another browser, bad themes, name rules, ignored fields, isolation, password change and its failure paths, theme lists match |
| Settings page | `client/src/pages/SettingsPage.jsx`, `client/src/components/ThemeOptions.jsx`, `client/src/index.css` (theme grid, settings) | The four sections; each saves on its own with its own message |
| Account theme | `client/src/context/AuthContext.jsx` | `updateProfile()` and "apply the account's theme whenever it loads or changes" |
| Navigation | `client/src/components/Layout.jsx`, `client/src/App.jsx` | Settings link and `/settings` route; header Theme button removed |
| Client tests | `client/src/pages/SettingsPage.test.jsx`, `client/src/lib/themes.test.js` | Every section, including failures; the browser copy of the theme |

## What each piece does

| Piece | Job |
|---|---|
| `updateProfile(userId, body)` | Reads **only** `name` and `theme` from the body, validates each (name like sign-up; theme must be one of the 6 ids), then updates that one user |
| `changePassword(userId, body)` | Requires the **current password** (checked with bcrypt), applies the sign-up rule to the new one, saves only a new bcrypt hash |
| Password controller | Gives the session a **new id** after the change, then keeps the user logged in |
| `AuthContext` | When the logged-in user has a saved theme (after login, sign-up or a refresh), applies it and copies it into this browser |
| `AppearanceSection` | Previews the theme, saves it to the account, then keeps it in this browser. If the save fails it **goes back** to the previous theme everywhere and says so. The choices are disabled while a save is in progress |
| `api/client.js` | Any `401` (session ended) sends the user to login, **including** the Settings routes; only login and sign-up are skipped, because a 401 there means a wrong password |
| `SecuritySection` | Checks the same rules as the server before sending, and **clears the password fields** after a change |

## Design decisions (and why)

- **A Settings page, not a header menu:** a theme is an account preference now, so it belongs with the other account settings (name, password, log out). It also gave the header room for one clear "Settings" link.
- **The account's theme wins over the browser's:** that's US-10 AC2. The browser still keeps a copy, so the login page (before anyone logs in) shows the user's colors too.
- **Preview first, keep it only once it's saved:** the user sees the change instantly. If the save fails, the page goes back to the saved theme and says so ("Couldn't save your theme, so it's back to Dracula"). Our first version kept the new theme in the browser, but the next reload would quietly bring the account's theme back, so the message would have been wrong (found in code review).
- **One save at a time:** the theme choices are disabled until the account answers, so two quick clicks can't finish out of order and leave the page and the account on different themes.
- **Say when nothing is saved yet:** accounts created before US-10 have no theme on the account. The page says so instead of implying the highlighted (browser) theme is already saved.
- **The server only accepts known themes:** an account can't store something like `"neon"` or an object (`{ "$ne": null }`). A test checks the server's list matches the client's, so adding a theme in one place and forgetting the other fails CI.
- **Only `name` and `theme` can change through `PATCH /me`:** the service copies those two fields and nothing else, so a hand-made request can't change the email or the password hash (this is called a mass-assignment check).
- **Changing the password needs the current password:** someone at an unlocked, logged-in computer can't lock the owner out of their account.
- **A wrong current password is a 400, not a 401:** in this API, 401 means "your session ended", and the client sends the user to the login page when it sees one (on every route except login and sign-up). A typo shouldn't log anyone out.
- **An expired session on Settings goes to login:** code review found the client skipped *every* `/auth/...` route when watching for 401s, so on Settings an expired session just showed "Not logged in". Now only login and sign-up are skipped.
- **New session id after a password change:** the same idea as at login (session fixation): a session id that leaked before the change stops being useful.
- **Email isn't editable:** it's the login name, and changing it safely needs an email confirmation step, which is out of scope.
- **Same look as the rest of the app:** cards, `.field` / `.input` and the existing button styles; the theme tiles reuse the old picker's swatches.

## Security

- **Confidentiality / access control:** both routes are behind `requireAuth` and use only `req.session.userId`; a test proves updating one account leaves another untouched. Logged out returns `401`.
- **Integrity:** strict field allow-list and enum on `theme`; non-string values are rejected before any database query.
- **Authentication:** re-entering the current password for a password change, bcrypt hashing (never storing or returning the plain password), new session id afterwards.
- **Known limitations:** other browsers already logged in stay logged in after a password change (we don't track every session per user). There's still no rate limit on login (team decision), and the current-password check has the same exposure.

## Tests

- **Server (`settings.test.js`, 18):** new account has `theme: null`; save a theme; the saved theme comes back on login from another browser (AC2); bad themes `neon`, empty, `DRACULA`, `42`, `{ $ne: null }` are rejected (AC3); name trimmed / blank / too long; email and passwordHash in the body are ignored; empty body is a 400; another user is untouched; 401 logged out; client and server theme lists match. Password: old stops working and new works; only a bcrypt hash is stored; user stays logged in; wrong current password is a 400 and changes nothing; sign-up rules on the new password; missing or non-text current password; 401 logged out.
- **Client (`SettingsPage.test.jsx`, 16):** all four sections; email read-only; save name; blank name; pick a theme (applies, saved locally and to the account); theme save fails (goes back to the saved theme on the page and in this browser, message names it); "not saved yet" hint; choices disabled during a save (a second click sends nothing); account theme applied on load (AC2); an expired session while saving the name or a theme goes to login; change password and fields cleared; mismatched, too short and missing passwords; server's wrong-password message without logging out; Log out.
- **Client (`themes.test.js`, 4):** the browser copy (default, saved, unknown value, light/dark scheme).

**Not covered:** how the page looks across themes and at phone width (checked by hand, not by tests).

## What's next

- Possible follow-ups: log out other browsers after a password change (store sessions per user), and change email with a confirmation link.
