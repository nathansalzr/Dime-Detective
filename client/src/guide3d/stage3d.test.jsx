import { Box3, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real stage and objects, drawn by a pretend renderer that keeps what it was given.
const drawn = vi.hoisted(() => ({ renderers: [], count: 0, scene: null, camera: null, broken: false, reflections: null }));
vi.mock('three', async (importActual) => {
  class WebGLRenderer {
    constructor({ canvas }) {
      this.canvas = canvas;
      this.shadowMap = {};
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
      if (drawn.broken) throw new Error('no drawing today');
      Object.assign(drawn, { scene, camera, count: drawn.count + 1 });
    }
  }
  class PMREMGenerator {
    fromScene() {
      drawn.reflections = { texture: null, dispose: vi.fn() };
      return drawn.reflections;
    }
    dispose() {}
  }
  return { ...(await importActual()), WebGLRenderer, PMREMGenerator };
});

const { createStage } = await import('./stage3d.js');
const { GUIDE_OBJECTS } = await import('./GuideScene.jsx');
const { BUILDERS } = await import('./objects3d.js');

let queue; // waiting animation frames
let now;
let hidden;
let colors;
let stages;

beforeEach(() => {
  Object.assign(drawn, { renderers: [], count: 0, scene: null, broken: false });
  queue = new Map();
  now = 0;
  hidden = false;
  colors = {};
  stages = [];
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (run) => {
    id += 1;
    queue.set(id, run);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (which) => queue.delete(which));
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  stages.forEach((stage) => stage.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open({ moving = true, width = 400, height = 400 } = {}) {
  const host = document.createElement('div');
  const onFail = vi.fn();
  const stage = createStage(host, { readColor: (name) => colors[name] ?? '', moving, onFail });
  stages.push(stage);
  stage.resize(width, height);
  return { stage, host, onFail };
}

function frame(ms = 20) {
  now += ms;
  const due = [...queue.values()];
  queue.clear();
  due.forEach((run) => run(now));
}

// Plays until nothing asks for a frame any more; answers how long that took.
function play() {
  const start = now;
  for (let i = 0; i < 500 && queue.size > 0; i += 1) frame();
  expect(queue.size).toBe(0);
  return now - start;
}

const holders = () => drawn.scene.children[0].children;
const visible = () => holders().filter((holder) => holder.visible);

// Where everything on screen is, to compare two moments.
function snapshot() {
  drawn.scene.updateMatrixWorld(true);
  const all = [];
  drawn.scene.traverseVisible((part) => part.isMesh && all.push(...part.matrixWorld.elements.map((n) => Math.round(n * 1e6) / 1e6 + 0)));
  return all;
}

describe('the objects', () => {
  it('has one for every name in the interface', () => {
    expect(Object.keys(BUILDERS)).toEqual(GUIDE_OBJECTS);
  });

  it.each(GUIDE_OBJECTS)('%s is built from sound shapes and fits in the picture', (name) => {
    const { stage } = open({ moving: false });
    stage.show(name);
    drawn.scene.updateMatrixWorld(true);
    drawn.camera.updateMatrixWorld(true);
    const corner = new Vector3();
    let reach = 0;
    visible()[0].traverseVisible((part) => {
      if (!part.isMesh) return;
      const { position } = part.geometry.attributes;
      expect(new Box3().setFromBufferAttribute(position).isEmpty()).toBe(false);
      for (let i = 0; i < position.count; i += 1) {
        corner.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).project(drawn.camera);
        reach = Math.max(reach, Math.abs(corner.x), Math.abs(corner.y));
      }
    });
    expect(reach).toBeGreaterThan(0.6);
    expect(reach).toBeLessThan(1);
  });
});

describe('coming and going', () => {
  it('brings an object in within about a second, then asks for no more frames', () => {
    const { stage } = open();
    stage.show('chart');
    const took = play();
    expect(took).toBeGreaterThan(900);
    expect(took).toBeLessThan(1300);
    expect(visible()).toHaveLength(1);
  });

  it('ends exactly where motion off starts', () => {
    for (const name of GUIDE_OBJECTS) {
      const animated = open();
      animated.stage.show(name);
      play();
      const end = snapshot();
      open({ moving: false }).stage.show(name);
      expect(snapshot()).toEqual(end);
    }
  });

  it('shows the old and the new one together while they change, and then only the new one', () => {
    const { stage } = open();
    stage.show('dime');
    play();
    stage.show('gear');
    for (let i = 0; i < 6; i += 1) frame();
    expect(visible()).toHaveLength(2);
    play();
    expect(visible()).toEqual([holders()[1]]);
  });

  it('can be interrupted, also back to the one that was leaving', () => {
    const { stage } = open();
    stage.show('dime');
    play();
    stage.show('coins');
    for (let i = 0; i < 5; i += 1) frame();
    const [dime] = holders();
    const before = dime.position.x;
    stage.show('budget');
    stage.show('dime');
    frame();
    expect(dime.visible).toBe(true);
    expect(Math.abs(dime.position.x - before)).toBeLessThan(0.5); // no jump
    play();
    expect(visible()).toEqual([dime]);
    expect(dime.position.x).toBe(0);
  });

  it('with motion off changes at once, without a single frame', () => {
    const { stage } = open({ moving: false });
    stage.show('dime');
    stage.show('folder');
    stage.lean(1, 1);
    expect(queue.size).toBe(0);
    expect(visible()).toEqual([holders()[1]]);
    expect(drawn.scene.children[0].rotation.y).toBe(0);
  });

  it('jumps to the end when motion is switched off or the tab is hidden halfway', () => {
    const { stage } = open();
    stage.show('goal');
    for (let i = 0; i < 5; i += 1) frame();
    stage.setMoving(false);
    expect(queue.size).toBe(0);
    const end = snapshot();

    const other = open();
    other.stage.show('goal');
    for (let i = 0; i < 5; i += 1) frame();
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(queue.size).toBe(0);
    expect(snapshot()).toEqual(end);
  });

  it('leans toward the mouse, stops there, and comes back', () => {
    const { stage } = open();
    stage.show('dime');
    play();
    stage.lean(1, -1);
    play();
    expect(drawn.scene.children[0].rotation.y).toBeCloseTo(0.2, 6);
    stage.lean(0, 0);
    play();
    expect(drawn.scene.children[0].rotation.y).toBe(0);
  });

  it('takes its colors from the theme, and again when that changes', () => {
    colors = { income: '#112233' };
    const { stage } = open({ moving: false });
    stage.show('chart');
    const used = () => {
      const all = new Set();
      drawn.scene.traverse((part) => part.isMesh && all.add(`#${part.material.color.getHexString()}`));
      return all;
    };
    expect(used()).toContain('#112233');
    const before = drawn.count;
    colors = { income: '#445566' };
    stage.recolor();
    expect(used()).toContain('#445566');
    expect(drawn.count).toBe(before + 1);
  });
});

describe('trouble and cleanup', () => {
  it('reports a lost context or failed drawing once, and never throws', () => {
    const lost = open();
    lost.stage.show('dime');
    drawn.renderers[0].canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(lost.onFail).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);

    const { stage, onFail } = open();
    stage.show('dime');
    drawn.broken = true;
    frame();
    stage.show('gear');
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
  });

  it('disposes every shape and paint, releases the context and removes the canvas, once', () => {
    const { stage, host, onFail } = open();
    GUIDE_OBJECTS.forEach((name) => stage.show(name));
    frame();
    const parts = new Set();
    drawn.scene.traverse((part) => [part.geometry, part.material].forEach((item) => item && parts.add(item)));
    const released = new Set();
    for (const part of parts) part.addEventListener('dispose', () => released.add(part));

    stage.dispose();
    stage.dispose();

    expect(parts.size).toBeGreaterThan(30);
    expect(released.size).toBe(parts.size);
    const [renderer] = drawn.renderers;
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(drawn.reflections.dispose).toHaveBeenCalledTimes(1);
    expect(onFail).not.toHaveBeenCalled(); // our own release is not a failure
    expect(host.querySelector('canvas')).toBeNull();
    expect(queue.size).toBe(0);
  });
});
