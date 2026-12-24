import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

// For a form that sends an email to a typed address. Put <BotCheck {...check.widget} /> in
// the form, send `token` with it as botToken, and call restart() after every try, because
// each token works only once. Without a site key (in development) there is no check.
export function useBotCheck() {
  const [siteKey, setSiteKey] = useState(null);
  const [token, setToken] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .get('/bot-check')
      .then((data) => current && setSiteKey(data?.siteKey ?? null))
      .catch(() => {}); // the server says what is wrong when the form is sent
    return () => {
      current = false;
    };
  }, [round]);

  return {
    token: token || undefined,
    waiting: siteKey !== null && token === '',
    restart() {
      setToken('');
      setRound((n) => n + 1);
    },
    widget: { siteKey, round, onToken: setToken },
  };
}

export const STILL_CHECKING = "Still checking that you're a person. Try again in a moment.";
