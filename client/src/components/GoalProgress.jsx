import { formatCents, goalPercent } from '../lib/format.js';

// Progress toward one savings goal, drawn like a budget's bar on the Budgets page:
// "$saved of $target", a filled bar, and a line under it saying how much is left.
// Used on the Savings Goals page and next to the contribution form on Transactions.
export default function GoalProgress({ goal }) {
  const percent = goalPercent(goal.savedCents, goal.targetCents);
  const reached = goal.savedCents >= goal.targetCents;

  return (
    <div className={`goal-progress${reached ? ' goal-progress--reached' : ''}`}>
      <div className="goal-progress__head">
        <span className="goal-progress__percent">{percent}%</span>
        <span className="goal-progress__figures">
          {formatCents(goal.savedCents)} of {formatCents(goal.targetCents)}
        </span>
      </div>

      <div
        className="goal-bar"
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="goal-bar__fill" style={{ width: `${percent}%` }} />
      </div>

      <p className="goal-progress__status">
        {reached ? 'Goal reached 🎉' : `${formatCents(goal.targetCents - goal.savedCents)} to go`}
      </p>
    </div>
  );
}
