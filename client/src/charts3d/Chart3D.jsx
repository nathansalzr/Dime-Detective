import { useEffect, useLayoutEffect, useRef } from 'react';
import { createBarScene } from './barScene.js';
import { measureLayout } from './measureLayout.js';

const TOO_SLOW_MS = 50; // average time per frame of the opening animation

function readColors(element) {
  const style = getComputedStyle(element);
  const read = (name) => style.getPropertyValue(`--color-${name}`).trim();
  return { income: read('income'), expense: read('expense'), border: read('border') };
}

function placeHost(host, { left, top, width, height }) {
  Object.assign(host.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}

// Lays the 3D bars over the flat ones, which stay in the page and set every size.
// This file and three are only downloaded when 3D is wanted (see ChartFrame).
export default function Chart3D({ spec, stageRef, view, onViewChange, animate, onReady, onFail }) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  // The latest props, for the scene effect: only a new spec may rebuild the scene.
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { view, animate, onReady, onFail };
  });

  // A layout effect, so the first 3D frame and hiding the flat bars reach the screen together.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const stage = stageRef.current;
    let scene;
    try {
      const { frame, layout } = measureLayout(stage, spec);
      placeHost(host, frame);
      scene = createBarScene(host, spec, {
        colors: readColors(stage),
        layout,
        view: latest.current.view,
        onLost: () => latest.current.onFail('lost'),
      });
      scene.render();
    } catch {
      scene?.dispose();
      latest.current.onFail('setup');
      return undefined;
    }
    sceneRef.current = scene;

    const remeasure = () => {
      const { frame, layout } = measureLayout(stage, spec);
      placeHost(host, frame);
      scene.setLayout(layout);
      scene.render();
    };
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(remeasure);
    sizes?.observe(stage);

    // The page around the chart can turn or slide (the menu, a page arriving). Measured then,
    // the bars would be off, so measure again when it has settled.
    const settled = (event) => event.target !== stage && event.target.contains?.(stage) && remeasure();
    document.addEventListener('transitionend', settled);
    document.addEventListener('animationend', settled);

    const theme = new MutationObserver(() => {
      scene.setColors(readColors(stage));
      scene.render();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    latest.current.onReady();
    if (latest.current.animate) {
      scene.animateIn().then((average) => {
        if (average !== null && average > TOO_SLOW_MS) latest.current.onFail('slow');
      });
    }

    return () => {
      sizes?.disconnect();
      theme.disconnect();
      document.removeEventListener('transitionend', settled);
      document.removeEventListener('animationend', settled);
      sceneRef.current = null;
      scene.dispose();
    };
  }, [spec, stageRef]);

  useEffect(() => {
    sceneRef.current?.setView(view);
    sceneRef.current?.render();
  }, [view]);

  const drag = useDrag(view, onViewChange);
  return <div ref={hostRef} className="chart-frame__canvas" aria-hidden="true" {...drag} />;
}

const PIXELS_PER_STEP = 24;

// Dragging sideways turns the chart, as if holding it: pull left to see more of the right.
// It is an extra; the buttons in ChartFrame do the same. ChartFrame keeps the limits.
function useDrag(view, onViewChange) {
  const start = useRef(null);
  const end = () => {
    start.current = null;
  };
  return {
    onPointerDown(event) {
      if (event.button !== 0) return;
      start.current = { x: event.clientX, turn: view.turn };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove(event) {
      if (!start.current) return;
      const steps = Math.round((start.current.x - event.clientX) / PIXELS_PER_STEP);
      const turn = start.current.turn + steps * 5;
      if (turn !== view.turn) onViewChange({ ...view, turn });
    },
    onPointerUp: end,
    onPointerCancel: end, // the browser took over, to scroll the page
  };
}
