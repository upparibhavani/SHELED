import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { AuthContext } from './useAuth';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [checkInDefaults, setCheckInDefaults] = useState({
    intervalSeconds: 300,
    gracePeriodSeconds: 60,
  });
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    try {
      const [healthRes, meRes] = await Promise.allSettled([
        apiRequest('/health'),
        apiRequest('/auth/me'),
      ]);

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
        if (healthRes.value.checkInDefaults) {
          setCheckInDefaults(healthRes.value.checkInDefaults);
        }
      }

      if (meRes.status === 'fulfilled') {
        setSession(meRes.value.session);
        if (meRes.value.checkInDefaults) {
          setCheckInDefaults(meRes.value.checkInDefaults);
        }
      } else {
        setSession(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadSession();
    })();
  }, [loadSession]);

  const login = useCallback(async (username, password) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setSession(res.session);
    if (res.checkInDefaults) setCheckInDefaults(res.checkInDefaults);
    return res.session;
  }, []);

  const terminateSession = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      setSession(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        checkInDefaults,
        health,
        loading,
        refreshSession: loadSession,
        login,
        terminateSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
