import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { clearToken, getToken, setToken } from '../lib/token.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setTokenState] = useState(() => getToken());
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  // 使用已保存的 token 恢复会话
  useEffect(() => {
    const existing = getToken();
    if (!existing) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    api
      .me(existing)
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        setTokenState(existing);
      })
      .catch((error) => {
        if (cancelled) return;
        // 仅在认证失败时清除 token；网络故障时保留，等下次刷新重试
        if (error?.status === 401 || error?.status === 403) {
          clearToken();
          setTokenState(null);
        }
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((data) => {
    setToken(data.token);
    setTokenState(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await api.login({ email, password });
      return persist(data);
    },
    [persist],
  );

  const register = useCallback(
    async (input) => {
      const data = await api.register(input);
      return persist(data);
    },
    [persist],
  );

  const logout = useCallback(() => {
    clearToken();
    setTokenState(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user && token),
      login,
      register,
      logout,
    }),
    [user, token, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return context;
}
