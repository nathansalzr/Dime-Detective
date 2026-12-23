# Depth and motion walkthrough: the dark look, the 3D menu and the Motion setting

What gives Dime Detective its look since December 2026, which files belong to which part, and why. The rules every theme must keep are in section 7 of [`case-files-studio-plan.md`](case-files-studio-plan.md).

## What it does

- **The Detective theme is now dark:** an office at night in ink blue, with one accent, the yellow of an evidence marker. The other five themes keep their colors and get the same shapes and movement.
- **Menu:** the page swings back like a door, its layers come apart, and a panel in the accent color swings in with every page, the Motion setting and Log out. It is for everything: on a phone (under 47rem) it is the only way between pages.
- **Top bar:** a drawer of case folders. Each page is a tab with its icon, and the page you are on stands in front in the Case Files color. Tabs rise when you point at them and go down when pressed. The dime beside the name is the dashboard's. Under 76rem the icons sit above the names.
- **Login and sign-up:** window blinds open on a street light while a dime spins in. The dime follows the mouse.
- **Every page:** the title comes from the front and the panels swing up from the back. On the dashboard the Case Files folder opens and the 3D charts grow in. The four feature tiles lean toward the mouse.
- **Motion setting** (in the menu and in Settings > Appearance): Match my device, On, or Off.

## Files

| Part | Files | What's in them |
|---|---|---|
| Setting | `client/src/lib/motion.js`, `components/MotionOptions.jsx` | The choice, `motionAllowed()`, and `<html data-motion="on\|off">` |
| Movement and depth | `client/src/styles/depth.css` | The layers and most animations, under `[data-motion='on']`. A few sit with their part: the tabs in `header.css`, the charts in `charts3d.css`, the loading dime in `index.css` |
| Top bar | `components/Layout.jsx`, `NavIcon.jsx`, `styles/header.css` | The tabs, their icons (drawn by us) and the Menu key |
| Menu | `components/MainMenu.jsx` | The menu as a native modal `<dialog>` |
| Dime | `components/Coin.jsx` | Two SVG faces with eight rims between them; no image, no WebGL |
| Login | `components/AuthCard.jsx` | The blinds, the title and the form |
| Leaning | `client/src/lib/pointerTilt.js` | Where the mouse is over an element, as `--px` and `--py` |
| Charts | `components/ChartFrame.jsx`, `charts3d/Chart3D.jsx`, `barScene.js`, `support.js` | 3D at one fixed angle with nothing to set, flat only where 3D can't run or is slow. They wait for their card to stop moving, and measure again after the page has turned |
| Colors and type | `styles/themes.css`, `index.css` | The Detective palette and the display face |
| Tests | `lib/motion.test.jsx`, `App.test.jsx`, `components/ChartFrame.test.jsx`, `styles/themes.test.js` | The setting, the menu, the charts with motion on and off, contrast in all six themes |

## Design decisions (and why)

- **The device decides until you do.** Windows and phones have a "reduce motion" setting for people whom movement makes ill. That is the default here. On and Off are for people who want something else in this app.
- **Kept per browser, not on the account.** Unlike the theme, how much movement is comfortable depends on the screen in front of you.
- **Amounts stand still.** They arrive with their panel, once, and then nothing behind or around them moves. Only cards without amounts lean toward the mouse.
- **Nothing loops,** except the small dime that turns while something is loading.
- **Off means still, not less.** Without `data-motion="on"` no animation exists, so nothing can be left half shown.
- **The bar moves between pages, the menu does the rest.** The greeting and Log out left the bar: the menu has both, and Settings has Log out too. Settings is an icon in the bar, so it is still one click away.
- **A native `<dialog>`.** The browser keeps the keyboard inside, closes on Escape and returns focus to the button.
- **Charts measure themselves on screen,** so a card still swinging would give wrong bar sizes. They start after it stops and measure again when the page has turned.
- **Charts have no controls.** They had buttons for 3D and for turning, and nobody needs to adjust a graph to read it. With motion off, the same 3D chart appears without growing in. A chart that opens too slowly goes flat by itself.
- **No downloaded font.** The display face is Bahnschrift on Windows and the nearest narrow face elsewhere, so headings look a little different on a Mac or a phone.
- **No new package.** It is CSS transforms and a little React. `three` was already there for the charts.

## The demo

`client/vite.demo.config.js` starts the demo with Motion on, so it shows what the app can do on a computer that asks for less motion. A choice made in the app is kept. The real app has no such step.

## What we tested

Tests cover the setting, following the device, the menu's content and focus, and the charts. The tests run without real layout or animation, so these were checked in a browser with the demo: both widths (360 px and 1280 px), motion on and off, and four themes. Real phones, Safari, Firefox and screen readers were not checked.
