import { createContext, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from '../api/client.js';
import { applyTheme, saveTheme } from '../lib/themes.js';

const AuthContext = createContext(null);

// US-3 (T16): the one place that knows who is logged in. Any component can call
// useAuth() to read the user or to log in, sign up, or log out.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // 'loading' until /auth/me answers, so a refresh doesn't flash the login page
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));

    let ignore = false;
    // The session cookie survives a refresh; ask the server who it belongs to.
    api
      .get('/auth/me')
      .then((data) => {
        if (!ignore) setUser(data.user);
      })
      .catch(() => {
        if (!ignore) setUser(null);
      })
      .finally(() => {
        if (!ignore) setStatus('ready');
      });
    return () => {
      ignore = true;
    };
  }, []);

  // US-10 AC2: a theme saved on the account wins over this browser's, on any device.
  // It's also copied into this browser, so the login page uses it next time too.
  const accountTheme = user?.theme;
  useEffect(() => {
    if (!accountTheme) return;
    applyTheme(accountTheme);
    saveTheme(accountTheme);
  }, [accountTheme]);

  // Settings: change the name and/or theme (PATCH /api/auth/me) and keep the header in sync.
  async function updateProfile(changes) {
    const data = await api.patch('/auth/me', changes);
    setUser(data.user);
    return data.user;
  }

  async function login(email, password) {
    const data = await api.post('/auth/login', { email, password });
    setUser(data.user);
  }

  // `token` comes from the link in the sign-up email
  async function finishSignup(token, name, password) {
    const data = await api.post('/auth/signup/finish', { token, name, password });
    setUser(data.user);
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      // even if the request fails, this browser shouldn't act logged in
      setUser(null);
    }
  }

  return <AuthContext.Provider value={{ user, status, login, finishSignup, logout, updateProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
