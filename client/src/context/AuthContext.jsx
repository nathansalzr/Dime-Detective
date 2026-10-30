import { createContext, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from '../api/client.js';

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

  async function login(email, password) {
    const data = await api.post('/auth/login', { email, password });
    setUser(data.user);
  }

  async function signup(name, email, password) {
    const data = await api.post('/auth/signup', { name, email, password });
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

  return <AuthContext.Provider value={{ user, status, login, signup, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
