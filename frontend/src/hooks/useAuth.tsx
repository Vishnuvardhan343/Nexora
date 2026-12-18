import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Clock, LogOut } from 'lucide-react';
import api from '../services/api';
import { User, UserRole } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  updateUser: (updated: User) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const ROLE_HOME_ROUTES: Record<UserRole, string> = {
  student: '/student/dashboard',
  faculty: '/faculty/dashboard',
  hod: '/hod/dashboard',
  university: '/university/dashboard',
  admin: '/admin/dashboard',
};

const OPEN_TABS_KEY = 'nexora_open_tabs';
const LAST_CLOSED_KEY = 'nexora_last_tab_closed_at';
const SESSION_ACTIVE_KEY = 'nexora_session_active';
const LAST_ACTIVITY_KEY = 'nexora_last_activity_at';
const TAB_ID_SESSION_KEY = 'nexora_tab_id';
const WARNING_WINDOW_SECONDS = 60;

function readOpenTabs(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(OPEN_TABS_KEY) || '{}');
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [id, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && now - ts < 8000) {
        cleaned[id] = ts;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = sessionStorage.getItem('nexora_user');
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('nexora_token'));
  const [loading, setLoading] = useState<boolean>(true);
  const [idleTimeoutSeconds, setIdleTimeoutSeconds] = useState<number>(900); // 15 min default
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);

  const tabIdRef = useRef<string>('');
  const isReloadRef = useRef<boolean>(false);
  const lastHeartbeatSentRef = useRef<number>(0);

  if (!tabIdRef.current) {
    const existingTabId = sessionStorage.getItem(TAB_ID_SESSION_KEY);
    if (existingTabId) {
      tabIdRef.current = existingTabId;
      isReloadRef.current = true;
    } else {
      const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(TAB_ID_SESSION_KEY, newId);
      tabIdRef.current = newId;
      isReloadRef.current = false;
    }
  }

  const clearClientSession = useCallback(() => {
    sessionStorage.removeItem('nexora_token');
    sessionStorage.removeItem('nexora_user');
    localStorage.removeItem(SESSION_ACTIVE_KEY);
    setToken(null);
    setUser(null);
    setIdleWarningSeconds(null);
  }, []);

  const performLogout = useCallback(
    async (reason: 'manual' | 'idle' | 'tabs_closed' = 'manual') => {
      clearClientSession();
      try {
        const bc = new BroadcastChannel('nexora_auth_sync');
        bc.postMessage({ type: 'LOGOUT', reason });
        bc.close();
      } catch {
        // BroadcastChannel unsupported fallback
      }
      try {
        await api.post('/auth/logout');
      } catch {
        // Ignore network errors during logout cleanup
      }
      if (reason !== 'manual' && window.location.pathname !== '/login') {
        window.location.href = `/login?reason=${reason}`;
      }
    },
    [clearClientSession]
  );

  const logout = useCallback(() => {
    void performLogout('manual');
  }, [performLogout]);

  // 1. Register this tab & detect if all previous tabs were closed before reopening
  useEffect(() => {
    const tabId = tabIdRef.current;

    const verifySessionAndTabs = async () => {
      try {
        const cfgRes = await api.get<{ idle_timeout_seconds: number }>('/auth/session-config');
        if (cfgRes.data?.idle_timeout_seconds) {
          setIdleTimeoutSeconds(cfgRes.data.idle_timeout_seconds);
        }
      } catch {
        // Keep default 900s
      }

      const openTabs = readOpenTabs();
      const otherTabsCount = Object.keys(openTabs).filter((k) => k !== tabId).length;
      const lastClosedAt = Number(localStorage.getItem(LAST_CLOSED_KEY) || '0');
      const wasSessionActive = localStorage.getItem(SESSION_ACTIVE_KEY) === 'true';

      // Register current tab immediately
      openTabs[tabId] = Date.now();
      localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(openTabs));

      // If no other tabs were open AND this is not an in-tab F5 reload AND enough time passed since last close,
      // treat all tabs as having been closed and log out cleanly.
      if (
        wasSessionActive &&
        !isReloadRef.current &&
        otherTabsCount === 0 &&
        lastClosedAt > 0 &&
        Date.now() - lastClosedAt > 2500
      ) {
        clearClientSession();
        try {
          await api.post('/auth/logout');
        } catch {
          // Ignore
        }
        setLoading(false);
        const pubPaths = ['/login', '/', '/forgot-password', '/reset-password'];
        if (!pubPaths.includes(window.location.pathname)) {
          window.location.href = '/login?reason=tabs_closed';
        }
        return;
      }

      // Verify HttpOnly session cookie (or tab token) via /auth/me
      try {
        const meRes = await api.get<User>('/auth/me');
        setUser(meRes.data);
        sessionStorage.setItem('nexora_user', JSON.stringify(meRes.data));
        localStorage.setItem(SESSION_ACTIVE_KEY, 'true');
        localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
      } catch {
        clearClientSession();
      } finally {
        setLoading(false);
      }
    };

    verifySessionAndTabs();

    // Keep this tab's heartbeat alive in localStorage
    const tabBeatInterval = window.setInterval(() => {
      const tabs = readOpenTabs();
      tabs[tabId] = Date.now();
      localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(tabs));
    }, 2000);

    const handleTabClose = () => {
      const tabs = readOpenTabs();
      delete tabs[tabId];
      localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(tabs));
      localStorage.setItem(LAST_CLOSED_KEY, String(Date.now()));
    };

    window.addEventListener('pagehide', handleTabClose);
    window.addEventListener('beforeunload', handleTabClose);

    return () => {
      window.clearInterval(tabBeatInterval);
      window.removeEventListener('pagehide', handleTabClose);
      window.removeEventListener('beforeunload', handleTabClose);
    };
  }, [clearClientSession]);

  // 2. Sync logout across all open tabs
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('nexora_auth_sync');
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'LOGOUT') {
          clearClientSession();
          if (window.location.pathname !== '/login') {
            window.location.href = ev.data?.reason && ev.data.reason !== 'manual' ? `/login?reason=${ev.data.reason}` : '/login';
          }
        } else if (ev.data?.type === 'LOGIN' && ev.data?.user) {
          setUser(ev.data.user);
          sessionStorage.setItem('nexora_user', JSON.stringify(ev.data.user));
        }
      };
    } catch {
      // Unsupported
    }
    return () => {
      if (bc) bc.close();
    };
  }, [clearClientSession]);

  // 3. Idle timer + sliding cookie heartbeat + warning countdown
  const recordActivity = useCallback(() => {
    if (!user) return;
    const now = Date.now();
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    setIdleWarningSeconds(null);

    if (now - lastHeartbeatSentRef.current > 45000) {
      lastHeartbeatSentRef.current = now;
      api.post('/auth/heartbeat').catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setIdleWarningSeconds(null);
      return;
    }

    if (!localStorage.getItem(LAST_ACTIVITY_KEY)) {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    }

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    const onActivity = () => recordActivity();
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    const idleInterval = window.setInterval(() => {
      const lastAct = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || String(Date.now()));
      const elapsedSec = Math.floor((Date.now() - lastAct) / 1000);
      const remainingSec = idleTimeoutSeconds - elapsedSec;

      if (remainingSec <= 0) {
        window.clearInterval(idleInterval);
        void performLogout('idle');
      } else if (remainingSec <= WARNING_WINDOW_SECONDS) {
        setIdleWarningSeconds(remainingSec);
      } else {
        setIdleWarningSeconds(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(idleInterval);
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [user, idleTimeoutSeconds, recordActivity, performLogout]);

  const login = async (identifier: string, password: string): Promise<User> => {
    const res = await api.post<{ access_token: string; user: User }>('/auth/login', {
      identifier,
      password,
    });
    const { access_token, user: loggedUser } = res.data;
    sessionStorage.setItem('nexora_token', access_token);
    sessionStorage.setItem('nexora_user', JSON.stringify(loggedUser));
    localStorage.setItem(SESSION_ACTIVE_KEY, 'true');
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    lastHeartbeatSentRef.current = Date.now();
    setToken(access_token);
    setUser(loggedUser);
    try {
      const bc = new BroadcastChannel('nexora_auth_sync');
      bc.postMessage({ type: 'LOGIN', user: loggedUser });
      bc.close();
    } catch {}
    return loggedUser;
  };

  const updateUser = (updated: User) => {
    sessionStorage.setItem('nexora_user', JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, updateUser, logout }}>
      {children}

      {user && idleWarningSeconds !== null && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700">
                <Clock className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A]">Session Expiring Due to Inactivity</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  You will be automatically signed out in{' '}
                  <strong className="text-amber-700">{idleWarningSeconds}s</strong>.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void performLogout('manual')}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
              <button
                type="button"
                onClick={() => recordActivity()}
                className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold"
              >
                Stay Logged In
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
