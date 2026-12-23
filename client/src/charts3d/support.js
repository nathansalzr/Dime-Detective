// What this device can do, and what the user chose, for the 3D charts.
// Every browser feature is checked before use: old browsers and the test environment
// lack some of them, and there the charts simply stay flat.

import { loadMotion, motionAllowed } from '../lib/motion.js';

const SLOW_KEY = 'dime-detective:3d-slow';
const choiceKey = (id) => `dime-detective:3d:${id}`;

// Storage can be unavailable (private windows, blocked site data), so every read and
// write is wrapped, as in lib/themes.js.
export function loadChoice(id) {
  try {
    const saved = localStorage.getItem(choiceKey(id));
    return saved === 'on' || saved === 'off' ? saved : null;
  } catch {
    return null;
  }
}

export function saveChoice(id, choice) {
  try {
    localStorage.setItem(choiceKey(id), choice);
  } catch {
    // Not saved; the choice still applies until the page is left.
  }
}

// Set after 3D ran too slowly, so it doesn't start by itself again in this session.
export function rememberSlow() {
  try {
    sessionStorage.setItem(SLOW_KEY, '1');
  } catch {
    // Not saved; worst case, 3D is tried once more.
  }
}

function wasSlow() {
  try {
    return sessionStorage.getItem(SLOW_KEY) !== null;
  } catch {
    return false;
  }
}

// The app's Motion setting, which follows the device unless the user chose otherwise.
export const prefersReducedMotion = () => !motionAllowed();

// Opens a test context and releases it at once: browsers allow only a few at a time.
function canOpenWebGL2(options) {
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', options);
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function hasWebGL2() {
  return canOpenWebGL2();
}

// Tested once, for both charts. Without graphics hardware the browser says no here.
let fastWebGL2 = null;
function hasFastWebGL2() {
  fastWebGL2 ??= canOpenWebGL2({ failIfMajorPerformanceCaveat: true });
  return fastWebGL2;
}

// May 3D start without being asked? The WebGL test comes last because it costs the most.
export function shouldAutoStart() {
  if (prefersReducedMotion()) return false;
  // Browsers without `connection` count as unknown, not slow.
  const { saveData, effectiveType } = navigator.connection ?? {};
  if (saveData || ['slow-2g', '2g', '3g'].includes(effectiveType)) return false;
  if (wasSlow() && loadMotion() !== 'on') return false;
  return hasFastWebGL2();
}
