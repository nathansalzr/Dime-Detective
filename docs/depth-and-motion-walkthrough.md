# Depth and motion walkthrough: the dark look, the 3D menu and the Motion setting

What gives Dime Detective its look since December 2026, which files belong to which part, and why. It replaces the "same look, better finish" scope in section 7 of [`case-files-studio-plan.md`](case-files-studio-plan.md).

## What it does

- **The Detective theme is now dark:** an office at night in ink blue, with one accent, the yellow of an evidence marker. The other five themes keep their colors and get the same shapes and movement.
- **Menu:** the page swings back like a door, its layers come apart, and a panel in the accent color swings in with every page, the Motion setting and Log out. Wide screens keep the six links in the header. Under 60rem the menu is the only place for them.
- **Login and sign-up:** window blinds open on a street light while a dime spins in. The dime follows the mouse.
- **Every page:** the title comes from the front and the panels swing up from the back. On the dashboard the Case Files folder opens and the 3D charts grow in. The four feature tiles lean toward the mouse.
- **Motion setting** (in the menu and in Settings > Appearance): Match my device, On, or Off.

## Files

| Part | Files | What's in them |
|---|---|---|
| Setting | `client/src/lib/motion.js`, `components/MotionOptions.jsx` | The choice, `motionAllowed()`, and `<html data-motion="on\|off">` |
| Movement and depth | `client/src/styles/depth.css` | Every layer, and every animation under `[data-motion='on']` |
| Menu | `components/Layout.jsx`, `MainMenu.jsx` | The header, and the menu as a native modal `<dialog>` |
| Dime | `components/Coin.jsx` | Two SVG faces with eight rims between them; no image, no WebGL |
| Login | `components/AuthCard.jsx` | The blinds, the title and the form |
| Leaning | `client/src/lib/pointerTilt.js` | Where the mouse is over an element, as `--px` and `--py` |
| Charts | `components/ChartFrame.jsx`, `charts3d/Chart3D.jsx`, `barScene.js`, `support.js` | They follow the Motion setting, wait for their card to stop moving, and measure again after the page has turned |
| Colors and type | `styles/themes.css`, `index.css` | The Detective palette and the display face |
| Tests | `lib/motion.test.jsx`, `App.test.jsx`, `components/ChartFrame.test.jsx`, `styles/themes.test.js` | The setting, the menu, the charts with motion on and off, contrast in all six themes |

## Design decisions (and why)

- **The device decides until you do.** Windows and phones have a "reduce motion" setting for people whom movement makes ill. That is the default here. On and Off are for people who want something else in this app.
- **Kept per browser, not on the account.** Unlike the theme, how much movement is comfortable depends on the screen in front of you.
- **Amounts stand still.** They arrive with their panel, once, and then nothing behind or around them moves. Only cards without amounts lean toward the mouse.
- **Nothing loops,** except the small dime that turns while something is loading.
- **Off means still, not less.** Without `data-motion="on"` no animation exists, so nothing can be left half shown.
- **A native `<dialog>`.** The browser keeps the keyboard inside, closes on Escape and returns focus to the button.
- **Charts measure themselves on screen,** so a card still swinging would give wrong bar sizes. They start after it stops and measure again when the page has turned.
- **On overrides "too slow".** A 3D chart normally goes flat when its opening runs slowly. If you turned motion on, it stays, and the 3D button is there if it's too much.
- **No downloaded font.** The display face is Bahnschrift on Windows and the nearest narrow face elsewhere, so headings look a little different on a Mac or a phone.
- **No new package.** It is CSS transforms and a little React. `three` was already there for the charts.

## The demo

`client/vite.demo.config.js` starts the demo with Motion on, so it shows what the app can do on a computer that asks for less motion. A choice made in the app is kept. The real app has no such step.

## What we tested

Tests cover the setting, following the device, the menu's content and focus, and the charts. The tests run without real layout or animation, so these were checked in a browser with the demo: both widths (360 px and 1280 px), motion on and off, and four themes. Real phones, Safari, Firefox and screen readers were not checked.
