import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canShow3D } from '../charts3d/support.js';
import { useMotionAllowed } from '../lib/motion.js';
import FlatObject from './FlatObject.jsx';
import '../styles/guide3d.css';

// The 3D object beside the first-run guide's text. `object` names what to show; when it
// changes, the scene moves on to the new one. Decoration only.
export const GUIDE_OBJECTS = ['dime', 'coins', 'budget', 'calendar', 'goal', 'chart', 'folder', 'gear'];

const PATIENCE_MS = 400; // 3D usually arrives sooner; only after this is the flat drawing shown meanwhile

// One download, however many scenes ask for it at the same moment. A failed one may be tried again.
let download = null;
function loadStage() {
  download ??= import('./stage3d.js').finally(() => {
    download = null;
  });
  return download;
}

const clamp = (value) => Math.max(-1, Math.min(1, value));

// The drawing is always in the page, hidden while 3D works, so it is there at once if 3D stops.
// `view`: loading (nothing yet) -> late (the drawing, 3D still on its way) -> 3d, or flat.
export default function GuideScene({ object }) {
  const rootRef = useRef(null);
  const hostRef = useRef(null);
  const stageRef = useRef(null);
  const moving = useMotionAllowed();
  const [view, setView] = useState(() => (canShow3D() ? 'loading' : 'flat'));
  const wants3D = view !== 'flat';

  // The latest props, for when the download is done: they must not start it again.
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { object, moving };
  });

  useEffect(() => {
    if (!wants3D) return undefined;
    const root = rootRef.current;
    const around = root.parentElement;
    let current = true;
    let stage = null;
    let undo = () => {};

    const patience = setTimeout(() => setView((now) => (now === 'loading' ? 'late' : now)), PATIENCE_MS);

    const fallBack = () => {
      if (current) setView('flat'); // which cleans up below
    };

    const lean = (event) => {
      if (event.pointerType === 'touch') return;
      const box = root.getBoundingClientRect();
      if (!box.width || !box.height) return;
      stage?.lean(clamp(((event.clientX - box.left) / box.width) * 2 - 1), clamp(((event.clientY - box.top) / box.height) * 2 - 1));
    };
    const straighten = () => stage?.lean(0, 0);

    loadStage()
      .then(({ createStage }) => {
        if (!current) return;
        const styles = getComputedStyle(root);
        const readColor = (name) => styles.getPropertyValue(`--color-${name}`).trim();
        stage = createStage(hostRef.current, { readColor, moving: latest.current.moving, onFail: fallBack });
        stageRef.current = stage;

        // The layout size, which stays right while the wizard around it is turned or scaled.
        const resize = () => stage.resize(root.clientWidth, root.clientHeight);
        const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
        const theme = new MutationObserver(() => stage.recolor());
        undo = () => {
          sizes?.disconnect();
          theme.disconnect();
        };
        resize();
        sizes?.observe(root);
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

        stage.show(latest.current.object);
        setView((now) => (now === 'flat' ? now : '3d'));
      })
      .catch(fallBack);

    around?.addEventListener('pointermove', lean);
    around?.addEventListener('pointerleave', straighten);
    return () => {
      current = false;
      clearTimeout(patience);
      around?.removeEventListener('pointermove', lean);
      around?.removeEventListener('pointerleave', straighten);
      undo();
      stage?.dispose();
      stageRef.current = null;
    };
  }, [wants3D]);

  useEffect(() => {
    stageRef.current?.setMoving(moving);
  }, [moving]);

  useEffect(() => {
    stageRef.current?.show(object);
  }, [object]);

  return (
    <div className="guide-scene" data-object={object} data-view={view} aria-hidden="true" ref={rootRef}>
      <div className="guide-scene__flat">
        <FlatObject key={object} object={object} />
      </div>
      <div className="guide-scene__canvas" ref={hostRef} />
    </div>
  );
}
