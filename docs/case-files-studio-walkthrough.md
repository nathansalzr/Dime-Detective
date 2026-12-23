# Case Files Studio walkthrough: findings from your own history

What we built for the findings part of Case Files Studio, which files belong to which part, what each piece does, and why. The full design, including the 3D charts, is in [`case-files-studio-plan.md`](case-files-studio-plan.md). The look is in [`depth-and-motion-walkthrough.md`](depth-and-motion-walkthrough.md).

US-9 checks the month against fixed rules ("over budget", "past due"). Findings add a second question: **is this month normal for you?**

## What it does

- The Case Files panel sits between the month totals and the charts. Below the four clues it shows **findings**, first as a short list: the forecast and the top three on a line each, and a button that says how many more there are.
- **Show details** opens every finding in place, with its confidence level, "Why this was flagged" with the evidence, and the answer buttons.

| Finding | Example |
|---|---|
| Bill due soon | "Internet ($60.00) is due Dec 28, 2026." |
| Possible repeat | "Movie tickets for $31.50 is recorded more than once on Dec 4, 2026. It may be a repeat." |
| Unusually large charge | "$389.00 on Dec 6, 2026 is well above your typical Shopping charge of $34.53." |
| Category above normal | "$285.85 is recorded for Eating Out in December 2026. A typical month is $129.73." |
| Recurring charge went up | "Your monthly StreamBox charge went from $15.99 to $18.99." |
| Recurring charge not on Bills | "City Gym looks like a monthly charge of about $35.00. It is not on your Bills page." |

- A **forecast** says where the month may end, as a range.
- **Useful** and **Dismiss** adjust what is shown later. **Undo** takes one answer back, and **Start fresh** deletes them all.
- A new account sees "Add transactions and Case Files will start learning what is normal for you", then "Still learning your habits: 1 of 3 full months so far."

```
GET /api/insights/findings?month=2026-12 ──► requireAuth ─► getFindings
  ├─ loadHistory      transactions (12 months + this one), goals, bills
  ├─ detectors        five files, each returns candidates with their figures
  ├─ readFeedback     what this user marked Useful or Dismiss
  ├─ choose           apply feedback, drop repeats of the same money, cap, sort
  ├─ forecast         or null when the data is unclear
  └─ tell             fill the figures into fixed sentences
```

## Files

| Part | Files | What's in them |
|---|---|---|
| History | `server/src/services/caseFiles/history.js`, `dates.js` | One query per collection, then pure cleaning: goal money, refunds, full months, bill payments |
| Statistics | `caseFiles/stats.js`, `thresholds.js` | `median`, `mad`, `spread`, `near`, `confidence`, and how feedback moves a limit |
| Detectors | `caseFiles/detectors/*.js` | `billUpcoming`, `categoryHigh`, `unusualCharge`, `possibleDuplicate`, `recurring`: each exports `detect(history)` |
| Forecast | `caseFiles/forecast.js` | Replays past months, or returns `null` |
| Wording | `caseFiles/narrator.js` | The sentence templates, `tell`, and `checkText` for the tests |
| Feedback | `caseFiles/feedback.js`, `server/src/models/InsightFeedback.js` | Finding ids, saving, taking back, clearing, the 0.8 / 1 / 1.5 / 2 factor |
| Final list | `caseFiles/index.js` | `getFindings` |
| Routes | `server/src/controllers/insights.js`, `server/src/routes/insights.js` | `GET /findings`, `POST` and `DELETE /feedback`, all behind `requireAuth` |
| Shared rule | `server/src/services/insights/rules/spendingJump.js` | Its search is now exported as `findJump`; what it reports is unchanged |
| Client | `client/src/components/CaseFilesPanel.jsx`, `CaseFindings.jsx`, `CaseFindingCard.jsx` | The panel, the findings list with its answers, and one card |
| Tests | `server/tests/caseFiles.*.test.js`, `client/src/components/CaseFindings.test.jsx` | One server file per part, and the panel states, answers and focus |

## How "normal" is worked out

- **Medians, not averages.** Six Food months of $200, $210, $190, $200, $205 and $195 have a median of $200. One $900 month would barely move it.
- **The usual spread sets the limit.** A category must be above typical by three times its usual spread and by at least $25. In the example the limit is $260.00, so $259.99 is not flagged.
- **Only full months count.** A month with fewer than 3 transactions is a gap, not a month of zero spending. A first month that starts after day 3 is left out.
- **Money that came back is not a spike.** A refund of exactly the same amount within 60 days cancels the charge.

## Design decisions (and why)

- **A separate route.** `GET /api/insights` is unchanged. If the new code fails, the four rules still load.
- **Feedback can't hide what matters.** The four rules, bills due within 2 days, the forecast and all totals ignore it.
- **One finding per problem.** When one large charge explains why a category is high, only the charge is shown. This is decided before feedback, so dismissing the charge doesn't bring up the same money as a new finding.
- **Every figure comes from code.** The sentences are templates in the repo, and the evidence sits beside them. No AI service is used, and no financial data leaves the app.
- **Quiet when unsure.** The forecast is `null` if, for example, a usual large payment hasn't appeared and may have stopped, or may be the same money as a bill under another name. It is also `null` when nothing is left to come, because a range with no width says nothing.
- **A payment typed by hand settles its bill.** Typing it doesn't move the bill's due date, so the forecast matches the two. The payment can be late by any number of days, or early by up to half a cycle. When the note is the bill's name the amount can differ, as with an electric bill, but payments must add up to half the bill before it counts as paid.
- **Small charges don't stand in for a large one.** In a category with few charges, the usual number of charges is only enough once at least half the usual amount is recorded. Otherwise the rest is still expected.
- **A repeat that was refunded is not a habit.** Only repeats the user kept stop later ones from being flagged.
- **Short first, nothing lost.** The panel is above the charts, so it starts with one line per item. The four clues and any bill due within 2 days are never left out of the short list.
- **Cards don't move after an answer.** A dismissed card becomes one line with Undo in the same place, and keyboard focus goes to Undo. The list is only loaded again on "Start fresh" or a page reload.

## Security and privacy

- Every query is scoped by `req.session.userId`, including saving and deleting feedback.
- `month`, `findingId` and `verdict` are checked before any query. A `findingId` that isn't a string is a `400`.
- `InsightFeedback` stores an id, a verdict and dates. The id holds a hash instead of the category or note. That isn't encryption: someone with the database could guess short words and check them.
- Answers expire after 180 days, and a user keeps about 500 at most.

## Limits to know about

- The thresholds were chosen, not tuned on real use. They are constants at the top of each file. In simulation, ordinary months gave a false "above your normal month" 5% to 11% of the time.
- The forecast range is not a promise. On invented data the real total fell inside it only 40% to 80% of the time.
- Expenses typed into "Bills" without using the Bills page are never predicted, so the forecast can be too low.
- In a category with more than 3 charges a month, a large payment without its own note that comes early can be counted twice, and one that is late can be missed. A note such as "rent" avoids both.
- Notes are matched as typed. "Netflix" and "netflix.com" are two different series.
- If a bill is renamed or deleted, its old payments may show up as a recurring charge that isn't on the Bills page.
- Goals have no history, so today's goals apply to past months, as on the dashboard.

## Try it

```sh
node server/scripts/demo.js
cd client && npx vite --config vite.demo.config.js
```

Open `http://127.0.0.1:5273` and log in with an account the first command prints. The full one shows every kind of finding.
