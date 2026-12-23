import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real scene from barScene.js, drawn by a pretend renderer that keeps what it was given.
// Everything is checked where it would land on the screen, in canvas pixels.
const drawn = vi.hoisted(() => ({ renderers: [], frames: [], onFrame: null }));
vi.mock('three', async (importActual) => {
  class WebGLRenderer {
    constructor({ canvas }) {
      this.canvas = canvas;
      this.dispose = vi.fn();
      // like a browser, releasing the context fires the event that means "lost"
      this.forceContextLoss = vi.fn(() => canvas.dispatchEvent(new Event('webglcontextlost')));
      drawn.renderers.push(this);
    }
    setPixelRatio() {}
    setSize() {}
    getContext() {
      return { isContextLost: () => false };
    }
    render(scene, camera) {
      drawn.onFrame?.(scene, camera);
    }
  }
  return { ...(await importActual()), WebGLRenderer };
});

const COLORS = { income: '#1e7a46', expense: '#b42318', border: '#d9dee4' };
const PLOT = { left: 8, top: 16, width: 400, height: 200 };
const SIZE = { width: PLOT.left * 2 + PLOT.width, height: PLOT.top * 2 + PLOT.height };
const layoutFor = ({ orientation, bars }) => {
  const room = (orientation === 'rows' ? PLOT.height : PLOT.width) / bars.length;
  const start = orientation === 'rows' ? PLOT.top : PLOT.left;
  return { ...SIZE, plot: PLOT, slots: bars.map(({ id }, i) => ({ id, center: start + (i + 0.5) * room, thickness: 12 })) };
};
// jsdom has no layout, so the charts get this one
vi.mock('./measureLayout.js', () => ({ measureLayout: (_, spec) => ({ frame: { left: 0, top: 0, ...SIZE }, layout: layoutFor(spec) }) }));

// Where the middle of each visible bar's front face starts and ends on the screen.
function barsOnScreen(scene, camera) {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const rows = scene.userData.rows;
  const onScreen = (mesh, x, y, z) => {
    const p = new Vector3(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera);
    return { x: ((p.x + 1) / 2) * SIZE.width, y: ((1 - p.y) / 2) * SIZE.height };
  };
  const bars = [];
  scene.traverseVisible((mesh) => {
    const front = Array.isArray(mesh.material) && `#${mesh.material[4].color.getHexString()}`;
    if (front !== COLORS.income && front !== COLORS.expense) return;
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    const [midX, midY] = [(min.x + max.x) / 2, (min.y + max.y) / 2];
    bars.push({
      tone: front === COLORS.income ? 'income' : 'expense',
      depth: mesh.scale.z,
      start: rows ? onScreen(mesh, min.x, midY, max.z) : onScreen(mesh, midX, min.y, max.z),
      end: rows ? onScreen(mesh, max.x, midY, max.z) : onScreen(mesh, midX, max.y, max.z),
    });
  });
  return bars;
}

let createBarScene;
let rows;
let queue; // waiting animation frames
let now;

beforeEach(async () => {
  vi.resetModules();
  ({ createBarScene } = await import('./barScene.js'));
  drawn.renderers = [];
  drawn.frames = [];
  drawn.turns = [];
  drawn.onFrame = (scene, camera) => {
    scene.userData.rows = rows;
    drawn.scene = scene;
    drawn.turns.push(scene.children[0].rotation.y);
    drawn.frames.push(barsOnScreen(scene, camera));
  };
  queue = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (run) => queue.push(run));
  vi.stubGlobal('cancelAnimationFrame', (id) => {
    queue[id - 1] = () => {};
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute('style');
});

// Plays the animation until nothing moves any more.
function play() {
  for (let i = 0; i < 100 && queue.length > 0; i += 1) {
    now += 20;
    const due = queue;
    queue = [];
    due.forEach((run) => run(now));
  }
}

const ROWS = {
  orientation: 'rows',
  max: 100000,
  bars: [
    { id: 'Rent', value: 100000, tone: 'expense' },
    { id: 'Food', value: 25000, tone: 'expense' },
    { id: 'Nothing', value: 0, tone: 'expense' },
    { id: 'Tea', value: 500, tone: 'expense' }, // 2 px: too small to hide a minimum size
  ],
};
const COLUMNS = {
  orientation: 'columns',
  max: 370000,
  bars: [
    { id: 'jul:income', value: 370000, tone: 'income' },
    { id: 'jul:expense', value: 185000, tone: 'expense' },
    { id: 'aug:income', value: 0, tone: 'income' },
    { id: 'aug:expense', value: 92500, tone: 'expense' },
    { id: 'dec:income', value: 370000, tone: 'income' },
  ],
};

function open(spec, view = { turn: 0, tilt: 0 }, onLost = vi.fn()) {
  rows = spec.orientation === 'rows';
  const host = document.createElement('div');
  const scene = createBarScene(host, spec, { colors: COLORS, layout: layoutFor(spec), view, onLost });
  scene.render();
  return { scene, host, onLost };
}
const lengthOf = (bar) => (rows ? bar.end.x - bar.start.x : bar.start.y - bar.end.y);

const TURNS = [-20, -15, -10, -5, 0, 5, 10, 15, 20];

describe('barScene geometry', () => {
  it.each([
    ['rows', ROWS, TURNS.flatMap((turn) => [0, 12].map((tilt) => ({ turn, tilt })))],
    ['columns', COLUMNS, [...TURNS.map((turn) => ({ turn, tilt: 0 })), { turn: 0, tilt: 12 }]],
  ])('%s: front faces keep the true length ratios at every angle', (_, spec, views) => {
    const values = spec.bars.map((bar) => bar.value).filter((value) => value > 0);
    for (const view of views) {
      const { scene } = open(spec, view);
      const lengths = drawn.frames.at(-1).map(lengthOf);

      expect(lengths).toHaveLength(values.length);
      const longest = Math.max(...lengths);
      values.forEach((value, i) => expect(lengths[i] / longest, JSON.stringify(view)).toBeCloseTo(value / spec.max, 6));
      expect(longest).toBeLessThanOrEqual((rows ? PLOT.width : PLOT.height) + 1e-6);
      expect(longest).toBeGreaterThan(0.8 * (rows ? PLOT.width : PLOT.height));
      for (const { depth } of drawn.frames.at(-1)) expect(depth).toBeLessThanOrEqual(0.06 * longest + 1e-6);
      scene.dispose();
    }
  });

  it('columns asked to turn and tilt at once still end level', () => {
    for (const turn of TURNS) {
      open(COLUMNS, { turn, tilt: 12 });
      const [july, , , december] = drawn.frames.at(-1);
      expect(december.end.y, `turn ${turn}`).toBeCloseTo(july.end.y, 6);
      expect(december.start.y, `turn ${turn}`).toBeCloseTo(july.start.y, 6);
    }
  });

  it('from the front, bars lie exactly on the flat ones', () => {
    open(ROWS);
    const [rent, food, tea] = drawn.frames.at(-1);
    const slots = layoutFor(ROWS).slots;
    expect(rent.start.x).toBeCloseTo(PLOT.left, 6);
    expect(rent.end.x).toBeCloseTo(PLOT.left + PLOT.width, 6);
    expect([rent, food, tea].map((bar) => Math.round(bar.start.y))).toEqual([slots[0], slots[1], slots[3]].map((slot) => slot.center));

    open(COLUMNS);
    const [july] = drawn.frames.at(-1);
    expect(july.start.x).toBeCloseTo(layoutFor(COLUMNS).slots[0].center, 6);
    expect(july.start.y).toBeCloseTo(PLOT.top + PLOT.height, 6);
    expect(july.end.y).toBeCloseTo(PLOT.top, 6);
  });

  it('ratios hold during the opening animation too', async () => {
    const { scene } = open(COLUMNS);
    const done = scene.animateIn();
    drawn.frames = [];
    play();

    expect(await done).toBeCloseTo(20, 0);
    const moving = drawn.frames.filter((bars) => bars.length > 0);
    expect(moving.length).toBeGreaterThan(5);
    for (const bars of moving) expect(lengthOf(bars[1]) / lengthOf(bars[0])).toBeCloseTo(0.5, 6);
    expect(lengthOf(moving[0][0])).toBeLessThan(lengthOf(moving.at(-1)[0]));
  });
});

describe('barScene cleanup', () => {
  it('disposes every shape and paint, releases the context and removes the canvas, once', async () => {
    const { scene, host, onLost } = open(ROWS);
    expect(host.querySelectorAll('canvas')).toHaveLength(1);
    const parts = new Set();
    drawn.scene.traverse((mesh) => [mesh.geometry, mesh.material].flat().forEach((part) => part && parts.add(part)));
    expect(parts.size).toBeGreaterThan(8);
    const released = new Set();
    for (const part of parts) part.addEventListener('dispose', () => released.add(part));
    const animation = scene.animateIn();

    scene.dispose();
    scene.dispose();

    expect([...parts].filter((part) => !released.has(part)).map((part) => part.type)).toEqual([]);
    const [renderer] = drawn.renderers;
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(onLost).not.toHaveBeenCalled(); // our own release is not a failure
    expect(host.querySelector('canvas')).toBeNull();
    expect(await animation).toBeNull();

    const count = drawn.frames.length;
    scene.render();
    play();
    expect(drawn.frames).toHaveLength(count);
  });

  it('a context lost while running is reported', () => {
    const { onLost } = open(ROWS);
    drawn.renderers[0].canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});

// The real trend chart and buttons on the real scene: whatever the user presses, and on every
// frame on the way there, level income must look level.
describe('the trend chart never makes equal months look different', () => {
  const months = [
    { month: '2026-07', incomeCents: 370000, expenseCents: 190000 },
    { month: '2026-08', incomeCents: 185000, expenseCents: 190000 },
    { month: '2026-12', incomeCents: 370000, expenseCents: 190000 },
  ];

  it.each([['with animation', false], ['with reduced motion', true]])('%s', async (_, reduced) => {
    rows = false;
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ getExtension: () => null }));
    localStorage.setItem('dime-detective:3d:trend', 'on');
    for (const [name, value] of Object.entries(COLORS)) document.documentElement.style.setProperty(`--color-${name}`, value);
    const { default: TrendChart } = await import('../components/TrendChart.jsx');
    render(<TrendChart months={months} />);
    await waitFor(() => expect(document.querySelector('.chart-frame--3d')).not.toBeNull());

    const user = userEvent.setup();
    const press = async (name) => {
      await user.click(screen.getByRole('button', { name }));
      act(play);
    };
    act(play);
    for (let i = 0; i < 9; i += 1) await press('Turn left');
    for (let i = 0; i < 9; i += 1) await press('Turn right');
    await press('Front view');
    await press('Turn left');
    await press('Front view');
    await press('Turn right');
    await press('3D view');
    await press('3D view');
    await waitFor(() => expect(document.querySelector('.chart-frame--3d')).not.toBeNull());
    act(play);

    const frames = drawn.frames.filter((bars) => bars.length === 6);
    expect(frames.length).toBeGreaterThan(20);
    const uneven = (values) => Math.max(...values) - Math.min(...values);
    for (const [julyIn, julyOut, augustIn, augustOut, decemberIn, decemberOut] of frames) {
      expect(uneven([julyIn.end.y, decemberIn.end.y])).toBeLessThan(0.01);
      expect(uneven([julyOut.end.y, augustOut.end.y, decemberOut.end.y])).toBeLessThan(0.01);
      expect(uneven([julyIn, augustIn, decemberIn].map((bar) => bar.start.y))).toBeLessThan(0.01);
    }
    // and it really was turned, both ways
    expect(Math.min(...drawn.turns)).toBeCloseTo((-20 * Math.PI) / 180, 6);
    expect(Math.max(...drawn.turns)).toBeCloseTo((20 * Math.PI) / 180, 6);
  });
});
