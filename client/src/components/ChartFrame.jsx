import { useEffect, useRef, useState } from 'react';
import { canShow3D, rememberSlow } from '../charts3d/support.js';
import { useMotionAllowed } from '../lib/motion.js';
import '../styles/charts3d.css';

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
    { rootMargin: '400px' },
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

// Shows a flat chart (`children`) with 3D bars laid over it where the device can handle
// them. The flat chart keeps every label and amount, and is what remains if 3D can't run.
// See section 6 of docs/case-files-studio-plan.md.
export default function ChartFrame({ spec, children }) {
  const stageRef = useRef(null);
  // waiting (3D is on its way) -> 3d, or flat
  const [phase, setPhase] = useState(() => (canShow3D() ? 'waiting' : 'flat'));
  const [Chart3D, setChart3D] = useState(null);
  const moving = useMotionAllowed();

  function fallBack(reason) {
    if (reason === 'slow') rememberSlow();
    setPhase('flat');
  }

  const waiting = phase === 'waiting';
  useEffect(() => {
    if (!waiting) return undefined;
    const stage = stageRef.current;
    let current = true;
    let cancelStill = () => {};
    const cancelNear = whenNearAndIdle(stage, () => {
      cancelStill = whenStill(stage, () => {
        import('../charts3d/Chart3D.jsx').then(
          (module) => current && setChart3D(() => module.default),
          () => current && fallBack(),
        );
      });
    });
    return () => {
      current = false;
      cancelNear();
      cancelStill();
    };
  }, [waiting]);

  return (
    <div className={`chart-frame chart-frame--${phase}`}>
      <div className="chart-frame__stage" ref={stageRef}>
        {children}
        {phase !== 'flat' && Chart3D && (
          <Chart3D spec={spec} stageRef={stageRef} animate={moving} onReady={() => setPhase('3d')} onFail={fallBack} />
        )}
      </div>
    </div>
  );
}
