// The guide's 3D stage: one renderer, the lights, and the objects coming and going. Loaded with
// import(), because it brings three with it.
//
// Nothing loops. A frame is only asked for while something is still on its way (an object
// entering or leaving, or the lean towards the mouse); the last one draws it at rest.
import {
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { BUILDERS, easeOut } from './objects3d.js';

// ---------- things to tune ----------
const FOV = 28; // degrees
const ROOM = 1.72; // what has to fit around the middle: an object, turned, plus a little air
const ENTER_MS = 1100; // an object's own entrance
const ARRIVE_MS = 700; // flying in, the first part of it
const LEAVE_MS = 380;
const LEAN = 0.2; // radians, at the edge of the scene
const LEAN_MS = 110; // how quickly it follows the mouse
const MAX_STEP_MS = 50; // one long frame (the first one compiles shaders) doesn't skip the entrance

const KEY = { color: '#ffe2b0', strength: 1.9, from: [-2.6, 3.4, 4.2] }; // the street light
const FILL = { color: '#7089cc', strength: 1.2, from: [4, -0.6, 2] };
const RIM = { color: '#7fa0ff', strength: 2.2, from: [1.5, 2.5, -4] }; // a cool edge from behind
const AMBIENT = { color: '#8ea4d8', strength: 0.4 };

// ---------- colors ----------
const luminance = ({ r, g, b }) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const mix = (from, to, amount) => {
  const [a, b] = [from, to].map((color) => new Color(color).getRGB({}, SRGBColorSpace));
  return new Color().setRGB(a.r + (b.r - a.r) * amount, a.g + (b.g - a.g) * amount, a.b + (b.b - a.b) * amount, SRGBColorSpace);
};

// From the theme's tokens to what each paint needs. The dime's metal is the same in every theme.
function paletteFrom(readColor) {
  const token = (name, otherwise) => readColor(name) || otherwise;
  const text = new Color(token('text', '#f4f1e8'));
  const surface = new Color(token('surface', '#141d2e'));
  // paper is light and print is dark, whichever of the two the theme uses for text
  const [paper, ink] = luminance(text) > luminance(surface) ? [text, surface] : [surface, text];
  const folder = token('folder-edge', '#8f6f34');
  return {
    metal: '#c3cad5',
    metalDark: '#8d97a7',
    relief: '#333c4b',
    primary: token('primary', '#ffb31f'),
    primaryMetal: token('primary', '#ffb31f'),
    income: token('income', '#5fd991'),
    expense: token('expense', '#ff7d6b'),
    panel: mix(ink, paper, 0.08), // dark in every theme, so the needle and the lit segments stand out
    track: mix(ink, paper, 0.3),
    paper,
    paperShade: mix(paper, ink, 0.2),
    print: mix(ink, paper, 0.3),
    folder: mix(folder, '#ffd9a0', 0.4),
    folderShade: folder,
  };
}

const METALS = { metal: 0.3, metalDark: 0.36, relief: 0.42, primaryMetal: 0.3 }; // and how rough each is

function createPaints(palette) {
  const paints = {};
  for (const name of Object.keys(palette)) {
    const rough = METALS[name];
    paints[name] = new MeshStandardMaterial(rough ? { metalness: 0.85, roughness: rough } : { metalness: 0, roughness: 0.55 });
  }
  return paints;
}

// What the metal mirrors: a dark room with a warm window, a cool one and a strip of light above.
function createReflections(renderer) {
  const room = new Scene();
  const made = [];
  const add = (geometry, color, brightness, position) => {
    const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(brightness), side: BackSide });
    const wall = new Mesh(geometry, material);
    wall.position.set(...position);
    if (position.some(Boolean)) wall.lookAt(0, 0, 0);
    // a plane seen from its back, so it faces the middle of the room
    if (position.some(Boolean)) wall.rotateY(Math.PI);
    room.add(wall);
    made.push(geometry, material);
  };
  add(new SphereGeometry(10, 16, 12), '#26345a', 1.1, [0, 0, 0]);
  add(new PlaneGeometry(6, 7), KEY.color, 2.6, [-5, 4, 5]);
  add(new PlaneGeometry(4, 8), FILL.color, 3.5, [7, 0, 2]);
  add(new PlaneGeometry(9, 2), '#ffffff', 5, [0, 7, -1]);
  const generator = new PMREMGenerator(renderer);
  try {
    return generator.fromScene(room, 0.03);
  } finally {
    generator.dispose();
    made.forEach((item) => item.dispose());
  }
}

function createLight({ color, strength, from }) {
  const light = new DirectionalLight(color, strength);
  light.position.set(...from);
  return light;
}

// ---------- the stage ----------
// readColor(name) gives a --color-* token. onFail is called when drawing stops working.
export function createStage(host, { readColor, moving = true, onFail }) {
  // A new canvas every time: a released context can't be used again.
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  const leaning = new Group();
  scene.add(leaning);
  const key = createLight(KEY);

  let paints = {};
  let reflections = null;
  const items = new Map(); // name -> the built object, made when first shown
  let current = null;
  let size = { width: 0, height: 0 };
  let travel = 1; // how far to the side objects come from and go to
  const lean = { x: 0, y: 0, toX: 0, toY: 0 };
  let frame = 0;
  let last = null; // when the previous frame was
  let failed = false;
  let disposed = false;

  function fail() {
    if (failed || disposed) return;
    failed = true;
    cancelAnimationFrame(frame);
    frame = 0;
    onFail?.();
  }

  // Trouble in here must never reach the page: it means the flat drawing takes over.
  const safely = (run) => (...args) => {
    if (failed || disposed) return;
    try {
      run(...args);
    } catch {
      fail();
    }
  };

  function build(name) {
    const { parts, pose, play } = (BUILDERS[name] ?? BUILDERS.dime)(paints);
    const posed = new Group();
    posed.rotation.set(...pose);
    posed.add(parts);
    const holder = new Group(); // moved by coming and going only
    holder.add(posed);
    holder.visible = false;
    leaning.add(holder);
    // away: 1 is off to the right, 0 in place, -1 off to the left. played: the entrance, 0 to 1.
    return { holder, play, away: 1, from: 1, to: 1, clock: 0, played: 0 };
  }

  const inPlace = (item) => item.away === item.to && (item !== current || item.played === 1);
  const leanDone = () => lean.x === lean.toX && lean.y === lean.toY;
  const still = () => leanDone() && [...items.values()].every(inPlace);

  function place(item) {
    const { holder, away } = item;
    const side = Math.abs(away);
    holder.visible = side < 1;
    if (!holder.visible) return;
    // It shrinks as it goes, so it is gone before the edge of the canvas could cut it off.
    holder.scale.setScalar(Math.max(0.001, 1 - side));
    holder.position.set(away * travel, side * (1 - side) * 0.9, 0);
    holder.rotation.set(0, away * 2.2, away * -0.35);
    item.play(item.played);
  }

  function draw() {
    if (!(size.width > 0 && size.height > 0)) return;
    items.forEach(place);
    leaning.rotation.set(lean.y * LEAN, lean.x * LEAN, 0);
    renderer.render(scene, camera);
  }

  function advance(ms) {
    for (const item of items.values()) {
      if (item.away !== item.to) {
        item.clock += ms;
        const entering = item === current;
        const t = Math.min(1, item.clock / (entering ? ARRIVE_MS : LEAVE_MS));
        item.away = t === 1 ? item.to : item.from + (item.to - item.from) * (entering ? easeOut(t) : t * t);
      }
      if (item === current) item.played = Math.min(1, item.played + ms / ENTER_MS);
    }
    const follow = 1 - Math.exp(-ms / LEAN_MS);
    lean.x += (lean.toX - lean.x) * follow;
    lean.y += (lean.toY - lean.y) * follow;
    if (Math.hypot(lean.toX - lean.x, lean.toY - lean.y) < 0.004) Object.assign(lean, { x: lean.toX, y: lean.toY });
  }

  // Everything where it ends up, at once.
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = null;
    for (const item of items.values()) {
      item.away = item.to;
      if (item === current) item.played = 1;
    }
    Object.assign(lean, { x: lean.toX, y: lean.toY });
    draw();
  }

  const tick = safely((now) => {
    frame = 0;
    advance(last === null ? 16 : Math.min(MAX_STEP_MS, Math.max(0, now - last)));
    last = now;
    draw();
    if (still()) last = null;
    else frame = requestAnimationFrame(tick);
  });

  function move() {
    if (!moving || document.hidden) finish();
    else if (!frame && !still()) frame = requestAnimationFrame(tick);
  }

  function send(item, to) {
    if (item.to === to) return;
    Object.assign(item, { from: item.away, to, clock: 0 });
  }

  // Changes on the way are fine: whatever is moving goes on from where it is.
  const show = safely((name) => {
    if (!items.has(name)) items.set(name, build(name));
    const next = items.get(name);
    if (next === current) return;
    if (current) send(current, -1);
    current = next;
    if (Math.abs(next.away) === 1) Object.assign(next, { away: 1, to: 1, played: 0 }); // out of sight: start over
    send(next, 0);
    move();
  });

  const resize = safely((width, height) => {
    if (width === size.width && height === size.height) return;
    size = { width, height };
    if (!(width > 0 && height > 0)) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    // Far enough back for the object to fit the narrower way.
    camera.aspect = width / height;
    const tall = Math.tan((FOV * Math.PI) / 360);
    const narrow = Math.atan(tall * Math.min(1, camera.aspect));
    camera.position.z = ROOM / Math.sin(narrow);
    camera.updateProjectionMatrix();
    travel = Math.min(ROOM * 1.6, camera.position.z * tall * camera.aspect);
    draw(); // at once, because a new size empties the canvas
  });

  function applyColors() {
    const palette = paletteFrom(readColor);
    for (const [name, color] of Object.entries(palette)) paints[name].color.set(color);
  }
  const recolor = safely(() => {
    applyColors();
    draw();
  });

  const setMoving = safely((next) => {
    if (next === moving) return;
    moving = next;
    if (moving) return;
    Object.assign(lean, { toX: 0, toY: 0 });
    finish();
  });

  // Where the mouse is, from -1 to 1 both ways.
  const leanTo = safely((x, y) => {
    if (!moving) return;
    Object.assign(lean, { toX: x, toY: y });
    move();
  });

  // Browsers pause frames in a hidden tab; don't come back to half an entrance.
  const stopIfHidden = safely(() => {
    if (document.hidden && !still()) finish();
  });

  function handleLost(event) {
    event.preventDefault();
    fail();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', stopIfHidden);
    // First, because releasing the context below would otherwise look like losing it.
    canvas.removeEventListener('webglcontextlost', handleLost);
    const shapes = new Set();
    scene.traverse((part) => part.geometry && shapes.add(part.geometry));
    [...shapes, ...Object.values(paints), key].forEach((item) => item.dispose());
    reflections?.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
  }

  canvas.addEventListener('webglcontextlost', handleLost);
  document.addEventListener('visibilitychange', stopIfHidden);
  try {
    renderer.toneMapping = NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 1, far: 12 });
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    scene.add(key, createLight(FILL), createLight(RIM), new AmbientLight(AMBIENT.color, AMBIENT.strength));
    reflections = createReflections(renderer);
    scene.environment = reflections.texture;
    paints = createPaints(paletteFrom(readColor));
    applyColors();
  } catch (error) {
    dispose();
    throw error;
  }

  return { show, resize, recolor, setMoving, lean: leanTo, dispose };
}
