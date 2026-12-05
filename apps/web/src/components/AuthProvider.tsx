"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  authApi,
  organizationsApi,
  setSessionExpiredHandler,
} from "@/lib/api";
import {
  clearStoredTokens,
  getStoredActiveOrgId,
  getStoredTokens,
  setStoredActiveOrgId,
  setStoredTokens,
} from "@/lib/session";
import type { User, UserOrganizationSummary } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  organizations: UserOrganizationSummary[];
  activeOrg: UserOrganizationSummary | null;
  setActiveOrgId: (orgId: string) => void;
  refreshOrganizations: () => Promise<UserOrganizationSummary[]>;
  login: (email: string, password: string) => Promise<User>;
  register: (fullName: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<UserOrganizationSummary[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const syncOrganizations = useCallback(async (): Promise<UserOrganizationSummary[]> => {
    const res = await organizationsApi.listMine();
    setOrganizations(res.organizations);

    const savedId = getStoredActiveOrgId();
    const matched = res.organizations.find((org) => org.id === savedId);
    const nextId = matched?.id ?? res.organizations[0]?.id ?? null;
    setActiveOrgIdState(nextId);
    setStoredActiveOrgId(nextId);

    return res.organizations;
  }, []);

  const clearSessionState = useCallback(() => {
    clearStoredTokens();
    setUser(null);
    setOrganizations([]);
    setActiveOrgIdState(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(clearSessionState);
    return () => setSessionExpiredHandler(null);
  }, [clearSessionState]);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const tokens = getStoredTokens();
      if (!tokens) {
        if (!cancelled) setLoading(false);
        return;
      }

      try {
        const meRes = await authApi.me();
        if (cancelled) return;
        setUser(meRes.user);
        await syncOrganizations();
      } catch {
        if (!cancelled) {
          clearSessionState();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [clearSessionState, syncOrganizations]);

  const setActiveOrgId = useCallback((orgId: string) => {
    setActiveOrgIdState(orgId);
    setStoredActiveOrgId(orgId);
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const res = await authApi.login({ email, password });
      setStoredTokens({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });
      setUser(res.user);
      await syncOrganizations();
      return res.user;
    },
    [syncOrganizations]
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string): Promise<User> => {
      const res = await authApi.register({ fullName, email, password });
      setStoredTokens({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });
      setUser(res.user);
      await syncOrganizations();
      return res.user;
    },
    [syncOrganizations]
  );

  const logout = useCallback(async () => {
    const tokens = getStoredTokens();
    try {
      if (tokens?.refreshToken) {
        await authApi.logout(tokens.refreshToken);
      }
    } catch {
      // Clear local session regardless of server logout response
    } finally {
      clearSessionState();
    }
  }, [clearSessionState]);

  const activeOrg = useMemo(
    () => organizations.find((org) => org.id === activeOrgId) ?? null,
    [organizations, activeOrgId]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      organizations,
      activeOrg,
      setActiveOrgId,
      refreshOrganizations: syncOrganizations,
      login,
      register,
      logout,
    }),
    [
      user,
      loading,
      organizations,
      activeOrg,
      setActiveOrgId,
      syncOrganizations,
      login,
      register,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
