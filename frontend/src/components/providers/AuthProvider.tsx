"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import {
  refreshAccessTokenSingleFlight,
  setSessionInvalidHandler,
} from "@/lib/api/client";
import { tokenStore } from "@/lib/api/tokenStore";
import { clearAllDiagnosticDrafts } from "@/lib/utils/diagnosticStorage";
import type { AuthResponse, UserResponse } from "@/types/api";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthContextValue {
  user: UserResponse | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<UserResponse>;
  register: (email: string, password: string) => Promise<UserResponse>;
  logout: (options?: { allDevices?: boolean }) => Promise<void>;
  refreshUser: () => Promise<UserResponse | null>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = React.useState<UserResponse | null>(null);
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const prevUserIdRef = React.useRef<string | null>(null);

  const clearSessionState = React.useCallback(
    (notifyExpired = false) => {
      tokenStore.clear();
      clearAllDiagnosticDrafts();
      prevUserIdRef.current = null;
      setUser(null);
      setStatus("unauthenticated");
      queryClient.clear();
      if (notifyExpired) {
        toast.error("Your session expired. Please sign in again.");
      }
    },
    [queryClient],
  );

  const applyAuthSuccess = React.useCallback(
    (data: AuthResponse): UserResponse => {
      // Clear any previous account's cached data when switching users.
      if (prevUserIdRef.current && prevUserIdRef.current !== data.user.user_id) {
        queryClient.clear();
      }
      tokenStore.setTokens(data.tokens.access_token, data.tokens.refresh_token);
      prevUserIdRef.current = data.user.user_id;
      setUser(data.user);
      setStatus("authenticated");
      return data.user;
    },
    [queryClient],
  );

  React.useEffect(() => {
    setSessionInvalidHandler(() => {
      clearSessionState(true);
    });
    return () => {
      setSessionInvalidHandler(null);
    };
  }, [clearSessionState]);

  // Restore tab session once on mount if a refresh token exists in sessionStorage.
  React.useEffect(() => {
    let active = true;
    async function restoreSession() {
      const existingRefresh = tokenStore.getRefreshToken();
      if (!existingRefresh) {
        if (active) setStatus("unauthenticated");
        return;
      }

      const refreshed = await refreshAccessTokenSingleFlight();
      if (!active) return;

      if (!refreshed) {
        // Only clear if refreshAccessTokenSingleFlight cleared the token (revoked/expired).
        // If transient network error left token intact, still land unauthenticated safely.
        setUser(null);
        setStatus("unauthenticated");
        return;
      }

      try {
        const me = await api.auth.me();
        if (!active) return;
        prevUserIdRef.current = me.user_id;
        setUser(me);
        setStatus("authenticated");
      } catch {
        if (!active) return;
        tokenStore.clear();
        queryClient.clear();
        setUser(null);
        setStatus("unauthenticated");
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, [queryClient]);

  const login = React.useCallback(
    async (email: string, password: string): Promise<UserResponse> => {
      const data = await api.auth.login({ email, password });
      return applyAuthSuccess(data);
    },
    [applyAuthSuccess],
  );

  const register = React.useCallback(
    async (email: string, password: string): Promise<UserResponse> => {
      const data = await api.auth.register({ email, password });
      return applyAuthSuccess(data);
    },
    [applyAuthSuccess],
  );

  const logout = React.useCallback(
    async (options?: { allDevices?: boolean }) => {
      const refreshToken = options?.allDevices
        ? null
        : tokenStore.getRefreshToken();
      try {
        if (tokenStore.getAccessToken()) {
          await api.auth.logout(refreshToken);
        }
      } catch {
        // Even if the server call fails (e.g., already expired), clear local session.
      } finally {
        clearSessionState(false);
      }
    },
    [clearSessionState],
  );

  const refreshUser = React.useCallback(async (): Promise<UserResponse | null> => {
    try {
      const me = await api.auth.me();
      prevUserIdRef.current = me.user_id;
      setUser(me);
      setStatus("authenticated");
      return me;
    } catch {
      return null;
    }
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, status, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
