import { useApiData } from '../hooks/useApiData.js';
import CaseFindings from './CaseFindings.jsx';
import LoadNotice from './LoadNotice.jsx';

const SEVERITY_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };

// US-9 AC3: the Case Files panel on the dashboard. Each clue comes from one rule on the
// server (GET /api/insights) and carries its own reason (AC2), so the panel only shows
// them. Severity is written as a word, not just a color. Loads, fails and retries on
// its own like the other dashboard parts (T38).
// The panel sits above the charts, so it is kept short: clues take a line each and are
// always all shown, and the findings below them start as a short list (CaseFindings).
// The findings load separately, after the clues.
// `case-files--open` swings the folder's cover open once there is something inside.
export default function CaseFilesPanel({ month }) {
  const state = useApiData(`/insights?month=${month}`);
  const clues = state.data?.clues;

  return (
    <section className={`card case-files${clues ? ' case-files--open' : ''}`} aria-labelledby="case-files-heading" data-tour="case-files">
      <h2 id="case-files-heading">
        <span aria-hidden="true">🔍</span> Case Files
      </h2>
      {!clues && <LoadNotice {...state} />}
      {clues?.length === 0 && <p className="tx-empty">No open cases from the four checks.</p>}
      {clues?.length > 0 && (
        <ul className="case-list" aria-label="Open cases">
          {clues.map((clue) => (
            <li key={clue.id} className={`case case--${clue.severity}`}>
              <div className="case__head">
                <span className="case__title">{clue.title}</span>
                <span className={`badge case__severity case__severity--${clue.severity}`}>{SEVERITY_LABEL[clue.severity]}</span>
              </div>
              <p className="case__reason">{clue.reason}</p>
            </li>
          ))}
        </ul>
      )}
      {clues && <CaseFindings month={month} />}
    </section>
  );
}
