# Setup and tour walkthrough: a new account's first minutes

What a new user sees after signing up, which files belong to which part, and why. Added in December 2026.

![Step 3 of the setup: a budget gauge in 3D beside the form](images/setup.jpg)

## What it does

- **Setup, five steps:** pick a look, then add a first transaction, budget, bill and savings goal. These are real records, saved through the same routes as everywhere else. Each form step can be skipped, and so can the whole setup.
- **Tour, nine stops:** it goes through the real pages, lights up one part at a time and explains it on a card.
- **3D objects:** every step and stop has its own, such as a dime, stacks of coins, a budget gauge or a case folder. The old one swings out while the new one arrives.
- **Again, any time:** Settings has a Setup and tour card, and the menu has Take the tour. Nothing already added is removed.
- **Existing accounts** never see it unless they ask for it.

## Files

| Part | Files | What's in them |
|---|---|---|
| Progress | `client/src/lib/onboarding.js`, `server/src/models/User.js` | The stages, in order. A test checks that both lists match |
| Setup | `pages/WelcomePage.jsx`, `styles/welcome.css` | The five steps on `/welcome` |
| Forms | `components/AddBudgetForm.jsx`, `AddBillForm.jsx`, `CreateGoalForm.jsx` | Moved out of their pages, so the setup and the pages share them |
| Tour | `tour/Tour.jsx`, `tourStops.js`, `placement.js`, `styles/tour.css` | The dialog, the stops, and where the light and the card go |
| 3D | `guide3d/GuideScene.jsx`, `stage3d.js`, `objects3d.js`, `FlatObject.jsx` | The scene, its lights and objects, and the flat drawings used where 3D can't run |

## Design decisions (and why)

- **One field on the account.** `onboarding` holds the stage that comes next, so the guide goes on where it stopped, on any device. A missing value means done, so old accounts needed no migration.
- **Saving progress never holds anyone up.** The app moves on at once and saves behind it. If that fails, at worst a step is shown again.
- **Saving a form moves to the next step.** A refresh then can't add the same record twice.
- **Only the dashboard leads to the setup.** Every other page stays open, so nobody is locked in.
- **The tour points at real elements,** marked with `data-tour`. If one never appears, the card is shown without it. A test opens every page and checks that its marker is there, also for an empty account.
- **A native `<dialog>`,** like the menu. The browser keeps the keyboard inside, and Escape ends the tour.
- **Nothing loops.** Objects arrive in about a second and then stand still. With motion off they are simply there.
- **3D is downloaded on demand,** as with the charts. CI checks that everything 3D together stays under 180 kB.

## What we tested

Tests cover every step and stop, skipping, going back, resuming, failed saves, and the flat fallback. In a browser, on the built app with the live site's security headers and made-up data: the whole path at 1280x800, the start of the setup and part of the tour at 360x640, motion on and off, and one dark and one light theme.

Not checked: real phones, Safari, Firefox, screen readers, and how smooth the 3D is on a slow device. Reloading during the tour starts it at the first stop again.
