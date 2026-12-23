import { useLayoutEffect, useRef } from 'react';
import { createBarScene } from './barScene.js';
import { measureLayout } from './measureLayout.js';

const TOO_SLOW_MS = 50; // the usual time per frame of the opening animation

function readColors(element) {
  const style = getComputedStyle(element);
  const read = (name) => style.getPropertyValue(`--color-${name}`).trim();
  return { income: read('income'), expense: read('expense'), border: read('border') };
}

function placeHost(host, { left, top, width, height }) {
  Object.assign(host.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}

// Is the page around the chart turned or on its way back, as behind the open menu? Sizes on
// screen are not the real ones then.
function isTurned(element) {
  for (let around = element; around; around = around.parentElement) {
    const { transform } = getComputedStyle(around);
    if (transform && transform !== 'none') return true;
  }
  return false;
}

// Runs `start` once a good part of the chart is on screen, so its opening isn't missed below
// the edge of the window.
function whenSeen(element, start) {
  if (typeof IntersectionObserver === 'undefined') {
    start();
    return () => {};
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    },
    { threshold: 0.35 },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

// Lays the 3D bars over the flat ones, which stay in the page and set every size.
// This file and three are only downloaded when 3D is wanted (see ChartFrame).
export default function Chart3D({ spec, stageRef, animate, onReady, onFail }) {
  const hostRef = useRef(null);
  // The latest props, for the scene effect: only a new spec may rebuild the scene.
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { animate, onReady, onFail };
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
        waiting: latest.current.animate,
        onLost: () => latest.current.onFail('lost'),
      });
      scene.render();
    } catch {
      scene?.dispose();
      latest.current.onFail('setup');
      return undefined;
    }

    const remeasure = () => {
      if (isTurned(stage)) return; // measured when it is flat again, see below
      const { frame, layout } = measureLayout(stage, spec);
      placeHost(host, frame);
      scene.setLayout(layout);
      scene.render();
    };
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(remeasure);
    sizes?.observe(stage);

    // The page can turn or slide around the chart (the menu, a page arriving): measure again
    // when that has ended. With motion switched off it ends at once, without an event, which is
    // why the observer below watches the menu and the Motion setting too.
    const settled = (event) => event.target !== stage && event.target.contains?.(stage) && remeasure();
    document.addEventListener('transitionend', settled);
    document.addEventListener('animationend', settled);

    const page = new MutationObserver(() => {
      scene.setColors(readColors(stage));
      scene.render();
      remeasure();
    });
    page.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-menu', 'data-motion'] });

    latest.current.onReady();
    const cancelOpening = latest.current.animate
      ? whenSeen(stage, () => {
          // motion may have been switched off while the chart was waiting out of sight
          if (!latest.current.animate) return scene.show();
          scene.animateIn().then((usual) => {
            if (usual !== null && usual > TOO_SLOW_MS) latest.current.onFail('slow');
          });
        })
      : null;

    return () => {
      cancelOpening?.();
      sizes?.disconnect();
      page.disconnect();
      document.removeEventListener('transitionend', settled);
      document.removeEventListener('animationend', settled);
      scene.dispose();
    };
  }, [spec, stageRef]);

  return <div ref={hostRef} className="chart-frame__canvas" aria-hidden="true" />;
}
