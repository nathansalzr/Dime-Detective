# Case Files Studio: plan and architecture

Status: built. This plan was updated where the build or the code review changed a rule.

Case Files Studio adds three things to the dashboard:

1. **Findings**: Case Files that compare this month with the user's own history, explain themselves with evidence, and adapt to "Useful" and "Dismiss".
2. **3D charts**: a 3D view of the two dashboard charts, on from the start where the device can handle it.
3. **Visual polish** within the current layout and themes.

## 1. Main decisions

| # | Decision | Why |
|---|---|---|
| 1 | The four US-9 rules and `GET /api/insights` stay exactly as they are. Findings come from a new route, `GET /api/insights/findings`. | An existing test checks each clue's exact shape. If the new code fails, the four rules still load. |
| 2 | Feedback applies to findings only, never to the four rules. | Overdue bills and broken budgets can then never be hidden. |
| 3 | Code computes every figure. The wording comes from fixed templates in the repo, and code fills in their `{placeholders}`. | The templates are reviewed and tested like any other code, and the evidence is always shown beside them. |
| 4 | "Learning" means medians over recent history plus stored feedback. There is no trained model. | Explainable, testable, and enough for a few hundred transactions. |
| 5 | One small new collection, `InsightFeedback`. It stores no names, notes or amounts as plain text and expires after 180 days. | Least data that makes feedback work. |
| 6 | 3D starts on for capable devices. Each chart has its own switch, and the flat chart shows first and is the fallback. | It is what the user asked for, and nobody waits for it or gets stuck without a chart. |
| 7 | Use `three` alone for 3D: one new client package, imported by one file. | Best fit of the open-source options in section 6.1. |
| 8 | The forecast says nothing when the data is unclear. | A wrong but confident number is worse than none. |

```mermaid
flowchart LR
    T[Transactions, goals, bills] --> H[history.js<br/>clean and group]
    H --> D[detectors + forecast<br/>all figures]
    D --> S[apply feedback,<br/>order and caps]
    F[(InsightFeedback)] --> S
    S --> N[templates<br/>code fills in values]
    N --> A[GET /api/insights/findings]
    A --> P[Case Files panel]
    P -- Useful / Dismiss --> F
```

## 2. History: what counts

New folder `server/src/services/caseFiles/`. `history.js` runs one query per collection, each scoped by `userId`, and hands plain data to pure functions. Every function takes `today` as an argument, so tests can fix the date. Bills are read from the `Bill` model, not `listBills`, because `dueDay` is needed and `listBills` leaves it out.

**Terms**

- `M`: the requested month. `today`: the current UTC day. `asOf`: the earlier of `today` and the last day of `M`.
- `foldCategory(text)`: `toLowerCase()` only. Used for categories and goal names, exactly as `reports.js` does, so totals match the dashboard. "Eating Out" and "Eating&nbsp;&nbsp;Out" (two spaces) stay separate, as they are there.
- `foldText(text)`: `trim()`, collapse inner whitespace, `toLowerCase()`. Used for notes and bill names, and for comparing a category with a bill name.
- **Window**: the 12 months before `M`, plus `M`. At most 5,000 transactions, newest first. If there are more, drop the oldest loaded month, because it may be incomplete.

**Cleaning rules**

| Situation | Rule |
|---|---|
| Goal transfers | Leave out every transaction, of either type, whose folded category is a current goal name. |
| Income | Never counted as spending. |
| Refunds | An `income` with the same folded category and **exactly** the same amount, dated 0 to 60 days after an expense, marks that expense as refunded. Each refund matches one expense: the latest unmatched one before it. Partial refunds match nothing and are ignored. |
| Category label | The most-used spelling in `M`, or in the window if `M` has none. A tie goes to the lowest code point, as in `reports.js`. |
| Tracked month | Has at least 3 transactions, not counting goal transfers. Other months are gaps, not zeros. |
| First month | The month of the earliest loaded transaction counts only if that transaction is on day 1 to 3. People often start mid-month. |
| Baseline months | The latest 6 tracked months before `M` that have ended. Their count is `n`. |
| Zero in a category | In a baseline month with no spending in a category, that category is a real 0. |
| Few-charge category | Its usual number of charges (median over the baseline months, zeros included) is 3 or fewer. |
| Bill match | A transaction matches a bill when its folded note is the bill's name, **or** its category is the bill's name, it is a few-charge category, and the amount is within 10% of the bill (at least $1). So a bill called "Gas" doesn't swallow the user's fuel. |
| Same-day copies | Expenses with the same category, note, amount and date count once in `unusual-charge` and recurring charges. They count in full in every total. |

**Statistics** (`stats.js`, whole cents)

- `median`: the middle value. For an even count, the rounded mean of the two middle values.
- `mad`: the median of the distances from the median.
- `spread(values, floor) = max(round(1.4826 × mad), round(0.10 × median), floor)`. The 10% and the floor handle identical amounts, where `mad` is 0.
- `near(a, b)`: `|a − b| ≤ max(10% of b, 100)`.
- `factor`: the feedback multiplier from section 4. It is 1 without feedback.

## 3. Findings

No finding uses severity `high`, which belongs to the four rules. For kinds with a `margin`, `excess` is the amount above typical, and the finding appears when `excess ≥ round(margin × factor)`.

### 3.1 `bill-upcoming`: a bill is due soon

- Flags when `0 ≤ dueDate − today ≤ 7` days. For weekly bills the limit is 2 days, otherwise they would always show.
- Severity is `medium` at 2 days or less, otherwise `low`.
- Uses today's date whatever `M` is, like the overdue rule. Needs no history.
- One finding per bill. An overdue bill is left to the `overdue-bills` rule.

### 3.2 `category-high`: a category is above its normal month

- Needs `n ≥ 3`, with spending in the category in at least 3 baseline months **and** more than half of them.
- `typical = median(monthly totals)`, `margin = round(max(3 × spread(totals, 500), 2500))`, `excess = actual − refunded charges dated in M − typical`. Totals and `actual` are the dashboard's figures, and the text always shows `actual`.
- **Partial month:** month-to-date spending is compared with full months. Being over a full normal month early is still true, so this never fires just because the month is unfinished. There is no "you spent less" finding.
- Leaves out the category `bills`, and a few-charge category named like a bill, because payment dates move between months.
- Dropped when an unusual charge explains it (section 3.8).
- Severity `medium`.

*Example:* totals $200, $210, $190, $200, $205, $195 give a median of $200 and a MAD of $5. Spread is max($7.41, $20, $5) = $20 and the margin is $60, so $260.00 is flagged and $259.99 is not. Six identical $200 months give the same limit.

### 3.3 `unusual-charge`: one charge is far above the usual

- Looks at each expense in `M` dated up to `today`. Leaves out goal transfers, refunded charges, bill matches and the category `bills`.
- Compares with earlier charges (`date <` this one) in the same category in the window, with the same exclusions. Needs at least 8.
- `typical = median(amounts)`, `margin = round(max(5 × spread(amounts, 500), 5000))`, `excess = amount − typical`.
- The amount must also be larger than every earlier charge.
- Severity `medium`.

*Example:* ten earlier charges of $20.00 give a spread of $5 and a margin of $50. $70.00 is flagged and $69.99 is not.

### 3.4 `possible-duplicate`: the same charge recorded twice

All of these must be true:

- Two or more expenses in `M`, dated up to `today`, have the same category, note, amount and date.
- The amount is at least $10.00, or at least $50.00 if the note is empty. Two $2.50 bus fares never count.
- The user has no earlier day in the window with a repeat of the same category, note and amount. If they do it regularly, it is a habit, not a mistake. Copies that were refunded or are bill payments don't count as a habit.
- None of them is refunded, a bill match, or in the category `bills`. Paying two overdue cycles of a bill on one day is normal.

Severity `medium`. The wording only says it was recorded more than once and may be a repeat. Two genuine $60 tickets bought on one day do trigger it the first time, and Dismiss handles that.

### 3.5 Recurring charges

A series is all expenses with the same category and folded note. Goal transfers, refunded charges and bill matches are left out.

| Cadence | Days between charges | Charges needed | Grace after the expected date |
|---|---|---|---|
| weekly | 6 to 8 | 4 | 3 days |
| biweekly | 13 to 15 | 3 | 5 days |
| monthly | 26 to 35 | 3 | 10 days |

- `run`: how many charges, counting back from the latest, keep the same cadence.
- `expected = nextDueDate(latest, cadence, day)` from `recurrence.js`, where `day` is the latest day of the month seen in the run. A series on the 31st then expects Mar 31 after Feb 28. The series is active when `asOf ≤ expected + grace`.
- **Steady** means every amount is within `max(2% of their median, 50)` cents of that median.

Each active series gives at most one finding. The first match wins:

1. **`recurring-price-up`** (severity `low`). Needs `run ≥ 4` and the 3 charges before the latest to be steady, with `base` as their median. The latest charge is in `M` and at most `2 × base`. `margin = round(max(0.05 × base, 100))`, `excess = latest − base`.
2. **`recurring-untracked`** (severity `low`). The latest charges needed for the cadence are steady, and no bill has the same frequency and an amount `near` theirs. Weekly and biweekly series also need a note, so an ordinary weekly shop doesn't count. It says the charge looks recurring and is not on the Bills page.

After a price rise of more than 2%, a series goes quiet until 3 charges at the new price are steady (4 for weekly). It then adapts to the new amount.

*Example:* $100, $100, $100, $108 is flagged once. The next month, $100, $100, $108 is not steady, so nothing shows.

### 3.6 Forecast

A separate `forecast` object, not a finding. It replays how each baseline month went and asks what is still missing this month. `d` is today's day of the month.

**Step 1. Recorded.** `recorded` is all spending in `M`, including anything dated later in the month.

**Step 2. Bills still due.** `billsDue` adds every bill occurrence with a due date inside `M`, stepping with `nextDueDate(date, frequency, dueDay)` for at most 2,000 steps. Occurrences from earlier months are not added. Payments typed by hand count too:

- A transaction in `M` can settle a bill when its folded note is the bill's name (at any amount), or when it matches by category as in section 2. It must be dated after `lastPaidDate`.
- It can be early by at most 3 days (weekly), 7 (biweekly) or 14 (monthly), and late by any number of days within `M`.
- Each payment goes to one open due date: first a bill with a `near` amount, then the closest date.
- An occurrence is paid, and adds nothing, once its payments add up to at least half the bill. Until then the full bill is still due.

**Step 3. Everything else, in groups.** Leave out bill matches, the category `bills` and refunded charges, from past months and from `M`. Group the rest by category, with one exception: a category-and-note pair with exactly one charge in each of the 3 latest baseline months, all `near` their median, is a group of its own. That keeps rent apart from other spending in "Home". For each baseline month `i`, a group adds to `rest(i)`:

| Group | Adds |
|---|---|
| Usually 3 charges a month or fewer, and this month already has the usual number and at least half the median month's amount | 0 |
| Usually 3 or fewer, otherwise | `max(0, total in month i − recorded this month)` |
| Usually more than 3 | `max(0, spending in month i after day d and up to the last day number of M − spending already dated later this month)` |

**Step 4. Result.** `rest = median(rest(i))` and `expected = recorded + billsDue + rest`. `low` and `high` use the smallest and largest `rest(i)`, but are always at least 10% of `rest` away from it.

**Quiet cases.** `forecast` is `null` when any of these is true:

- `M` is not the current UTC month, `n < 3`, or it is the last day of the month
- `high − low > expected`, or `high` equals `low`
- a group with nothing recorded this month (for groups of 3 charges or fewer: less than half its median month recorded), whose median month is at least 10% of `expected`, either
  - is `near` a bill still due in `M`, or a charge in `M` that matches a bill or is in the category `bills`, because it may be the same money under another name, or
  - had spending in every baseline month and is more than 10 days past the latest day it ever fell on in the baseline months, because it may have stopped. For groups of 3 charges or fewer, only charges of at least half the median month count here, if there are any

`usual`, shown as evidence, is the median total spending of the baseline months, using the dashboard's figures.

*Example:* recorded $600, `rest(i)` of $300, $340 and $500, bills due $80. Expected is $1,020, range $980 to $1,180.

**How good is it?** On invented data (rent, utilities, about 10 other charges a month, and an occasional large purchase), the average miss was 3% to 8% of the month. The real total fell inside the range only 40% to 80% of the time, so the wording must not promise it.

### 3.7 Confidence

| Finding | low | medium | high |
|---|---|---|---|
| `category-high` (`n`) | 3 | 4 to 5 | 6 |
| forecast (`n`) | 3 | 4 to 6 | never, because the real total often falls outside the range |
| `unusual-charge` (earlier charges) | 8 to 14 | 15 to 29 | 30 or more |
| recurring (`run`) | 3 | 4 to 5 | 6 or more |
| `possible-duplicate` | | always | |
| `bill-upcoming` | always `certain` | | |

Go down one level (never below low) when history is noisy: `spread > 0.5 × median` for `category-high` and `unusual-charge`, or `high − low > 0.5 × expected` for the forecast. The panel shows low confidence as "Early sign". `basis` texts:

- `category-high`, forecast: "Based on 6 months"
- `unusual-charge`: "Based on 24 earlier charges"
- recurring: "Based on 5 charges"
- `possible-duplicate`: "Same date, amount, category and note"
- `bill-upcoming`: "From your Bills page"

### 3.8 From candidates to the final list

`index.js` does this in order:

1. Collect candidates. Detectors return anything with `excess ≥ round(0.8 × margin)`, so a "useful" factor can still let it in.
2. Decide what explains what, ignoring feedback. A `category-high` is explained when, without that category's unusual charges with `excess ≥ margin`, its `excess` would be under its own `margin`.
3. Apply `factor`.
4. Hide dismissed findings. Dismissals are ignored where `dismissible` is false.
5. Cap `unusual-charge` at 2, `possible-duplicate` at 2 and recurring at 3 (both kinds together), largest `excess` first. For `possible-duplicate`, `excess` is the amount times the extra copies. For `recurring-untracked`, it is the amount. Bill notices have no cap.
6. Drop an explained `category-high` if any charge explaining it is shown, or was hidden by feedback in step 3 or 4. Keep it if those charges were only cut by the cap. Dismissing a charge therefore never brings up a new finding about the same money.
7. Cap `category-high` at 3.
8. Sort by severity (`medium`, then `low`), then subjects marked useful, then kind (`bill-upcoming`, `possible-duplicate`, `unusual-charge`, `category-high`, `recurring-price-up`, `recurring-untracked`), then largest `excess` (for bills, soonest due), then id.

### 3.9 Sparse data

| `history.state` | When | What the panel shows |
|---|---|---|
| `none` | no transactions in the window | "Add transactions and Case Files will start learning what is normal for you." |
| `learning` | `n < 3` | "Still learning your habits: 1 of 3 full months so far." |
| `ready` | `n ≥ 3` | findings, or "Nothing stands out against your own history." |

Below a minimum, a detector returns nothing. It never guesses. Bill notices, possible duplicates and recurring findings can still appear while `learning`. A `null` forecast shows nothing.

## 4. Feedback

A finding id is `<kind>.<subject>.<instance>`, for example `category-high.9f2c4e1ab03d5c77.2026-11`.

- `subject`: the first 16 hex characters of SHA-256 of `JSON.stringify([userId, kind, ...parts])`. Including `userId` makes ids differ between users.
- This keeps the user's words out of the collection and out of URLs as plain text. It is not encryption: someone with the database could still guess short words and check them.

| Kind | `parts` | `instance` |
|---|---|---|
| `bill-upcoming` | bill id | due date |
| `category-high` | folded category | month |
| `unusual-charge` | folded category | transaction id |
| `possible-duplicate` | folded category, folded note, amount | id of the copy created last |
| `recurring-price-up` | folded category, folded note | transaction id |
| `recurring-untracked` | folded category, folded note | `series` |

| Action | What changes | How long |
|---|---|---|
| **Dismiss** | Hides this exact finding. For kinds with a `margin`, later findings about the same subject need a bigger difference: `factor` is 1.5 after one dismissal and 2 after two or more. | 180 days |
| **Useful** | Hides nothing. The subject sorts first within its severity, and `factor` becomes 0.8. Cancels the effect of earlier dismissals on `factor`. | 180 days |
| **Take back** (Undo, or pressing Useful again) | Deletes that one entry. | at once |
| **Start fresh** | Deletes all of the user's feedback. | at once |

To work out `factor`, take the entries for the kind and subject and count dismissals newer than the latest "useful". Two or more give 2, one gives 1.5, none with a "useful" gives 0.8, otherwise 1.

**Feedback can never hide:**

- any of the four rules, including overdue bills and budgets over their limit
- a bill due within 2 days (`dismissible: false`). Dismissing the early notice hides it only until then.
- the forecast, the charts, or any total

Feedback also never changes a figure, only whether and where a finding appears.

### Stored data: `server/src/models/InsightFeedback.js`

| Field | Rules |
|---|---|
| `userId` | ObjectId, required, from the session |
| `findingId` | string, required, must match `FINDING_ID` below |
| `verdict` | `useful` or `dismiss`, required |
| `createdAt`, `updatedAt` | timestamps |

- `FINDING_ID = /^(bill-upcoming|category-high|unusual-charge|possible-duplicate|recurring-price-up|recurring-untracked)\.[0-9a-f]{16}\.[0-9a-z-]{1,32}$/`
- Indexes: unique `{ userId, findingId }`, and `{ updatedAt: 1 }` with `expireAfterSeconds` of 180 days. Reads also filter by date, because MongoDB removes expired entries with a delay.
- Saving is an upsert. Retry once on error code 11000, as `bills.js` guards its insert.
- Limit: about 500 entries per user. After a save, delete the oldest ones past 500. Requests at the same moment can briefly go over, which is harmless.
- The app has no account deletion today. If one is added, it must delete this collection's rows for the user.

## 5. Generated case files

### 5.1 Wording (`narrator.js`)

```js
// One fixed { title, summary } per kind, with {placeholders}.
export const templateNarrator = { narrate(kind) { return TEMPLATES[kind]; } };

// Fills the values into the narrator's text, in one pass.
export function tell({ kind, values }, narrator = templateNarrator) { /* -> { title, summary } */ }

// Returns a list of problems, empty if fine. Tests run it on every template.
export function checkText(kind, { title, summary }) {}
```

It is synchronous. `templateNarrator` is the only implementation, and the parameter exists so another one could be swapped in later.

Values are ready-formatted strings. Those in **bold** must appear in `summary`.

| Kind | Tokens |
|---|---|
| `bill-upcoming` | **bill**, **amount**, **due** |
| `category-high` | **category**, **actual**, **typical**, month |
| `unusual-charge` | **category**, **amount**, **typical**, date |
| `possible-duplicate` | **name**, **amount**, **date** |
| `recurring-price-up` | **name**, **before**, **now**, cadence |
| `recurring-untracked` | **name**, **amount**, cadence, expected |
| `month-forecast` | **expected**, **low**, **high**, month |

- `name` is the note as typed, or the category if the note is empty. `name`, `category` and `bill` are cut to 50 characters, ending in "…" when cut.
- `actual` can include charges dated later this month, so text says "recorded", never "spent".
- One pass means a category called `{actual}` is shown as typed and never expanded. React escapes the result.

Templates:

| Kind | Title | Summary |
|---|---|---|
| `bill-upcoming` | `{bill} is due soon` | `{bill} ({amount}) is due {due}.` |
| `category-high` | `{category} is above your normal month` | `{actual} is recorded for {category} in {month}. A typical month is {typical}.` |
| `unusual-charge` | `Unusually large {category} charge` | `{amount} on {date} is well above your typical {category} charge of {typical}.` |
| `possible-duplicate` | `Possible repeat: {name}` | `{name} for {amount} is recorded more than once on {date}. It may be a repeat.` |
| `recurring-price-up` | `{name} went up` | `Your {cadence} {name} charge went from {before} to {now}.` |
| `recurring-untracked` | `{name} looks recurring` | `{name} looks like a {cadence} charge of about {amount}. It is not on your Bills page.` |
| `month-forecast` | `Where this month may end` | `Your past months would put {month} between {low} and {high}, with {expected} in the middle.` |

### 5.2 `checkText`: a test for templates

1. Before filling, `title` is 1 to 60 characters and `summary` 1 to 280, with no line breaks, `<` or links.
2. Every token is known for the kind, the bold ones are in `summary`, and no stray braces remain.
3. Outside the tokens there are no digits (`\p{N}`), currency signs or `%`, no number words ("one" to "twelve", "half", "double", "triple", "twice", "dozen", "hundred", "thousand", "million", "percent"), and no advice words ("should", "must", "recommend", "invest", "guarantee").

This catches slips in templates. It is **not** a safety check for text from elsewhere: swapped figures ("spent {typical}, typical is {actual}"), "fifty dollars" and "up by a quarter" all pass. People review the templates, and a test checks each finished sentence against its known figures.

### 5.3 Evidence

Every finding carries `evidence` (label and value rows, in this order) and `method`, one sentence saying why it was flagged. Both are written by code, not by the narrator.

| Kind | Evidence rows |
|---|---|
| `bill-upcoming` | amount, due date, how often, last paid (if ever) |
| `category-high` | each baseline month's total, typical month, this month, refunded this month (if any), flagged from (typical plus margin times factor) |
| `unusual-charge` | date, note (if any), amount, typical charge, largest earlier charge, charges compared |
| `possible-duplicate` | date, note (if any), amount, times recorded |
| `recurring-price-up` | the 3 earlier charges with dates, the latest charge |
| `recurring-untracked` | the latest 3 or 4 charges with dates, how often, next expected date |
| forecast | recorded so far, dated later this month (if any), usually still to come, bills still due (if any), usual month |

"Recorded so far" is spending dated up to today, so the first two forecast rows add up to `recorded`. The forecast's `method` ends with "The real total can fall outside this range."

### 5.4 An AI version

The user has not chosen an AI service, and nothing here uses one. Adding one would need:

- a decision on provider, consent, cost and what data may leave the app
- a stronger check than `checkText`, plus a time limit and a fallback to the templates

The cheapest way to get more variety needs none of that at run time: draft extra templates once, review them by hand, and commit them.

## 6. 3D charts

### 6.1 Library: `three`

The user asked for the best open-source option. Sizes are gzipped, bundled with only what these charts need unless noted, and exclude React. They were measured with bundlejs on 2026-12-22.

| Option | Licence | Size | Fit |
|---|---|---|---|
| **`three` 0.188.0** | MIT | 138 kB | Ready-made shapes, materials and orthographic camera, with full control over cleanup. One package with no dependencies of its own. |
| `three` + `@react-three/fiber` 9.8.2 | MIT | 255 kB | Supports our React 19.3.0 (accepts 19 up to, not including, 19.4). `Canvas` pulls in most of `three`, and it adds 10 dependencies. Helps with large scenes written as components, which two bar charts are not. Its React range would also hold back a 19.4 upgrade. |
| `echarts` 6.1.0 + `echarts-gl` 2.1.0 | Apache-2.0, MIT | 387 kB (whole packages) | Ready-made 3D bars, but two packages, the largest download, and less control over theme colours and layout. |
| `ogl` 1.0.11 | Unlicense | 14 kB | Small, but we would write our own shaders. Last changed in January 2025. |

**Choice: `three` alone**, added to the client's `dependencies`. The lead installs it. Only `barScene.js` imports it, using named imports (`import { Scene } from 'three'`), so unused parts stay out of the download. A test build during review gave a separate 134 kB chunk and a 93 kB main file without `three`.

Budget: the lazy 3D chunk stays under 180 kB gzipped, and the main bundle must not contain `three`.

### 6.2 Honest comparison

- Orthographic camera, no perspective. All front faces lie on one plane, so no bar can hide another's front, and **front faces keep true length ratios** at every allowed angle.
- Front faces are unlit, in the exact token colour. Tops and sides are the same colour mixed with 35% black (side) and 25% white (top), so they read as edges and not as extra length.
- Bar depth is at most 6% of the longest bar. Three faint scale lines at a third, two thirds and the full length sit on the front plane, in the border colour.
- One linear scale from 0 to the largest value, the same as the flat chart. No minimum bar size, and a zero has no bar.
- Default view: `CategoryChart` is turned 15° and tilted 12°, `TrendChart` is turned 15° and never tilted. Turn goes to ±20° in steps of 5°. "Front view" sets both to 0, which matches the flat chart, and turning again restores the chart's own tilt.
- **Level stays level.** Turn and tilt together slant a row of bars, which would make steady income look like it is falling. So columns are never tilted, and equal months end at the same height at every angle.
- **What remains:** the visible top or end still adds a little to the outline. At the default view, a bar at 2% of the longest has an outline of 3% to 4%. Above 10% the difference is 1 to 2 points. The exact amounts stay beside every bar.

### 6.3 Layout: agreed between artist and UX

The 3D canvas is an overlay on the flat chart. It takes no layout space, so switching modes never moves the page, and the HTML labels and amounts serve both modes. There are no labels inside the canvas.

```
.chart-frame
  .chart-frame__stage        position: relative
    (flat chart list)        always there; in 3D only its bars get visibility: hidden
    .chart-frame__canvas     position: absolute, aria-hidden, over the bar area
  .chart-frame__controls     one row, min-height 2.5rem, always there in both modes
  .chart-frame__note         fallback message, only after the user asked for 3D
```

| | `CategoryChart` (rows) | `TrendChart` (columns) |
|---|---|---|
| Bar area | the `.hbar__track` column, from the first row to the last | the `.vbar-group__bars` areas, from the first month to the last |
| Bar position | centred on its row | centred on its flat bar |
| Bar thickness | 60% of the row's height, at most 18 px | the flat bar's width |
| Names and amounts | already beside each bar | month names below, amounts in a table |
| Height set by | the rows, at least 1.75rem each | `.vbar-group__bars`, now 9rem; any value from 8rem to 14rem is fine |

- `Chart3D` measures the flat bars, so UX can change sizes in `index.css` without telling the artist. It measures again when the stage is resized.
- The camera is scaled so front faces land on the flat bars' positions at any angle. The longest bar is shortened just enough for its depth to fit inside the bar area. All bars share that scale.
- For rows, turning and tilting together slants the row slightly, by at most 9% of the bar area's length, and the canvas may extend 16 px above and below.
- UX keeps 16 px free above and below the stage, puts no `overflow: hidden` or `transform` on elements between the stage and the card, and keeps the `hbar`, `vbar` and `chart-frame` class names.
- At 360 px both layouts work as today. Names are cut with "…", and only the bar area shrinks. All categories are drawn, with no limit.

### 6.4 Text, keyboard and screen readers

- The `<ul>` lists keep the same names and labels in both modes.
- `TrendChart` gains a small visible table in both modes, below the legend: Month, Income, Spending. Today its amounts exist only as screen-reader labels.
- Controls are real buttons: "3D view" (`aria-pressed`), and in 3D "Turn left", "Turn right", "Front view". Dragging sideways is an extra, and vertical swipes still scroll the page.

### 6.5 When 3D starts

The saved choice per chart is in `localStorage` as `dime-detective:3d:<id>`: `on`, `off`, or missing. Reads and writes are wrapped as in `themes.js`.

| Saved choice | What happens |
|---|---|
| `off` | Flat. Nothing is downloaded. |
| `on` | 3D if the browser has WebGL2, even with reduced motion (then without animation) or data saver |
| missing | 3D if `shouldAutoStart()` says so |

`shouldAutoStart()` in `charts3d/support.js` returns false when any of these is true:

- motion is off: the app's Motion setting, which follows `prefers-reduced-motion` unless the user chose On or Off
- `navigator.connection.saveData`, or `effectiveType` of `slow-2g`, `2g` or `3g`. Browsers without `connection` count as unknown, not slow.
- no WebGL2 context with `failIfMajorPerformanceCaveat: true`. This is tested once for both charts, and the test context is released at once.
- 3D was too slow earlier in this session (`sessionStorage` key `dime-detective:3d-slow`), unless Motion is set to On

Every browser feature is checked before use (`matchMedia`, `ResizeObserver`, `IntersectionObserver`, `requestIdleCallback`, `connection`, `WebGL2RenderingContext`), because the test environment lacks most of them. There, charts stay flat and existing tests pass unedited.

**Order of events**

1. The flat chart renders with its data.
2. When the chart is near the screen and the browser is idle (or after 200 ms where `requestIdleCallback` is missing), and the card it sits in has stopped moving, `import()` loads `Chart3D.jsx`. Pressing the button skips the wait.
3. `Chart3D` draws its first frame. Only then does it replace the flat bars.
4. The bars grow for 900 ms while the chart swings from the front to its angle, unless motion is off.

### 6.6 Fallback and cleanup

It returns to the flat chart when the download or setup fails, the graphics context is lost, or the opening animation averages over 50 ms a frame (not measured while the tab is hidden, and ignored when Motion is set to On).

- **Too slow** also sets the session key, so 3D doesn't start by itself again in that session.
- If 3D started by itself, or from a saved `on`, the fallback is silent. If the user pressed the button on this page, show "3D view isn't available here, so this chart stays flat."
- Falling back never changes the saved choice.

Drawing and cleanup:

- Frames are drawn only when something changes. Pixel ratio is capped at 2.
- Colours are read from `--color-income`, `--color-expense` and `--color-border` with `getComputedStyle`. A `MutationObserver` on `<html data-theme>` updates them.
- On unmount: cancel the frame, disconnect observers, **remove the context-lost listener first**, dispose geometry, materials and renderer, release the context, remove the canvas.
- Each run of the effect creates a **new canvas element**, because React StrictMode runs effects twice and a released context can't be reused.

## 7. Visual polish (scope only)

The UX designer decides the look.

> Replaced in December 2026 by a dark, moving 3D look: see [`depth-and-motion-walkthrough.md`](depth-and-motion-walkthrough.md). The rules on tokens and contrast below still apply, and so does the dashboard order.

- **In scope:** the dashboard's spacing, type sizes, card depth, summary cards, chart cards, Case Files cards and evidence view, empty and loading states, hover and focus states, and phone width (360 px).
- **Keep:** pages, routes, navigation, feature tiles, theme names and base palettes. Dashboard order: month totals, Case Files, the two charts, feature tiles.
- **Charts:** follow the layout agreement in section 6.3. Bar area heights and row heights are yours within its limits. Set `.hbar { min-height: 1.75rem }`.
- **Rules:** colours only through `--color-*` tokens. A new token must be defined in `:root` and in all 6 themes. Text contrast at least 4.5:1, and bars and focus outlines at least 3:1. Today's text and bar colours already meet this. `--color-primary` against cards does not in Monokai (2.6:1) or Dracula (2.6:1), so use `--color-link` for card edges and focus outlines. Motion respects `prefers-reduced-motion`. No web fonts or image downloads.

## 8. Contracts

### 8.1 API

All routes need login (`401 { "error": "Not logged in" }`) and use only `req.session.userId`.

**`GET /api/insights/findings?month=YYYY-MM`** (default: current UTC month). Returns `200`:

```json
{
  "month": "2026-11",
  "asOf": "2026-11-18",
  "history": { "state": "ready", "monthsUsed": 6, "monthsNeeded": 3 },
  "forecast": {
    "expectedCents": 102000, "lowCents": 98000, "highCents": 118000,
    "title": "Where this month may end",
    "summary": "Your past months would put November 2026 between $980.00 and $1,180.00, with $1,020.00 in the middle.",
    "confidence": { "level": "medium", "basis": "Based on 6 months" },
    "evidence": [
      { "label": "Recorded so far", "value": "$600.00" },
      { "label": "Usually still to come", "value": "$340.00" },
      { "label": "Bills still due", "value": "$80.00" },
      { "label": "Usual month", "value": "$910.00" }
    ],
    "method": "What is recorded, plus bills still due, plus what your past months usually still had to come. The real total can fall outside this range."
  },
  "findings": [{
    "id": "category-high.9f2c4e1ab03d5c77.2026-11",
    "kind": "category-high",
    "severity": "medium",
    "title": "Food is above your normal month",
    "summary": "$310.00 is recorded for Food in November 2026. A typical month is $200.00.",
    "confidence": { "level": "high", "basis": "Based on 6 months" },
    "evidence": [
      { "label": "May 2026", "value": "$200.00" },
      { "label": "June 2026", "value": "$210.00" },
      { "label": "July 2026", "value": "$190.00" },
      { "label": "August 2026", "value": "$200.00" },
      { "label": "September 2026", "value": "$205.00" },
      { "label": "October 2026", "value": "$195.00" },
      { "label": "Typical month", "value": "$200.00" },
      { "label": "This month", "value": "$310.00" },
      { "label": "Flagged from", "value": "$260.00" }
    ],
    "method": "Flagged because this month reached $260.00, which is well above your usual range.",
    "dismissible": true,
    "feedback": null,
    "relatedClue": "spending-jump"
  }],
  "feedbackCount": 1
}
```

- `forecast` may be `null` and `findings` may be `[]`. `severity` is `medium` or `low`. `confidence.level` is `certain`, `high`, `medium` or `low`.
- `feedback` is `"useful"` when this exact finding is marked useful, otherwise `null`. `feedbackCount` is the user's number of live entries of both kinds.
- `relatedClue` is `"spending-jump"` when a `category-high` or `unusual-charge` finding is about the category that rule names, otherwise `null`. Build `findJump`'s input in the same order as `getSummary` (largest first, then name), because it takes the first of equal increases.
- `400 { "error": "month must be YYYY-MM" }` for a bad month.

**`POST /api/insights/feedback`**, body `{ "findingId": "...", "verdict": "useful" | "dismiss" }`. Sending it again replaces the verdict and restarts the 180 days. Returns `200`:

```json
{ "feedback": { "findingId": "category-high.9f2c4e1ab03d5c77.2026-11", "verdict": "dismiss" }, "feedbackCount": 2 }
```

- `400 { "error": "findingId is not valid" }`, including a value that isn't a string
- `400 { "error": "verdict must be 'useful' or 'dismiss'" }`

The server doesn't check that the finding exists right now. An unknown but well-formed id only takes up one of that user's entries.

**`DELETE /api/insights/feedback/:findingId`** (take back) returns `200 { "feedbackCount": 1 }`, even if there was nothing to delete. A malformed id returns `400` as above.

**`DELETE /api/insights/feedback`** (Start fresh) returns `204`.

### 8.2 Server modules

```js
// services/caseFiles/index.js: section 3.8, ids, response
getFindings(userId, query, { today = utcToday(), narrator } = {})
// services/caseFiles/history.js
loadHistory(userId, month, today)        // the only file here that reads transactions, goals and bills
buildHistory({ month, today, transactions, goals, bills })   // pure, plain objects in
// services/caseFiles/stats.js
median(values), mad(values), spread(values, floor), near(a, b), confidence(kind, count, noisy)
// services/caseFiles/detectors/{billUpcoming,categoryHigh,unusualCharge,possibleDuplicate,recurring}.js
detect(history)
// -> [{ kind, parts, instance, severity, dismissible, excess, margin, values, evidence, method, confidence }]
//    margin is 0 for kinds without one. evidence and method may be functions of factor.
// services/caseFiles/forecast.js
forecast(history)                        // -> object or null
// services/caseFiles/narrator.js
templateNarrator, tell({ kind, values }, narrator), checkText(kind, text)
// services/caseFiles/feedback.js
findingId(userId, kind, parts, instance)
readFeedback(userId, today)              // -> { count, isDismissed(id), isUseful(id), factorFor(kind, subject), isUsefulSubject(kind, subject) }
saveFeedback(userId, body), removeFeedback(userId, findingId), clearFeedback(userId)
```

`today` is a `YYYY-MM-DD` string everywhere. `rules/spendingJump.js` exports its search as `findJump({ summary, previous })`, which returns `{ category, now, was, increase }` or `null`. Its `check` output doesn't change.

### 8.3 Client components

| Component | Props and behaviour |
|---|---|
| `CaseFilesPanel` | `{ month }`, as today. Keeps requesting exactly `/insights?month=`. Once clues have loaded, renders `<CaseFindings>` below them. The empty text becomes "No open cases from the four checks." |
| `CaseFindings` | `{ month }`. Loads `/insights/findings?month=` with `useApiData`. Shows `LoadNotice`, the history state and a short list: the forecast and the first 3 findings that aren't dismissed, one line each. A finding that isn't `dismissible` is always listed. "Show details and N more" (`aria-expanded`) swaps in the full forecast, every card and "Start fresh". Without anything to open, there is no such button and "Start fresh" shows by itself. Treats a response without `findings` as nothing to show, because existing test doubles answer every `/api/insights*` URL with clues. |
| `CaseFindingCard` | `{ finding, dismissed, busy, error, onFeedback }`, described below. |
| `ChartFrame` | `{ id, spec, children }`. `id` is `category` or `trend`. `children` is the flat chart. Owns the 3D button, view angles, loading, message and saved choice. |
| `Chart3D` | `{ spec, stageRef, view, onViewChange, animate, onReady, onFail }`. Default export of the lazy file. `view` is `{ turn, tilt }` in degrees. `onFail(reason)` gets `'setup'`, `'lost'` or `'slow'`. |

**Feedback in the client**

- `onFeedback(verdict)` gets `'useful'`, `'dismiss'` or `null`. `null` means take back, and sends `DELETE`.
- "Useful" has `aria-pressed={finding.feedback === 'useful'}`. Pressing it when pressed calls `onFeedback(null)`.
- After Dismiss, the card becomes "Dismissed: <title>" with an "Undo" button that calls `onFeedback(null)`, and focus moves to it. After Undo, the card returns with nothing marked, and focus moves to Dismiss. Nothing else moves until the page reloads.
- Buttons are disabled while `busy`. A failed request keeps the card as it was and shows the error on it.
- Every answer updates `feedbackCount` in the page. "Start fresh" shows when it is above 0. It sends `DELETE`, sets the count to 0 and calls `retry()`.
- Without `dismissible` there is no Dismiss button. With `relatedClue`, the card says "Also listed above as Biggest spending jump". Evidence sits in a native `<details>` labelled "Why this was flagged".

**3D**

```js
// Built by CategoryChart and TrendChart. ids match data-bar-id on the flat bars.
spec = { orientation: 'rows' | 'columns', max: 300000,
         bars: [{ id: '2026-11:income', value: 300000, tone: 'income' }, { id: '2026-11:expense', value: 125000, tone: 'expense' }] }

// Measured by Chart3D from the flat chart, in CSS pixels from the canvas's top left.
layout = { width, height, plot: { left, top, width, height },
           slots: [{ id, center, thickness }] }   // center is y for rows, x for columns

// client/src/charts3d/barScene.js, the only file that imports three
createBarScene(host, spec, { colors: { income, expense, border }, layout, view, onLost })
// -> { setLayout(layout), setColors(colors), setView({ turn, tilt }), render(),
//      animateIn(),   // -> Promise of the average frame time in ms, or null if it couldn't be measured
//      dispose() }    // safe to call twice, and ends a running animateIn with null
```

- `createBarScene` throws if setup fails. `Chart3D` catches it and calls `onFail('setup')`. A changed `spec` means dispose and create again.
- `barScene` runs the animation and measures it. `Chart3D` compares the result with 50 ms. `ChartFrame` decides what to show.
- Category bars use the tone `expense`, as today.

**Class names** the developer writes and UX styles: `findings`, `findings__heading`, `findings__state`, `findings__reset`, `forecast`, `finding`, `finding--medium`, `finding--low`, `finding__head`, `finding__title`, `finding__confidence`, `finding__summary`, `finding__evidence`, `finding__method`, `finding__related`, `finding__actions`, `finding--dismissed`. Existing `case*`, `badge` and `btn` classes are reused. The artist writes and styles the `chart-frame*` classes and `trend-table`.

## 9. Who owns which file

One owner per file. Anyone else asks the owner through the lead.

| Owner | Files |
|---|---|
| Developer | `server/src/services/caseFiles/**`, `server/src/models/InsightFeedback.js`, `server/src/controllers/insights.js`, `server/src/routes/insights.js`, `server/src/services/insights/rules/spendingJump.js`, `client/src/components/{CaseFilesPanel,CaseFindings,CaseFindingCard}.jsx`, `docs/API.md`, `docs/data-model.md`, `docs/case-files-studio-walkthrough.md` (new) |
| UX | `client/src/index.css`, `client/src/styles/themes.css`, `client/src/styles/case-studio.css` (new), `client/src/pages/DashboardPage.jsx`, `client/src/main.jsx` (only to import the new stylesheet) |
| Artist | `client/src/components/{CategoryChart,TrendChart,ChartFrame}.jsx`, `client/src/charts3d/**`, `client/src/styles/charts3d.css` (new, imported by `ChartFrame`) |
| Tester | all `*.test.js` and `*.test.jsx`, `server/tests/**`, `server/scripts/demo.js`, `server/scripts/demoData.js`, `client/vite.demo.config.js`, `client/scripts/check-chunks.js`, `.github/workflows/ci.yml` |
| Lead | every `package.json`, `package-lock.json`, `README.md`, `docs/ROADMAP.md`, this plan |

- `CaseFilesPanel.jsx`: the developer owns the markup. UX changes its look only through CSS.
- `DashboardPage.jsx`: the props of `CategoryChart`, `TrendChart` and `CaseFilesPanel` don't change, so UX can edit it without waiting for anyone.
- `index.css`: UX only. The artist leaves the existing `hbar` and `vbar` rules alone and overrides them in `charts3d.css` inside `.chart-frame--3d`.
- Developer and artist check their own work with throwaway scripts outside the repo. The tester writes the tests from this plan, not from the code.

**Order:** the lead installs `three`. All four then start in parallel. The tester does the demo first, because the others need it. UX can use a hard-coded copy of the JSON in 8.1 until the route works. Last, the tester runs everything and the developer writes the walkthrough.

### Demo

- `server/scripts/demo.js` starts `mongodb-memory-server`, seeds it from `demoData.js`, and runs `createApp` on `127.0.0.1:5055` with a random session secret. It never imports `config/env.js`, never reads `.env`, and stops if the connected host isn't `127.0.0.1`.
- `client/vite.demo.config.js` merges the normal config, but uses `127.0.0.1:5273` with `strictPort` and sends `/api` to 5055. The normal config is unchanged.
- Open `http://127.0.0.1:5273`, not `localhost`. Browsers share cookies across ports, so `localhost` could log someone out of their normal dev session.
- `demoData.js` exports `demoData(today)`: made-up transactions, goals and bills, with no transaction dated after `today`. There are three accounts: 8 months of history that triggers every kind of finding, one month only, and empty. Their logins are printed at start.
- Early in a month, all of this month's demo charges fall on the few days so far, even all on the 1st. On the last day of a month the forecast is `null` by design, so for a class demo pick another day.
- `demo.js --check` doesn't start a server. For each of 2026-12-01, 2026-12-15, 2027-01-31 and 2027-02-28 it seeds an empty in-memory database, calls `getFindings` with that `today`, and fails unless the full account has every kind and the empty one has none. The forecast must be present on the first two dates and `null` on the last two.

```sh
node server/scripts/demo.js
cd client && npx vite --config vite.demo.config.js
```

## 10. Tests and CI

All data is made up. Pure functions are tested with plain objects and a fixed `today`. Route tests use the in-memory database.

| Area | Must cover |
|---|---|
| Statistics | odd and even counts, identical values, the worked examples above, one cent below each limit |
| History | a gap month, a month with 2 transactions, starting on day 3 and day 4, year boundary, capitals ("Café", "CAFÉ"), a category with two inner spaces matching the dashboard, goal transfers in and out, refund after 60 and 61 days, partial refund, the 5,000 limit |
| `category-high`, `unusual-charge` | firing and silent, minimum history minus one, partial month, a refunded spike, bill paid twice in one month, a charge dated later this month |
| `possible-duplicate` | two $15.49 charges, two $2.50 fares, $10.00 and $9.99, empty note at $50.00 and $49.99, an earlier repeat, a refunded copy, two bill payments in one day, three copies |
| Recurring | $100 to $108 flagged once and quiet in month 2, amounts varying by 5%, adapting after 3 charges, a skipped month, a same-day copy inside a series, a weekly shop without a note, a series on the 31st through February, a series already on Bills |
| Final list | dismissing an explaining charge doesn't bring up `category-high`; one cut only by the cap does; "useful" lets in a finding at 0.8; caps; order |
| Forecast | the scenarios below, past and future month `null`, weekly bill with several dates left, bill overdue from last month, `high − low` just over `expected` |
| Feedback | each `factor` value, dismiss hides only that finding, a bill at 3 days and at 2 days, expiry, trimming at 500, same request twice at once, take back, start fresh, `feedbackCount` in every answer, ids differ between users |
| Never hidden | all four rules still returned after feedback on everything |
| Isolation | user B's transactions, goals, bills and feedback never change user A's response, and B can't take back or clear A's feedback |
| Wording | `checkText` finds nothing wrong in any template and catches digits, number words, unknown and missing tokens; each finished sentence has the right figure in the right place; empty and 200-character notes; a category named `{actual}` |
| Existing | `insights.test.js` and `insights.rules.test.js` pass **unedited** |
| Client | states in 3.9, evidence by keyboard, useful on and off, dismiss, undo and focus, "Start fresh" appearing right after the first answer, request failure, findings failing while clues still show |
| Charts | flat output unchanged, amounts visible in both modes, each row of the saved-choice table, each reason in `shouldAutoStart`, flat until `onReady`, silent and shown fallback, failed download, lost context, too slow remembered for the session, theme change, `dispose` on unmount and in StrictMode without `onFail`. `barScene` is mocked, because jsdom has no WebGL. |
| Themes | each `--color-*` token exists in all 6 themes; text and bar contrast |

### Forecast scenarios

Six baseline months. Each month has $100 of Food on the 5th, 12th, 19th and 26th, and rent of $1,500 as described. The first nine come from the review. All were run against a throwaway version of section 3.6 and gave these results.

| # | Scenario | Viewed on | Expected |
|---|---|---|---|
| 1 | Rent on the last day of the month, no bill, already recorded | Nov 30 | `null` |
| 1b | Same, rent not recorded yet, all Food recorded | Nov 29 | $1,900 |
| 2 | Same as 1 in February | Feb 28 | `null` |
| 2b | Same as 1b in February | Feb 27 | $1,900 |
| 3 | Rent paid through the app on the 28th. Bill renamed to "Apartment" and still due the 28th | Nov 20 | $1,900 |
| 4 | Same history, bill deleted after moving out | Nov 20 | $400 |
| 5 | Rent typed by hand on the 1st. "Rent" bill due the 1st not marked paid | Nov 20 | $1,900 |
| 6 | Rent typed by hand on the 28th, entered ahead this month, and a "Rent" bill due the 28th | Nov 20 | $1,900 |
| 7 | Rent typed by hand on the 5th, this month on the 3rd | Nov 4 | $1,900 |
| 8 | No rent. A one-off $1,500 trip dated the 25th | Nov 6 | $1,900 |
| 9 | No rent. $50 of fuel in "Gas" on the 3rd, 10th, 17th and 24th, and a $40 bill named "Gas" due the 20th | Nov 11 | $640 |
| 10 | Rent typed by hand before, paid through a "Rent" bill on the 1st of this month | Nov 20 | $1,900 |
| 11 | Rent typed by hand on the 28th, plus a bill of the same amount named "Apartment" due the 28th | Nov 20 | `null` |
| 12 | Rent typed by hand on the 1st, nothing this month | Nov 20 | `null` |
| 13 | Rent in "Home" with the note "rent" on the 5th, this month on the 3rd. $30 of other "Home" spending on the 2nd, 9th, 16th and 23rd | Nov 4 | $2,020 |

"Viewed on" also means Food and other charges are recorded only up to that day, unless the scenario says otherwise.

**By hand, in the demo:** both charts in 3D in all 6 themes, at 360 px and desktop width, front faces lining up with labels at every angle, with 20 on/off switches and no "too many WebGL contexts" warning.

**CI:** keep the one job and its steps. Add:

- `permissions: contents: read` and `timeout-minutes: 15`
- after the build, `node client/scripts/check-chunks.js`: fails if the first-load JavaScript contains the 3D library or the 3D chunk is over 180 kB gzipped, and prints both sizes
- `node server/scripts/demo.js --check`

No browser test tool is added.

## 11. Risks

| Risk | What we do |
|---|---|
| Thresholds are chosen, not tuned on real use | Constants at the top of each file, evidence always shown, feedback adjusts them. The walkthrough says so. In simulation, ordinary months gave a false `category-high` 5% to 11% of the time. |
| The forecast misses or is wrong | Quiet cases, a range, cautious wording. The range is not a promise. |
| Someone types "Bills" expenses without using the Bills page | They count once recorded but are never predicted, so the forecast can be too low |
| A large regular charge without a note, in a category with more than 3 charges a month | If it comes early this month, the forecast counts it twice. If it comes late, it can be missed. A note such as "rent" avoids both. |
| A bill due on the 1st, paid by hand on the last day of the month before | It still counts as due |
| A monthly bill paid by hand 15 or more days early | It still counts as due |
| One very large purchase | `unusual-charge` then ignores smaller large ones in that category until it leaves the 12-month window |
| Real recurring charges that vary by more than 2% | Not reported. We accept a miss over a false alarm. |
| Free-text notes vary ("Netflix", "netflix.com") | They count as different series and may be missed |
| Bill renamed or deleted | Its old payments may show up as a recurring charge that is not on the Bills page |
| Goals have no history | Same behaviour as the dashboard: today's goals apply to past months |
| Browser and UTC month differ for a few hours | The forecast is `null` until they agree. Nothing else breaks. |
| Heavier dashboard | One extra request, after the clues load, with at most 5,000 transactions read through the existing `{ userId, date, createdAt }` index |
| Most visitors download about 135 kB more for 3D | Only after the page is usable, once per browser cache, and not on slow or data-saving connections. Size checked in CI. |
| Four people in one folder | The ownership table, and new files instead of shared ones |

**Left out on purpose:** an AI service, notifications or email, bank import, machine-learning models, background jobs, "you spent less" findings, income forecasts, automatic creation of bills, 3D on other pages, new pages or routes in the client, and changes to the four rules.

## 12. Acceptance checks

1. `GET /api/insights` returns the same body as before, and its two test files pass unedited.
2. `demo.js --check` passes: every finding kind appears, each with evidence and a confidence level. The empty account shows no findings and no errors.
3. Category and month totals in findings match the dashboard to the cent.
4. After dismissing everything possible, overdue bills, over-limit budgets and bills due within 2 days are still shown.
5. Every template passes `checkText`, and every finished sentence shows the right figures in the right places.
6. A second user's data and feedback never affect the first user's.
7. The feedback collection holds only the fields in section 4.
8. 3D code is never requested before the chart's first render, and never when 3D is off or unsuitable. With WebGL off, both charts work flat with amounts visible.
9. Switching between flat and 3D moves nothing else on the page.
10. Both charts and all finding actions work by keyboard alone, and all 6 themes stay readable.
11. All forecast scenarios in section 10 give the listed result.
12. `npm run lint`, `npm test` and `npm run build` pass from the root, with the 225 server and 122 client tests from before still included. The demo runs without `server/.env`.
