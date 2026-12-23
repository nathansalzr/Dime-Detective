import { useRef, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { useApiData } from '../hooks/useApiData.js';
import { formatCents } from '../lib/format.js';
import CaseFindingCard, { CONFIDENCE_LABEL, Confidence, Evidence, SEVERITY_LABEL } from './CaseFindingCard.jsx';
import LoadNotice from './LoadNotice.jsx';

// How many findings the short list shows. The server sends the most serious first.
const BRIEF_MAX = 3;

const describeFailure = (err) =>
  err instanceof ApiError && err.status < 500 ? err.message : 'Could not save that. Please try again.';

function historyText({ state, monthsUsed, monthsNeeded }, count) {
  if (state === 'none') return 'Add transactions and Case Files will start learning what is normal for you.';
  if (state === 'learning') return `Still learning your habits: ${monthsUsed} of ${monthsNeeded} full months so far.`;
  return count === 0 ? 'Nothing stands out against your own history.' : null;
}

// Case Files Studio: this month compared with the user's own history, below the four
// checks. It starts as a short list and says how many findings it leaves out; "Show
// details" swaps in the full cards with evidence, Useful and Dismiss. It loads on its own,
// so if it fails the clues above still show. Every figure and sentence comes from the
// server (GET /api/insights/findings).
export default function CaseFindings({ month }) {
  const state = useApiData(`/insights/findings?month=${month}`);
  const headingRef = useRef(null);
  const [open, setOpen] = useState(false);
  // The user's answers since the page loaded, on top of what the server sent. The list is
  // not loaded again after an answer, so cards don't move while someone is reading.
  const [answers, setAnswers] = useState({}); // finding id -> 'useful', 'dismiss' or null
  const [busy, setBusy] = useState({}); // finding id -> true while saving
  const [errors, setErrors] = useState({}); // finding id -> message
  const [savedCount, setSavedCount] = useState(null); // null until an answer changes it
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  const { data } = state;
  if (data && !data.findings) return null;

  async function sendFeedback(id, verdict) {
    setBusy((all) => ({ ...all, [id]: true }));
    setErrors((all) => ({ ...all, [id]: '' }));
    try {
      const result =
        verdict === null
          ? await api.delete(`/insights/feedback/${encodeURIComponent(id)}`)
          : await api.post('/insights/feedback', { findingId: id, verdict });
      setAnswers((all) => ({ ...all, [id]: verdict }));
      setSavedCount(result.feedbackCount);
    } catch (err) {
      setErrors((all) => ({ ...all, [id]: describeFailure(err) }));
    } finally {
      setBusy((all) => ({ ...all, [id]: false }));
    }
  }

  async function startFresh() {
    setResetting(true);
    setResetError('');
    try {
      await api.delete('/insights/feedback');
      // the loaded findings can still say "useful", so clear those marks too
      setAnswers(Object.fromEntries(data.findings.map((finding) => [finding.id, null])));
      setErrors({});
      setSavedCount(0);
      headingRef.current?.focus(); // the button is about to disappear
      state.retry();
    } catch (err) {
      setResetError(describeFailure(err));
    } finally {
      setResetting(false);
    }
  }

  const message = data && historyText(data.history, data.findings.length);
  const feedbackCount = savedCount ?? data?.feedbackCount ?? 0;
  const saving = Object.values(busy).some(Boolean);

  const verdictOf = (finding) => (finding.id in answers ? answers[finding.id] : finding.feedback);
  const active = (data?.findings ?? []).filter((finding) => verdictOf(finding) !== 'dismiss');
  // what can't be dismissed (a bill due in the next days) is never left out either
  const brief = active.filter((finding, i) => i < BRIEF_MAX || !finding.dismissible);
  const left = active.length - brief.length;
  const hasDetails = Boolean(data?.forecast) || data?.findings.length > 0;

  return (
    <section className="findings" aria-labelledby="findings-heading">
      <div className="findings__head">
        <h3 className="findings__heading" id="findings-heading" ref={headingRef} tabIndex={-1}>
          Compared with your own history
        </h3>
        {/* before the list, so it stays put when the list below it grows */}
        {hasDetails && (
          <button type="button" className="btn btn--ghost btn--small" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Show less' : left > 0 ? `Show details and ${left} more` : 'Show details'}
          </button>
        )}
      </div>
      {(!data || state.error) && <LoadNotice {...state} />}
      {message && <p className="findings__state">{message}</p>}
      {hasDetails && !open && <Brief forecast={data.forecast} findings={brief} />}
      {open && data?.forecast && <Forecast forecast={data.forecast} />}
      {open && data?.findings.length > 0 && (
        <ul aria-label="Findings">
          {data.findings.map((finding) => {
            const verdict = verdictOf(finding);
            return (
              <CaseFindingCard
                key={finding.id}
                finding={{ ...finding, feedback: verdict === 'useful' ? 'useful' : null }}
                dismissed={verdict === 'dismiss'}
                busy={resetting || Boolean(busy[finding.id])}
                error={errors[finding.id]}
                onFeedback={(next) => sendFeedback(finding.id, next)}
              />
            );
          })}
        </ul>
      )}
      {resetError && (
        <p className="error-text" role="alert">
          {resetError}
        </p>
      )}
      {feedbackCount > 0 && (open || !hasDetails) && (
        <button
          type="button"
          className="btn btn--ghost btn--small findings__reset"
          onClick={startFresh}
          disabled={resetting || saving}
          title="Clears every Useful and Dismiss answer"
        >
          Start fresh
        </button>
      )}
    </section>
  );
}

// One line each, laid out like the clues above. The forecast's confidence always shows; a
// finding only says when it is an early sign.
function Brief({ forecast, findings }) {
  if (!forecast && findings.length === 0) return <p className="findings__state">You dismissed everything here.</p>;
  return (
    <ul className="case-list" aria-label="Findings in brief">
      {forecast && (
        <li className="case case--forecast">
          <div className="case__head">
            <span className="case__title">{forecast.title}</span>
          </div>
          <p className="case__reason">
            {formatCents(forecast.lowCents)} to {formatCents(forecast.highCents)} · {CONFIDENCE_LABEL[forecast.confidence.level]}
          </p>
        </li>
      )}
      {findings.map((finding) => (
        <li key={finding.id} className={`case case--${finding.severity}`}>
          <div className="case__head">
            <span className="case__title">{finding.title}</span>
            <span className={`badge case__severity case__severity--${finding.severity}`}>{SEVERITY_LABEL[finding.severity]}</span>
          </div>
          <p className="case__reason">
            {finding.summary}
            {finding.confidence.level === 'low' && ` · ${CONFIDENCE_LABEL.low}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Forecast({ forecast }) {
  return (
    <div className="forecast">
      <h4 className="finding__title">{forecast.title}</h4>
      <Confidence {...forecast.confidence} />
      <p className="finding__summary">{forecast.summary}</p>
      <Evidence label="How this was worked out" rows={forecast.evidence} method={forecast.method} />
    </div>
  );
}
