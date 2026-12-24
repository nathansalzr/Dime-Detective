// The guide's objects, built from plain Three.js shapes. Each builder gets the shared paints
// and returns { parts, pose, play }:
//   parts  the meshes, standing upright around (0, 0, 0) and about 1.4 from middle to edge
//   pose   [x, y, z] in radians, how the finished object is turned towards you
//   play   puts the moving parts where they are at moment t of the entrance (0 to 1);
//          play(1) is the finished object, and the only thing shown with motion off
import { CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, Path, Shape, TorusGeometry, Vector2 } from 'three';

const TAU = Math.PI * 2;

// ---------- timing ----------
const clamp = (t) => Math.max(0, Math.min(1, t));
const between = (t, from, to) => clamp((t - from) / (to - from)); // one part's share of the entrance
export const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t;
const overshoot = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; // a little past the end, then back

// ---------- shapes ----------
function roundedRect(width, height, radius, x = 0, y = 0) {
  const [l, r, b, t] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2];
  const shape = new Shape();
  shape.moveTo(l + radius, b);
  shape.lineTo(r - radius, b).quadraticCurveTo(r, b, r, b + radius);
  shape.lineTo(r, t - radius).quadraticCurveTo(r, t, r - radius, t);
  shape.lineTo(l + radius, t).quadraticCurveTo(l, t, l, t - radius);
  shape.lineTo(l, b + radius).quadraticCurveTo(l, b, l + radius, b);
  return shape;
}

// Thickens a drawing (or several) from z = 0 to z = depth. The bevel catches the light.
function thicken(shape, depth, { bevel = 0.02, steps = 2, curve = 5 } = {}) {
  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel, // so the drawing's own size stays the outside
    bevelSegments: steps,
    curveSegments: curve,
  });
  return geometry.translate(0, 0, bevel);
}

const slab = (width, height, depth, radius = 0.05, bevel = 0.02) => thicken(roundedRect(width, height, radius), depth, { bevel });

// A round plate facing you, from its profile: pairs of [radius, z] from back to front.
const turned = (profile, sides = 72) => new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), sides).rotateX(Math.PI / 2).rotateZ(Math.PI);

function mesh(geometry, paint, x = 0, y = 0, z = 0) {
  const made = new Mesh(geometry, paint);
  made.position.set(x, y, z);
  made.castShadow = true;
  made.receiveShadow = true;
  return made;
}

function group(...children) {
  const made = new Group();
  made.add(...children);
  return made;
}

// ---------- the dime itself, big or in a stack ----------
function milledEdge(radius, thick, teeth) {
  const points = Array.from({ length: teeth * 2 }, (_, i) => {
    const angle = (i / (teeth * 2)) * TAU;
    const r = i % 2 ? radius : radius * 0.985;
    return new Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
  });
  return thicken(new Shape(points), thick, { bevel: 0 }).translate(0, 0, -thick / 2);
}

// Both faces: a sunken field inside a raised, rounded rim.
function coinFaces(radius, thick) {
  const [field, top] = [thick / 2 - thick * 0.12, thick / 2 + thick * 0.06];
  const front = [
    [radius * 0.965, thick / 2 - 0.01],
    [radius * 0.955, top - 0.005],
    [radius * 0.93, top],
    [radius * 0.89, top],
    [radius * 0.87, top - 0.005],
    [radius * 0.85, field + 0.004],
    [radius * 0.84, field],
    [radius * 0.8, field],
    [0, field],
  ];
  return turned([...front.map(([r, z]) => [r, -z]).reverse(), ...front]);
}

// ---------- the objects ----------
function dime(paint) {
  const R = 1.4;
  const THICK = 0.3;
  const FACE = THICK / 2 - THICK * 0.12;

  const beads = Array.from({ length: 56 }, (_, i) => {
    const angle = (i / 56) * TAU;
    return new Shape().absarc(Math.cos(angle) * R * 0.79, Math.sin(angle) * R * 0.79, 0.027, 0, TAU);
  });
  // the magnifying glass, a raised relief like the one on the app's own dime
  const LENS = { x: -0.16, y: 0.18, r: 0.52 };
  const relief = group(
    mesh(new TorusGeometry(LENS.r, 0.085, 14, 56), paint.relief, LENS.x, LENS.y, 0.02),
    mesh(new TorusGeometry(LENS.r * 0.6, 0.04, 10, 20, 1.25), paint.relief, LENS.x, LENS.y),
    mesh(new CapsuleGeometry(0.12, 0.5, 6, 16), paint.relief, 0.5, -0.48, 0.02),
  );
  relief.children[1].rotation.z = 1.75;
  relief.children[2].rotation.z = Math.PI / 4;
  relief.position.z = FACE;

  const coin = group(
    mesh(milledEdge(R, THICK * 0.94, 110), paint.metalDark),
    mesh(coinFaces(R, THICK), paint.metal),
    mesh(thicken(beads, 0.05, { bevel: 0 }), paint.metalDark, 0, 0, FACE - 0.02),
    relief,
  );
  return {
    parts: coin,
    pose: [-0.2, -0.5, 0.04],
    // a toss: one and a half turns, slowing down
    play(t) {
      const left = 1 - easeOut(t);
      coin.rotation.set(left * -1.2, left * -TAU * 1.5, 0);
    },
  };
}

function coins(paint) {
  const R = 0.6;
  const THICK = 0.17;
  const STACKS = [
    { x: -0.68, z: -0.25, count: 7 },
    { x: 0.62, z: -0.2, count: 4 },
    { x: 0.08, z: 0.82, count: 2 },
  ];
  const FALL = 0.8;
  const FLOOR = -0.72;

  const edge = milledEdge(R, THICK * 0.94, 60).rotateX(-Math.PI / 2);
  const faces = coinFaces(R, THICK).rotateX(-Math.PI / 2);
  const all = STACKS.flatMap(({ x, z, count }, stack) =>
    Array.from({ length: count }, (_, i) => {
      const last = stack === 1 && i === count - 1; // one in the accent color, the last to land
      const coin = group(mesh(edge, last ? paint.primaryMetal : paint.metalDark), mesh(faces, last ? paint.primaryMetal : paint.metal));
      // stacked by hand, so not quite straight; the same every time
      coin.position.set(x + Math.sin(i * 2.4 + stack) * 0.035, 0, z + Math.cos(i * 1.7 + stack) * 0.035);
      coin.userData = { rest: FLOOR + THICK * (i + 0.5), order: last ? 99 : i + stack * 0.4 };
      return coin;
    }),
  ).sort((a, b) => a.userData.order - b.userData.order);

  return {
    parts: group(...all),
    pose: [0.5, -0.28, 0],
    play(t) {
      all.forEach((coin, i) => {
        const start = (i / all.length) * 0.68;
        const fall = between(t, start, start + 0.32);
        const down = easeIn(clamp(fall / 0.75));
        const hop = Math.sin(clamp((fall - 0.75) / 0.25) * Math.PI) * 0.06;
        coin.visible = fall > 0;
        coin.position.y = coin.userData.rest + (1 - down) * FALL + hop;
        coin.scale.setScalar(0.3 + 0.7 * easeOut(clamp(fall / 0.4)));
        coin.rotation.x = (1 - down) * 0.7;
      });
    },
  };
}

function budget(paint) {
  const COUNT = 11; // segments on the dial
  const FILLED = 7; // how far this budget is used
  const SWEEP = (250 / 360) * TAU;
  const STEP = SWEEP / COUNT;
  const START = Math.PI / 2 + SWEEP / 2; // angle of the dial's left end
  const GAP = 0.05;

  const wedge = new Shape();
  wedge.absarc(0, 0, 1.17, -STEP / 2 + GAP / 2, STEP / 2 - GAP / 2, false);
  wedge.absarc(0, 0, 0.77, STEP / 2 - GAP, -STEP / 2 + GAP, true);
  const block = thicken(wedge, 0.2, { bevel: 0.025, curve: 8 });

  const tone = (i) => (i === COUNT - 1 ? paint.expense : i < 5 ? paint.income : paint.primary);
  const segments = Array.from({ length: COUNT }, (_, i) => {
    const part = mesh(block, paint.track, 0, 0, 0.02);
    part.rotation.z = START - (i + 0.5) * STEP;
    return part;
  });

  const pointer = new Shape([new Vector2(-0.22, -0.075), new Vector2(0.86, -0.018), new Vector2(0.86, 0.018), new Vector2(-0.22, 0.075)]);
  const needle = mesh(thicken(pointer, 0.07, { bevel: 0.012 }), paint.paper, 0, 0, 0.25);
  const dial = turned([
    [0, -0.2],
    [1.34, -0.2],
    [1.42, -0.14],
    [1.42, 0.1],
    [1.38, 0.15],
    [1.3, 0.15],
    [1.27, 0.12],
  ]);
  const plate = turned([
    [1.29, 0],
    [1.28, 0.02],
    [0, 0.02],
  ]);
  const hub = turned([
    [0.2, 0.02],
    [0.2, 0.32],
    [0.17, 0.37],
    [0, 0.39],
  ], 40);

  return {
    parts: group(mesh(dial, paint.metal), mesh(plate, paint.panel), ...segments, needle, mesh(hub, paint.metal)),
    pose: [-0.22, -0.42, 0],
    play(t) {
      const used = easeOut(between(t, 0.2, 0.95)) * FILLED;
      needle.rotation.z = START - used * STEP;
      segments.forEach((part, i) => {
        const lit = clamp(used - i);
        const limit = i === COUNT - 1; // always marked: that is where the money ends
        part.material = lit > 0 || limit ? tone(i) : paint.track;
        part.scale.z = limit ? 1 : 0.45 + 0.55 * lit;
      });
    },
  };
}

function calendar(paint) {
  const [W, H] = [2.2, 2.3];
  const TOP = H / 2 - 0.05; // the line the pages hang from
  const COLUMNS = [-0.75, -0.25, 0.25, 0.75];
  const ROWS = [0.22, -0.24, -0.7];
  const DUE = { x: 0.25, y: -0.24 }; // the marked day

  const days = ROWS.flatMap((y) => COLUMNS.filter((x) => x !== DUE.x || y !== DUE.y).map((x) => roundedRect(0.34, 0.29, 0.03, x, y - TOP)));
  // the front page and what is printed on it, hinged at the top
  const page = group(
    mesh(slab(W, H, 0.07, 0.07), paint.paper, 0, -TOP, 0),
    mesh(slab(W, 0.56, 0.12, 0.07), paint.primary, 0, H / 2 - 0.28 - TOP, 0.01),
    mesh(thicken(days, 0.035, { bevel: 0.006, steps: 1 }), paint.print, 0, 0, 0.055),
    mesh(slab(0.34, 0.29, 0.06, 0.03, 0.01), paint.expense, DUE.x, DUE.y - TOP, 0.055),
  );
  page.position.set(0, TOP, 0.1);
  const mark = mesh(new TorusGeometry(0.34, 0.05, 12, 48), paint.expense, DUE.x, DUE.y, 0.2);
  mark.scale.set(1.08, 0.94, 1);
  mark.rotation.z = 0.3;

  const ring = new TorusGeometry(0.17, 0.05, 12, 32);
  const rings = [-0.55, 0.55].map((x) => {
    const made = mesh(ring, paint.metal, x, H / 2, 0.08);
    made.rotation.y = Math.PI / 2;
    return made;
  });

  return {
    parts: group(mesh(slab(W + 0.1, H + 0.06, 0.12, 0.09), paint.panel, 0, 0, -0.1), mesh(slab(W, H, 0.05, 0.07), paint.paperShade, 0.03, -0.03, 0.03), page, mark, ...rings),
    pose: [-0.16, -0.45, 0.05],
    // the page falls into place, then the day is ringed
    play(t) {
      page.rotation.x = -Math.abs(1 - overshoot(between(t, 0.1, 0.7))) * 1.9; // bounces off the board behind it
      const ringed = easeIn(between(t, 0.62, 0.95));
      mark.visible = ringed > 0;
      mark.position.z = 0.2 + (1 - ringed) * 0.9;
    },
  };
}

function goal(paint) {
  const BANDS = [
    [1.4, paint.expense],
    [1.08, paint.paper],
    [0.76, paint.expense],
    [0.42, paint.primary],
  ];
  const STEP = 0.07;
  const FROM = [0.62, 0.6, 1]; // the direction the dart comes from
  const LENGTH = 1.25;

  const board = group(
    ...BANDS.map(([radius, tone], i) => {
      const front = i * STEP;
      return mesh(
        turned([
          [0, -0.22],
          [radius - 0.03, -0.22],
          [radius, -0.19],
          [radius, front - 0.02],
          [radius - 0.02, front],
          [0, front],
        ]),
        tone,
      );
    }),
  );

  // Built along +y from its point, then turned to face where it came from.
  const flight = new Shape([new Vector2(0.03, 0), new Vector2(0.24, 0.16), new Vector2(0.24, 0.5), new Vector2(0.03, 0.36)]);
  const flightShape = thicken(flight, 0.03, { bevel: 0.006, steps: 1 });
  const flights = [0, 1, 2, 3].map((i) => {
    const made = mesh(flightShape, paint.income, 0, LENGTH - 0.3, 0);
    made.rotation.y = (i * Math.PI) / 2 + 0.4;
    return made;
  });
  const dart = group(
    mesh(new CylinderGeometry(0.035, 0.012, 0.4, 12), paint.metal, 0, 0.1, 0),
    mesh(new CylinderGeometry(0.075, 0.06, 0.42, 20), paint.metalDark, 0, 0.48, 0),
    mesh(new CylinderGeometry(0.038, 0.038, LENGTH - 0.6, 12), paint.metal, 0, 0.6 + (LENGTH - 0.6) / 2, 0),
    ...flights,
  );
  const far = Math.hypot(...FROM);
  const aim = FROM.map((part) => part / far);
  dart.rotation.order = 'YXZ';
  dart.rotation.set(Math.acos(aim[1]), Math.atan2(aim[0], aim[2]), 0);
  const front = (BANDS.length - 1) * STEP;

  return {
    parts: group(board, dart),
    pose: [-0.12, -0.5, 0],
    play(t) {
      const flown = easeIn(between(t, 0.3, 0.68));
      const away = (1 - flown) * 2.4;
      dart.visible = flown > 0;
      dart.position.set(aim[0] * away, aim[1] * away, front + aim[2] * away);
      // the board gives a little when it is hit
      const hit = between(t, 0.68, 1);
      board.rotation.x = hit > 0 ? Math.sin(hit * TAU) * (1 - hit) * -0.12 : 0;
    },
  };
}

function chart(paint) {
  const BASE = -1.12;
  const WIDTH = 0.6;
  const BARS = [
    { x: -0.82, height: 0.95, tone: paint.expense },
    { x: 0, height: 1.55, tone: paint.primary },
    { x: 0.82, height: 2.3, tone: paint.income },
  ];
  const bars = BARS.map(({ x, height, tone }) => {
    // stands on its base, so it grows upwards
    const bar = mesh(slab(WIDTH, height, WIDTH, 0.03, 0.025).translate(0, height / 2, -WIDTH / 2), tone, x, BASE, 0);
    return bar;
  });
  return {
    parts: group(mesh(slab(2.7, 1.0, 0.16, 0.08).rotateX(-Math.PI / 2), paint.metalDark, 0, BASE - 0.16, 0), ...bars),
    pose: [0.28, -0.48, 0],
    play(t) {
      bars.forEach((bar, i) => {
        bar.scale.y = Math.max(0.001, overshoot(between(t, 0.12 + i * 0.16, 0.62 + i * 0.19)));
      });
    },
  };
}

function folder(paint) {
  const [W, H] = [2.5, 1.65];
  const FLOOR = -0.98;
  const OPEN = 0.5; // how far the cover leans out, in radians
  const RISE = 0.5; // how far the sheet looks out

  const back = new Shape();
  back.moveTo(-W / 2, 0);
  back.lineTo(W / 2, 0).lineTo(W / 2, H).lineTo(-0.15, H).lineTo(-0.32, H + 0.24).lineTo(-W / 2 + 0.1, H + 0.24).lineTo(-W / 2, H + 0.14);

  const lines = [0, 1, 2, 3].map((i) => roundedRect(i === 3 ? 0.7 : 1.05, 0.07, 0.02, i === 3 ? 0.17 : 0.35, 1.52 - i * 0.2));
  const sheet = group(
    mesh(slab(2.1, 1.75, 0.05, 0.03, 0.01), paint.paper, 0, 0.9, 0),
    mesh(thicken(lines, 0.02, { bevel: 0 }), paint.print, 0, 0, 0.045),
    mesh(slab(0.55, 0.68, 0.05, 0.02, 0.01), paint.primary, -0.65, 1.28, 0.04), // the photo clipped to it
    mesh(new CapsuleGeometry(0.035, 0.24, 4, 10), paint.metal, -0.65, 1.63, 0.1),
  );
  const cover = group(
    mesh(slab(W, H - 0.08, 0.07, 0.05), paint.folder, 0, (H - 0.08) / 2, 0),
    mesh(slab(1.15, 0.5, 0.03, 0.02, 0.008), paint.paper, 0, 0.88, 0.065),
    mesh(thicken([roundedRect(0.8, 0.08, 0.02, 0, 0.97), roundedRect(0.5, 0.08, 0.02, -0.15, 0.8)], 0.02, { bevel: 0 }), paint.print, 0, 0, 0.09),
  );
  cover.position.set(0, FLOOR, 0.1);

  return {
    parts: group(mesh(thicken(back, 0.07), paint.folderShade, 0, FLOOR, -0.08), sheet, cover),
    pose: [0.16, -0.42, 0.02],
    play(t) {
      cover.rotation.x = overshoot(between(t, 0.2, 0.75)) * OPEN;
      sheet.position.set(0, FLOOR + 0.05 + easeOut(between(t, 0.4, 1)) * RISE, 0.02);
    },
  };
}

function gear(paint) {
  const TEETH = 8;
  const [TIP, ROOT, HOLE] = [1.42, 1.08, 0.56];
  const DEPTH = 0.42;
  // each tooth: up its side, across its top and down again, a little narrower at the top
  const outline = Array.from({ length: TEETH }, (_, i) =>
    [
      [-0.29, ROOT],
      [-0.18, TIP],
      [-0.06, TIP * 1.012],
      [0.06, TIP * 1.012],
      [0.18, TIP],
      [0.29, ROOT],
      [0.4, ROOT],
      [0.5, ROOT],
      [0.6, ROOT],
    ].map(([share, r]) => {
      const angle = ((i + share) / TEETH) * TAU;
      return new Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
    }),
  ).flat();
  const body = new Shape(outline);
  body.holes.push(new Path().absarc(0, 0, HOLE, 0, TAU, true));

  const ring = turned([
    [HOLE - 0.14, -0.27],
    [HOLE + 0.06, -0.27],
    [HOLE + 0.1, -0.23],
    [HOLE + 0.1, 0.23],
    [HOLE + 0.06, 0.28],
    [HOLE - 0.1, 0.28],
    [HOLE - 0.14, 0.24],
    [HOLE - 0.14, -0.27],
  ]);
  const wheel = group(mesh(thicken(body, DEPTH, { bevel: 0.05, steps: 3, curve: 24 }), paint.metal, 0, 0, -DEPTH / 2), mesh(ring, paint.primary));
  return {
    parts: wheel,
    pose: [-0.2, -0.52, 0],
    play(t) {
      wheel.rotation.z = 0.2 + (1 - overshoot(between(t, 0, 0.95))) * -TAU * 0.6;
    },
  };
}

export const BUILDERS = { dime, coins, budget, calendar, goal, chart, folder, gear };
