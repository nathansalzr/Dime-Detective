import { useEffect, useId, useRef } from 'react';

export const SEVERITY_LABEL = { medium: 'Medium', low: 'Low' };
export const CONFIDENCE_LABEL = { certain: 'Certain', high: 'High confidence', medium: 'Medium confidence', low: 'Early sign' };

export function Confidence({ level, basis }) {
  return (
    <p className="finding__confidence">
      {CONFIDENCE_LABEL[level]} · {basis}
    </p>
  );
}

// The figures behind a finding or the forecast. A native <details>, so it opens by
// keyboard and screen readers announce it without extra code.
export function Evidence({ label, rows, method }) {
  return (
    <details className="finding__evidence">
      <summary>{label}</summary>
      <dl>
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="finding__method">{method}</p>
    </details>
  );
}

// One Case Files finding with its evidence, "Useful" and "Dismiss". onFeedback gets
// 'useful', 'dismiss', or null to take the answer back. A dismissed card stays in its
// place as one line with Undo, so nothing else on the page moves.
export default function CaseFindingCard({ finding, dismissed, busy, error, onFeedback }) {
  const titleId = useId();
  const undoRef = useRef(null);
  const dismissRef = useRef(null);
  const pressed = useRef(null); // the button waiting for an answer
  const wasDismissed = useRef(dismissed);

  // The pressed button is replaced when a card is dismissed or comes back, and browsers
  // drop focus from a button that gets disabled. Both would send keyboard users back to
  // the top of the page.
  useEffect(() => {
    if (wasDismissed.current !== dismissed) {
      wasDismissed.current = dismissed;
      // only after a press on this card, not when "Start fresh" brings every card back
      if (pressed.current) (dismissed ? undoRef : dismissRef).current?.focus();
      pressed.current = null;
    } else if (!busy && pressed.current) {
      if (document.activeElement === document.body) pressed.current.focus();
      pressed.current = null;
    }
  }, [dismissed, busy]);

  function answer(event, verdict) {
    pressed.current = event.currentTarget;
    onFeedback(verdict);
  }

  const problem = error && (
    <p className="error-text" role="alert">
      {error}
    </p>
  );

  if (dismissed) {
    return (
      <li className="finding finding--dismissed">
        <span className="finding__title" id={titleId}>
          Dismissed: {finding.title}
        </span>
        <div className="finding__actions">
          <button
            type="button"
            className="btn btn--ghost btn--small"
            ref={undoRef}
            onClick={(event) => answer(event, null)}
            disabled={busy}
            aria-describedby={titleId}
          >
            Undo
          </button>
        </div>
        {problem}
      </li>
    );
  }

  const useful = finding.feedback === 'useful';
  return (
    <li className={`finding finding--${finding.severity}`}>
      <div className="finding__head">
        <h4 className="finding__title" id={titleId}>
          {finding.title}
        </h4>
        <span className={`badge case__severity case__severity--${finding.severity}`}>{SEVERITY_LABEL[finding.severity]}</span>
      </div>
      <Confidence {...finding.confidence} />
      <p className="finding__summary">{finding.summary}</p>
      {finding.relatedClue === 'spending-jump' && <p className="finding__related">Also listed above as Biggest spending jump</p>}
      <Evidence label="Why this was flagged" rows={finding.evidence} method={finding.method} />
      <div className="finding__actions">
        <button
          type="button"
          className="btn btn--ghost btn--small"
          onClick={(event) => answer(event, useful ? null : 'useful')}
          disabled={busy}
          aria-pressed={useful}
          aria-describedby={titleId}
        >
          Useful
        </button>
        {finding.dismissible && (
          <button
            type="button"
            className="btn btn--ghost btn--small"
            ref={dismissRef}
            onClick={(event) => answer(event, 'dismiss')}
            disabled={busy}
            aria-describedby={titleId}
          >
            Dismiss
          </button>
        )}
      </div>
      {problem}
    </li>
  );
}
