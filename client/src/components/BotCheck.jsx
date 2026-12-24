import { useEffect, useRef, useState } from 'react';
import { loadTurnstile } from '../lib/turnstile.js';

// Cloudflare's "are you a person" box. Most people only see it tick itself. A new `round`
// starts a new check; onToken gets the token, or '' when it runs out.
export default function BotCheck({ siteKey, round, onToken }) {
  const boxRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!siteKey) return undefined;
    let current = true;
    let turnstile;
    let id;
    const fail = () => {
      if (!current) return;
      onToken('');
      setFailed(true);
    };
    loadTurnstile().then((loaded) => {
      if (!current) return;
      turnstile = loaded;
      id = turnstile.render(boxRef.current, {
        sitekey: siteKey,
        // the wide box is at least 300px; a little over still fits in the card's padding
        size: boxRef.current.clientWidth < 280 ? 'compact' : 'flexible',
        theme: document.documentElement.style.colorScheme || 'auto',
        callback(token) {
          setFailed(false);
          onToken(token);
        },
        'expired-callback': () => onToken(''),
        'error-callback'() {
          fail();
          return true; // handled here, so Cloudflare doesn't also log it
        },
      });
    }).catch(fail);
    return () => {
      current = false;
      if (id !== undefined) turnstile.remove(id);
    };
  }, [siteKey, round, onToken]);

  if (!siteKey) return null;
  return (
    <div className="bot-check">
      <div ref={boxRef} />
      {failed && (
        <p className="field__hint" role="status">
          The check that you&apos;re a person couldn&apos;t load. Turn off any ad blocker for this page, or try another browser, then reload.
        </p>
      )}
    </div>
  );
}
