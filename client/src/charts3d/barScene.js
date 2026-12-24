// The 3D bars. Only this file and guide3d/ import three, both behind import() (so three stays in
// the lazy chunk).
//
// Honest by construction (docs/case-files-studio-plan.md, 6.2): one world unit is one CSS
// pixel, and every front face lies flat towards you on the plane z = 0, exactly where the
// flat bar is. Depth is drawn the way a drafting table does it, straight back as "up and to
// the right", so a top and a side show while every bar stays level and true to length.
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

const EDGE = 0.45; // of a bar's thickness: how far its depth reaches up and to the right
const MAX_EDGE = 10; // px
const GROW_MS = 900;
const STALLED_MS = 3000; // no frames at all for this long: stop waiting for the animation
const RAIL = 2; // px, the front edge of the shelf the bars stand on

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

export function createBarScene(host, spec, { colors, layout, onLost, waiting = false }) {
  const rows = spec.orientation === 'rows';
  // A new canvas every time: a released context can't be used again.
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  host.append(canvas);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 8000);
  camera.position.z = 4000;
  const chart = new Group();
  // back (-z) becomes up and to the right
  chart.matrixAutoUpdate = false;
  chart.matrix.set(1, 0, -1, 0, 0, 1, -1, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  scene.add(chart);

  // Unit shapes, scaled into place. The box grows from its base and back from its front.
  const box = new BoxGeometry(1, 1, 1).translate(rows ? 0.5 : 0, rows ? 0 : 0.5, -0.5);
  const slab = new BoxGeometry(1, 1, 1).translate(rows ? -0.5 : 0, rows ? 0 : -0.5, -0.5);
  const strip = new PlaneGeometry(1, 1);

  const paints = { income: createPaint(), expense: createPaint(), shelf: createShelfPaint(rows) };
  const linePaint = new MeshBasicMaterial({ depthTest: false, depthWrite: false });

  const bars = spec.bars
    .filter((bar) => bar.value > 0) // a zero has no bar
    .map((bar) => ({ ...bar, mesh: new Mesh(box, paints[bar.tone].faces) }));
  const shelf = new Mesh(slab, paints.shelf.faces);
  // Drawn first and without depth, so the scale lines are always behind the bars.
  const lines = [1 / 3, 2 / 3, 1].map((at) => ({ at, mesh: new Mesh(strip, linePaint) }));
  lines.forEach(({ mesh }) => {
    mesh.renderOrder = -1;
  });
  chart.add(shelf, ...bars.map((bar) => bar.mesh), ...lines.map((line) => line.mesh));

  let place = layout;
  let grown = waiting ? 0 : 1; // the same for every bar, so ratios hold during the animation too
  let growing = null; // { start, last, times, resolve, timer }
  let frame = 0;
  let disposed = false;

  function render() {
    if (disposed) return;
    const { width, height, plot, slots } = place;
    if (!(width > 0 && height > 0)) return;

    // The longest bar plus its edge fills the bar area exactly. While they grow, the bars
    // also come out of the page.
    const edge = Math.min(MAX_EDGE, EDGE * Math.min(...slots.map((slot) => slot.thickness)));
    const longest = (rows ? plot.width : plot.height) - edge;
    const depth = Math.max(0.01, edge * grown);

    // The middle of the world: the middle of the rows, or of the columns' baseline.
    const pivotX = plot.left + plot.width / 2;
    const pivotY = rows ? plot.top + plot.height / 2 : plot.top + plot.height;
    camera.left = -pivotX;
    camera.right = width - pivotX;
    camera.top = pivotY;
    camera.bottom = pivotY - height;
    camera.updateProjectionMatrix();

    // The shelf runs further back than the bars, so they stand on something.
    if (rows) {
      shelf.position.set(-plot.width / 2, 0, 0);
      shelf.scale.set(RAIL, plot.height, 1.7 * edge);
    } else {
      shelf.scale.set(plot.width, RAIL, 1.7 * edge);
    }

    const slotById = new Map(slots.map((slot) => [slot.id, slot]));
    for (const { id, value, mesh } of bars) {
      const slot = slotById.get(id);
      const length = (value / spec.max) * longest * grown;
      mesh.visible = Boolean(slot) && length > 0;
      if (!mesh.visible) continue;
      if (rows) {
        mesh.position.set(-plot.width / 2, pivotY - slot.center, 0);
        mesh.scale.set(length, slot.thickness, depth);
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

  function tick(now) {
    frame = 0;
    if (!growing) return;
    growing.start ??= now;
    if (growing.last !== null) growing.times.push(now - growing.last);
    growing.last = now;
    const elapsed = now - growing.start;
    const done = elapsed >= GROW_MS;
    grown = easeOut(Math.min(1, elapsed / GROW_MS));
    render();
    if (!done) return schedule();
    // The middle one, so a single hiccup while the page loads doesn't count as slow.
    const times = growing.times.sort((a, b) => a - b);
    endGrowth(times[times.length >> 1]);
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

  // The full bars at once.
  function show() {
    endGrowth(null);
    grown = 1;
    render();
  }

  // Grows the bars from nothing. Answers with the usual time per frame, or null if unknown.
  function animateIn() {
    endGrowth(null);
    if (disposed) return Promise.resolve(null);
    if (document.hidden) {
      show();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        endGrowth(null);
        render();
      }, STALLED_MS);
      growing = { start: null, last: null, times: [], resolve, timer };
      grown = 0;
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
    [box, slab, strip, linePaint, ...Object.values(paints)].forEach((item) => item.dispose());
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

  return { setLayout, setColors, render, show, animateIn, dispose };
}
