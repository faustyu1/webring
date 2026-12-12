import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { AuthUser, TelegramAuthPayload } from "@webring/shared";
import { apiFetch } from "../lib/api";

interface AuthConfig {
  telegramBotUsername: string | null;
  telegramConfigured: boolean;
  devAuthEnabled: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  authConfig: AuthConfig;
  loading: boolean;
  refreshUser: () => Promise<void>;
  loginWithTelegram: (payload: TelegramAuthPayload) => Promise<void>;
  loginDev: (role: "admin" | "member") => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig>({
    telegramBotUsername: null,
    telegramConfigured: false,
    devAuthEnabled: true,
  });
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const [meRes, cfgRes] = await Promise.all([
        apiFetch<{ user: AuthUser | null }>("/api/v1/auth/me"),
        apiFetch<AuthConfig>("/api/v1/auth/config"),
      ]);
      setUser(meRes.user);
      setAuthConfig(cfgRes);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const loginWithTelegram = async (payload: TelegramAuthPayload) => {
    const res = await apiFetch<{ user: AuthUser }>("/api/v1/auth/telegram", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setUser(res.user);
  };

  const loginDev = async (role: "admin" | "member") => {
    const res = await apiFetch<{ user: AuthUser }>("/api/v1/auth/dev", {
      method: "POST",
      body: JSON.stringify({ role }),
    });
    setUser(res.user);
  };

  const logout = async () => {
    await apiFetch("/api/v1/auth/logout", { method: "POST" });
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authConfig,
        loading,
        refreshUser,
        loginWithTelegram,
        loginDev,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
