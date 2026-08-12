import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api/client';
import { useToast } from '@/context/ToastContext';

const AuthContext = createContext(null);

const IDLE_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes
const IDLE_CHECK_INTERVAL_MS = 5000;
const ACTIVITY_WRITE_THROTTLE_MS = 5000;
const ACTIVITY_KEY = 'specrate_last_activity';
const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'wheel'];

function decodeJwt(token) {
  try {
    const payload = token.split('.')[1];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function readStoredAuth() {
  const token = localStorage.getItem('specrate_token');
  const raw = localStorage.getItem('specrate_user');
  return { token, user: raw ? JSON.parse(raw) : null };
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [{ token, user }, setAuth] = useState(readStoredAuth);

  const applyAuth = useCallback((newToken, newUser) => {
    if (newToken && newUser) {
      localStorage.setItem('specrate_token', newToken);
      localStorage.setItem('specrate_user', JSON.stringify(newUser));
    } else {
      localStorage.removeItem('specrate_token');
      localStorage.removeItem('specrate_user');
      localStorage.removeItem(ACTIVITY_KEY);
    }
    setAuth({ token: newToken, user: newUser });
  }, []);

  async function login(identifier, password) {
    const { token: newToken, user: newUser } = await api.auth.login({ identifier, password });
    applyAuth(newToken, newUser);
    return newUser;
  }

  function logout() {
    applyAuth(null, null);
  }

  // Cross-tab sync: logging in or out in one tab updates every other open tab of this
  // app (same browser), so switching between tabs never shows a stale session — either
  // still "logged in" after logging out elsewhere, or stuck on the login screen after
  // logging in elsewhere.
  useEffect(() => {
    function onStorage(e) {
      if (e.key !== 'specrate_token' && e.key !== 'specrate_user') return;
      const next = readStoredAuth();
      setAuth(next);
      if (!next.token && !window.location.pathname.startsWith('/login')) {
        navigate('/login');
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [navigate]);

  // Proactive expiry: log out the moment the JWT expires rather than waiting for the
  // next API call to 401 — an idle tab would otherwise keep showing a "logged in" UI
  // for a session that's already dead server-side.
  useEffect(() => {
    if (!token) return;
    const payload = decodeJwt(token);
    if (!payload?.exp) return;
    const msRemaining = payload.exp * 1000 - Date.now();
    if (msRemaining <= 0) {
      logout();
      return;
    }
    const timer = setTimeout(() => {
      logout();
      navigate('/login');
    }, msRemaining);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Revalidate on focus: switching back to this tab from another application (or
  // another browser tab) re-checks the session against the server, catching a token
  // that expired while away or a role/active-status change made by an admin elsewhere.
  useEffect(() => {
    if (!token) return;
    function revalidate() {
      if (document.visibilityState !== 'visible') return;
      api.auth.me()
        .then((freshUser) => {
          localStorage.setItem('specrate_user', JSON.stringify(freshUser));
          setAuth((prev) => ({ ...prev, user: freshUser }));
        })
        .catch(() => { /* a 401 here is already handled globally by the API client */ });
    }
    document.addEventListener('visibilitychange', revalidate);
    window.addEventListener('focus', revalidate);
    return () => {
      document.removeEventListener('visibilitychange', revalidate);
      window.removeEventListener('focus', revalidate);
    };
  }, [token]);

  // Idle timeout: sign off automatically after 3 minutes with no mouse/keyboard/touch
  // activity in ANY tab. Last-activity is recorded in localStorage (not component state)
  // so a background tab sitting untouched doesn't force a logout while the user is
  // actively working in a different tab of the same session.
  useEffect(() => {
    if (!token) return;

    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    let lastWrite = Date.now();

    function recordActivity() {
      const now = Date.now();
      if (now - lastWrite < ACTIVITY_WRITE_THROTTLE_MS) return;
      lastWrite = now;
      localStorage.setItem(ACTIVITY_KEY, String(now));
    }

    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));

    const interval = setInterval(() => {
      const last = Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now();
      if (Date.now() - last >= IDLE_TIMEOUT_MS) {
        logout();
        toast('Signed out due to inactivity', { variant: 'error' });
        navigate('/login');
      }
    }, IDLE_CHECK_INTERVAL_MS);

    return () => {
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, recordActivity));
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const isAdmin = user?.role === 'Admin';

  return (
    <AuthContext.Provider value={{ token, user, isAdmin, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
