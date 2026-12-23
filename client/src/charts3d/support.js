// Can this device show the 3D charts well? Every browser feature is checked before use: old
// browsers and the test environment lack some of them, and there the charts stay flat.

const SLOW_KEY = 'dime-detective:3d-slow';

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

// Opens a test context and releases it at once: browsers allow only a few at a time.
function canOpenWebGL2() {
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

// Tested once, for both charts. Without graphics hardware the browser says no here.
let fastWebGL2 = null;
function hasFastWebGL2() {
  fastWebGL2 ??= canOpenWebGL2();
  return fastWebGL2;
}

// The WebGL test comes last because it costs the most.
export function canShow3D() {
  // Browsers without `connection` count as unknown, not slow.
  const { saveData, effectiveType } = navigator.connection ?? {};
  if (saveData || ['slow-2g', '2g', '3g'].includes(effectiveType)) return false;
  if (wasSlow()) return false;
  return hasFastWebGL2();
}
