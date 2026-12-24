import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

// The secret part of a link from an email, which comes after the #. It is read once and
// then removed from the address bar, so it isn't left in the history or in a screenshot.
export function useLinkToken() {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => hash.slice(1));

  useEffect(() => {
    if (!hash) return;
    setToken(hash.slice(1)); // also when a second link is opened in the same tab
    navigate(pathname, { replace: true });
  }, [hash, pathname, navigate]);

  return token;
}
