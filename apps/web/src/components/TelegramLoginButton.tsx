import { useEffect, useRef, useState } from "react";
import type { TelegramAuthPayload } from "@webring/shared";
import { Send } from "lucide-react";
import { useAuth } from "../context/AuthContext";

declare global {
  interface Window {
    __onTelegramAuth?: (user: TelegramAuthPayload) => void;
  }
}

export function TelegramLoginButton() {
  const { authConfig, loginWithTelegram, loginDev } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authConfig.telegramConfigured || !authConfig.telegramBotUsername || !containerRef.current) {
      return;
    }

    window.__onTelegramAuth = async (tgUser: TelegramAuthPayload) => {
      setError(null);
      setBusy(true);
      try {
        await loginWithTelegram(tgUser);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Telegram login failed");
      } finally {
        setBusy(false);
      }
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", authConfig.telegramBotUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "6");
    script.setAttribute("data-onauth", "__onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");

    containerRef.current.innerHTML = "";
    containerRef.current.appendChild(script);

    return () => {
      delete window.__onTelegramAuth;
    };
  }, [authConfig.telegramConfigured, authConfig.telegramBotUsername, loginWithTelegram]);

  const handleDevLogin = async (role: "admin" | "member") => {
    setError(null);
    setBusy(true);
    try {
      await loginDev(role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      {error && <p className="text-xs text-red-400">{error}</p>}

      {authConfig.telegramConfigured ? (
        <div ref={containerRef} className="flex justify-center" />
      ) : (
        <button
          type="button"
          disabled={busy || !authConfig.devAuthEnabled}
          onClick={() => handleDevLogin("member")}
          className="wr-btn wr-btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span>Log in with Telegram</span>
        </button>
      )}

      {authConfig.devAuthEnabled && (
        <div className="flex items-center gap-2.5 text-xs text-neutral-500">
          <span>Dev:</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDevLogin("member")}
            className="cursor-pointer underline hover:text-neutral-200"
          >
            Member
          </button>
          <span>/</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDevLogin("admin")}
            className="cursor-pointer underline hover:text-neutral-200"
          >
            Admin
          </button>
        </div>
      )}
    </div>
  );
}
