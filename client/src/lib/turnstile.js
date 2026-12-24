// Cloudflare's own script for the bot check. It has to come from their address, and only
// the pages that need it load it.
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading = null;

export function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      script.remove();
      reject(new Error('The bot check was blocked'));
    };
    document.head.append(script);
  }).finally(() => {
    loading = null; // after a failure, the next try loads it again
  });
  return loading;
}
