// The 3D bars, and the only file that imports three (so three stays in the lazy chunk).
//
// Honest by construction (docs/case-files-studio-plan.md, 6.2): one world unit is one CSS
// pixel, the camera has no perspective, and every front face lies on the plane z = 0.
// Turning would squeeze that plane, so the camera's frame is squeezed by the same amount.
// Front faces therefore keep their true length and position at every angle, and only the
// depth behind them moves.
import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { prefersReducedMotion } from './support.js';

const DEPTH = 0.06; // of the longest bar
const GROW_MS = 900;
const TURN_MS = 160;
const STALLED_MS = 3000; // no frames at all for this long: stop waiting for the animation
const SHADOW = 0.6; // of the shelf visible behind a bar
const RAIL = 2; // px, the front edge of the shelf the bars stand on
const ROW_OVERHANG = 16; // px a slanted chart of rows may reach above and below its area

const radians = (degrees) => (degrees * Math.PI) / 180;
const easeOut = (t) => 1 - (1 - t) ** 3;

// Mixed as sRGB, like CSS does, so shades look the same as on the rest of the page.
function shade(color, toward, amount) {
  const from = new Color(color).getRGB({}, SRGBColorSpace);
  const mix = (channel) => channel + (toward - channel) * amount;
  return new Color().setRGB(mix(from.r), mix(from.g), mix(from.b), SRGBColorSpace);
}

// Unlit on purpose: the front has to be the exact token colour. The tops and sides get
// fixed shades, which also keeps the edges crisp in every theme.
function createPaint() {
  const front = new MeshBasicMaterial();
  const side = new MeshBasicMaterial();
  const top = new MeshBasicMaterial();
  return {
    faces: [side, side, top, side, front, side], // BoxGeometry order: +x -x +y -y +z -z
    set(color) {
      front.color.set(color);
      side.color.copy(shade(color, 0, 0.35));
      top.color.copy(shade(color, 1, 0.25));
    },
    dispose: () => [front, side, top].forEach((material) => material.dispose()),
  };
}

// The shelf the bars stand on: its surface in the border colour, its edges a little darker.
function createShelfPaint(rows) {
  const surface = new MeshBasicMaterial();
  const edge = new MeshBasicMaterial();
  return {
    faces: rows ? [surface, surface, edge, edge, edge, edge] : [edge, edge, surface, edge, edge, edge],
    set(color) {
      surface.color.set(color);
      edge.color.copy(shade(color, 0, 0.2));
    },
    dispose: () => [surface, edge].forEach((material) => material.dispose()),
  };
}

export function createBarScene(host, spec, { colors, layout, view, onLost }) {
  const rows = spec.orientation === 'rows';
  // A new canvas every time: a released context can't be used again.
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  host.append(canvas);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 8000);
  camera.position.z = 4000;
  const chart = new Group();
  scene.add(chart);

  // Unit shapes, scaled into place. The box grows from its base and back from its front.
  const box = new BoxGeometry(1, 1, 1).translate(rows ? 0.5 : 0, rows ? 0 : 0.5, -0.5);
  const slab = new BoxGeometry(1, 1, 1).translate(rows ? -0.5 : 0, rows ? 0 : -0.5, -0.5);
  const strip = new PlaneGeometry(1, 1);
  // Rows only: lies on the shelf, from a bar's back edge towards the shelf's.
  const shadow = new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2).rotateZ(-Math.PI / 2);

  const paints = { income: createPaint(), expense: createPaint(), shelf: createShelfPaint(rows) };
  const linePaint = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
  const shadowPaint = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false });

  const bars = spec.bars
    .filter((bar) => bar.value > 0) // a zero has no bar
    .map((bar) => ({ ...bar, mesh: new Mesh(box, paints[bar.tone].faces), cast: rows ? new Mesh(shadow, shadowPaint) : null }));
  const shelf = new Mesh(slab, paints.shelf.faces);
  // Drawn first and without depth, so the scale lines are always behind the bars.
  const lines = [1 / 3, 2 / 3, 1].map((at) => ({ at, mesh: new Mesh(strip, linePaint) }));
  lines.forEach(({ mesh }) => {
    mesh.renderOrder = -1;
  });
  chart.add(shelf, ...bars.flatMap((bar) => (bar.cast ? [bar.mesh, bar.cast] : [bar.mesh])), ...lines.map((line) => line.mesh));

  let place = layout;
  let shown = { ...view };
  let grown = 1; // the same for every bar, so ratios hold during the animation too
  let turning = null; // { from, to, start }
  let growing = null; // { start, last, frames, resolve, timer }
  let frame = 0;
  let disposed = false;

  function render() {
    if (disposed) return;
    const { width, height, plot, slots } = place;
    if (!(width > 0 && height > 0)) return;

    const turn = radians(shown.turn);
    // Turned and tilted together, the chart slants. Rows can take that, and on a very wide
    // chart the tilt eases off to keep them inside the canvas. Columns can't: equal amounts
    // must end at the same height, so they are never tilted while turned, whatever is asked for.
    const slantFull = plot.width * Math.sin(Math.abs(turn));
    let tilt = radians(shown.tilt);
    if (slantFull > 0) tilt = rows ? Math.min(tilt, Math.atan((2 * ROW_OVERHANG) / slantFull)) : 0;

    // The longest bar plus its visible depth fills the bar area exactly.
    const reach = rows ? Math.max(0, Math.tan(turn)) : Math.cos(turn) * Math.tan(tilt);
    const longest = (rows ? plot.width : plot.height) / (1 + DEPTH * reach);
    const depth = DEPTH * longest;

    // The chart turns around this point: the middle of the rows, or the columns' baseline.
    const pivotX = plot.left + plot.width / 2;
    const pivotY = rows ? plot.top + plot.height / 2 : plot.top + plot.height;

    chart.rotation.set(tilt, -turn, 0);
    camera.left = -pivotX * Math.cos(turn);
    camera.right = (width - pivotX) * Math.cos(turn);
    camera.top = pivotY * Math.cos(tilt);
    camera.bottom = (pivotY - height) * Math.cos(tilt);
    camera.updateProjectionMatrix();

    // Behind rows the shelf runs further back than the bars, which shows the angle without
    // touching them. Under columns its surface is seen edge-on, so it is just as deep.
    const shelfDepth = rows ? Math.min(20, 3 * depth) : depth;
    if (rows) {
      shelf.position.set(-plot.width / 2, 0, 0);
      shelf.scale.set(RAIL, plot.height, shelfDepth);
    } else {
      shelf.scale.set(plot.width, RAIL, shelfDepth);
    }

    const shadowDepth = SHADOW * (shelfDepth - depth);

    const slotById = new Map(slots.map((slot) => [slot.id, slot]));
    for (const { id, value, mesh, cast } of bars) {
      const slot = slotById.get(id);
      const length = (value / spec.max) * longest * grown;
      mesh.visible = Boolean(slot) && length > 0;
      if (cast) cast.visible = mesh.visible;
      if (!mesh.visible) continue;
      if (rows) {
        mesh.position.set(-plot.width / 2, pivotY - slot.center, 0);
        mesh.scale.set(length, slot.thickness, depth);
        cast.position.set(-plot.width / 2 + 0.1, pivotY - slot.center, -depth);
        cast.scale.set(1, slot.thickness, shadowDepth);
      } else {
        mesh.position.set(slot.center - pivotX, 0, 0);
        mesh.scale.set(slot.thickness, length, depth);
      }
    }

    for (const { at, mesh } of lines) {
      if (rows) {
        mesh.position.set(at * longest - plot.width / 2, 0, 0);
        mesh.scale.set(1, plot.height, 1);
      } else {
        mesh.position.set(0, at * longest, 0);
        mesh.scale.set(plot.width, 1, 1);
      }
    }
    renderer.render(scene, camera);
  }

  function endGrowth(result) {
    if (!growing) return;
    const { resolve, timer } = growing;
    growing = null;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', stopIfHidden);
    grown = 1;
    resolve(result);
  }

  // Browsers pause frames in a hidden tab, so the time can't be measured there.
  function stopIfHidden() {
    if (!document.hidden) return;
    endGrowth(null);
    render();
  }

  // One loop for both movements; it stops as soon as nothing changes any more.
  function tick(now) {
    frame = 0;
    let average = null;
    if (growing) {
      growing.start ??= now;
      if (now > growing.start) growing.frames += 1;
      const elapsed = now - growing.start;
      grown = easeOut(Math.min(1, elapsed / GROW_MS));
      if (elapsed >= GROW_MS) average = elapsed / growing.frames;
    }
    if (turning) {
      turning.start ??= now;
      const part = easeOut(Math.min(1, (now - turning.start) / (turning.ms ?? TURN_MS)));
      const { from, to } = turning;
      shown = { turn: from.turn + (to.turn - from.turn) * part, tilt: from.tilt + (to.tilt - from.tilt) * part };
      if (part === 1) turning = null;
    }
    render();
    if (average !== null) endGrowth(average);
    if (growing || turning) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function setLayout(next) {
    place = next;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(next.width, next.height);
  }

  function setColors({ income, expense, border }) {
    paints.income.set(income);
    paints.expense.set(expense);
    paints.shelf.set(border);
    linePaint.color.set(border);
  }

  // Eases to the new angle, or jumps when motion is reduced or the tab is hidden.
  function setView(next) {
    if (next.turn === shown.turn && next.tilt === shown.tilt) {
      turning = null;
    } else if (prefersReducedMotion() || document.hidden) {
      turning = null;
      shown = { ...next };
    } else {
      turning = { from: shown, to: { ...next }, start: null };
      schedule();
    }
  }

  function animateIn() {
    endGrowth(null);
    if (disposed || document.hidden) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        endGrowth(null);
        render();
      }, STALLED_MS);
      growing = { start: null, frames: 0, resolve, timer };
      grown = 0;
      // it starts facing you and swings to its angle while the bars grow
      turning = { from: { turn: 0, tilt: 0 }, to: shown, start: null, ms: GROW_MS };
      shown = turning.from;
      document.addEventListener('visibilitychange', stopIfHidden);
      render();
      schedule();
    });
  }

  const handleLost = () => onLost?.();
  canvas.addEventListener('webglcontextlost', handleLost);

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    endGrowth(null);
    // First, because releasing the context below would otherwise look like losing it.
    canvas.removeEventListener('webglcontextlost', handleLost);
    [box, slab, strip, shadow, linePaint, shadowPaint, ...Object.values(paints)].forEach((item) => item.dispose());
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
  }

  try {
    setLayout(layout);
    setColors(colors);
  } catch (error) {
    dispose();
    throw error;
  }

  return { setLayout, setColors, setView, render, animateIn, dispose };
}
