import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api } from './api';
import type { SigninResponse } from './types';

const TOKEN_KEY = 'freevie.host.token';

type AuthContextValue = {
  ready: boolean;
  token: string | null;
  authenticated: boolean;
  hostConfigured: boolean | null;
  signIn: (password: string) => Promise<SigninResponse>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [hostConfigured, setHostConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      let stored: string | null = null;
      try {
        stored = await AsyncStorage.getItem(TOKEN_KEY);
      } catch {
        stored = null;
      }
      if (stored) {
        try {
          const session = await api.session(stored);
          if (!active) return;
          setHostConfigured(session.hostConfigured);
          if (session.authenticated) {
            setToken(stored);
          } else {
            await AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
          }
        } catch {
          if (!active) return;
          setToken(stored);
        }
      } else {
        try {
          const session = await api.session();
          if (active) setHostConfigured(session.hostConfigured);
        } catch {
          // The deployment may be temporarily unreachable; let screens handle errors.
        }
      }
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (password: string) => {
    const result = await api.signin(password);
    try {
      await AsyncStorage.setItem(TOKEN_KEY, result.token);
    } catch {
      // Session still works for this app run when storage is unavailable.
    }
    setToken(result.token);
    setHostConfigured(true);
    return result;
  }, []);

  const signOut = useCallback(async () => {
    setToken(null);
    try {
      await AsyncStorage.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage errors on sign out.
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      token,
      authenticated: Boolean(token),
      hostConfigured,
      signIn,
      signOut,
    }),
    [ready, token, hostConfigured, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
