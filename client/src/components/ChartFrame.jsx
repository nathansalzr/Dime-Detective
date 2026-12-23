import { useEffect, useRef, useState } from 'react';
import { hasWebGL2, loadChoice, prefersReducedMotion, rememberSlow, saveChoice, shouldAutoStart } from '../charts3d/support.js';
import { loadMotion, useMotionAllowed } from '../lib/motion.js';
import '../styles/charts3d.css';

// Where 3D starts. Columns are never tilted: turned and tilted together, their row would
// slant, and level income would look like a decline.
const START_VIEW = { rows: { turn: 15, tilt: 12 }, columns: { turn: 15, tilt: 0 } };
const FRONT_VIEW = { turn: 0, tilt: 0 };
const MAX_TURN = 20;
const STEP = 5;

const limitTurn = (turn) => Math.max(-MAX_TURN, Math.min(MAX_TURN, turn));

// Runs `start` once the chart is near the screen and the browser has nothing better to do,
// so 3D never delays the page itself. Returns a function that cancels it.
function whenNearAndIdle(element, start) {
  let cancelIdle = () => {};
  const waitForIdle = () => {
    if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(start, { timeout: 2000 });
      cancelIdle = () => cancelIdleCallback(handle);
    } else {
      const timer = setTimeout(start, 200);
      cancelIdle = () => clearTimeout(timer);
    }
  };
  if (typeof IntersectionObserver === 'undefined') {
    waitForIdle();
    return () => cancelIdle();
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      waitForIdle();
    },
    { rootMargin: '200px' },
  );
  observer.observe(element);
  return () => {
    observer.disconnect();
    cancelIdle();
  };
}

// Runs `start` when nothing the chart sits in is moving any more. The chart is measured on
// screen, so a card still swinging into place would give the wrong sizes.
function whenStill(element, start) {
  let current = true;
  const moving = (document.getAnimations?.() ?? []).filter(
    ({ effect, playState }) => playState === 'running' && effect?.target?.contains(element) && effect.getComputedTiming().endTime !== Infinity,
  );
  if (moving.length === 0) start();
  else Promise.allSettled(moving.map((animation) => animation.finished)).then(() => current && start());
  return () => {
    current = false;
  };
}

// Shows a flat chart (`children`) with an optional 3D view on top. The flat chart always
// renders first, keeps every label and amount, and is what remains if 3D can't run.
// See section 6 of docs/case-files-studio-plan.md.
export default function ChartFrame({ id, spec, children }) {
  const stageRef = useRef(null);
  const toggleRef = useRef(null);
  const [phase, setPhase] = useState('flat'); // flat -> loading (flat still showing) -> 3d
  const [asked, setAsked] = useState(false); // the user pressed the button on this page
  const [failed, setFailed] = useState(false);
  const [Chart3D, setChart3D] = useState(null);
  const startView = START_VIEW[spec.orientation];
  const [view, setView] = useState(startView);
  const cancelAutoStart = useRef(null);
  const moving = useMotionAllowed();

  useEffect(() => {
    const choice = loadChoice(id);
    if (choice === 'off') return undefined;
    const stage = stageRef.current;
    let cancelStill = () => {};
    const cancelNear = whenNearAndIdle(stage, () => {
      cancelStill = whenStill(stage, () => {
        // Motion was turned on or off while the chart is showing: keep what's there, or go flat.
        if (choice === 'on' ? hasWebGL2() : shouldAutoStart()) setPhase((now) => (now === 'flat' ? 'loading' : now));
        else setPhase('flat');
      });
    });
    const cancel = () => {
      cancelNear();
      cancelStill();
    };
    cancelAutoStart.current = cancel;
    return cancel;
  }, [id, moving]);

  const wanted = phase !== 'flat';
  useEffect(() => {
    if (!wanted || Chart3D) return undefined;
    let current = true;
    import('../charts3d/Chart3D.jsx').then(
      (module) => current && setChart3D(() => module.default),
      () => current && fallBack(),
    );
    return () => {
      current = false;
    };
  }, [wanted, Chart3D]);

  function fallBack(reason) {
    if (reason === 'slow') {
      // Someone who turned motion on wants to see it; the button is there if it's too much.
      if (loadMotion() === 'on') return;
      rememberSlow();
    }
    // The view buttons are about to go, so don't let keyboard focus go with them.
    const focused = document.activeElement;
    if (focused?.closest('.chart-frame__controls') === toggleRef.current?.parentElement) toggleRef.current?.focus();
    setPhase('flat');
    setFailed(true);
  }

  // Pressed means "3D is showing, or on its way because you asked".
  const pressed = phase === '3d' || (phase === 'loading' && asked);

  function toggle() {
    // From the first press on, only the user decides: a start still waiting is off.
    cancelAutoStart.current?.();
    setFailed(false);
    setAsked(!pressed);
    saveChoice(id, pressed ? 'off' : 'on');
    if (pressed) {
      setPhase('flat');
    } else if (phase === 'flat') {
      setView(startView);
      if (hasWebGL2()) setPhase('loading');
      else setFailed(true);
    }
  }

  // Turning also brings back the chart's own tilt, which "Front view" takes away.
  const turnTo = (turn) => setView({ turn: limitTurn(turn), tilt: startView.tilt });
  const turnBy = (step) => turnTo(view.turn + step);

  return (
    <div className={`chart-frame${phase === '3d' ? ' chart-frame--3d' : ''}`}>
      <div className="chart-frame__stage" ref={stageRef}>
        {children}
        {wanted && Chart3D && (
          <Chart3D
            spec={spec}
            stageRef={stageRef}
            view={view}
            onViewChange={(next) => turnTo(next.turn)}
            animate={!prefersReducedMotion()}
            onReady={() => setPhase('3d')}
            onFail={fallBack}
          />
        )}
      </div>
      <div className="chart-frame__controls">
        <button ref={toggleRef} type="button" className="btn btn--ghost btn--small chart-frame__toggle" aria-pressed={pressed} onClick={toggle}>
          3D view
        </button>
        {phase === '3d' && (
          <>
            {/* aria-disabled, not disabled: a button that disables itself drops keyboard focus */}
            <button
              type="button"
              className="btn btn--ghost btn--small chart-frame__turn"
              aria-label="Turn left"
              title="Turn left"
              aria-disabled={view.turn <= -MAX_TURN}
              onClick={() => turnBy(-STEP)}
            >
              <span aria-hidden="true">←</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--small chart-frame__turn"
              aria-label="Turn right"
              title="Turn right"
              aria-disabled={view.turn >= MAX_TURN}
              onClick={() => turnBy(STEP)}
            >
              <span aria-hidden="true">→</span>
            </button>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setView(FRONT_VIEW)}>
              Front view
            </button>
          </>
        )}
      </div>
      {/* Always in the page, so screen readers announce the text when it appears. */}
      <p className="chart-frame__note" aria-live="polite">
        {failed && asked && "3D view isn't available here, so this chart stays flat."}
      </p>
    </div>
  );
}
