import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

interface PageShellProps {
  title: string;
  children: ReactNode;
  hideFooter?: boolean;
}

export function PageShell({ title, children, hideFooter = false }: PageShellProps) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();

  const navLink = (to: string, label: string) => {
    const active = pathname === to;
    return (
      <Link
        to={to}
        className={`text-xs no-underline transition ${
          active ? "font-medium text-neutral-100" : "text-neutral-500 hover:text-neutral-100"
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <div className="wr-shell">
      <header className="wr-header">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-lg font-semibold tracking-tight text-neutral-100">
            <Link to="/" className="no-underline">
              {title}
            </Link>
          </h1>

          {user ? (
            <div className="flex flex-wrap items-center gap-4">
              {navLink("/dashboard", "Dashboard")}
              {user.role === "admin" && navLink("/admin", "Admin")}
              {navLink("/docs", "API")}
              <button
                type="button"
                onClick={logout}
                className="cursor-pointer text-xs text-neutral-500 transition hover:text-neutral-100"
              >
                Log out
              </button>
            </div>
          ) : (
            pathname !== "/login" && (
              <Link to="/login" className="wr-btn wr-btn-primary wr-btn-sm">
                Log in
              </Link>
            )
          )}
        </div>
      </header>

      <main className="wr-main">{children}</main>

      {!hideFooter && (
        <footer className="wr-footer">
          <Link to="/health">Health</Link>
          <Link to="/docs">API</Link>
          {!user && <Link to="/login">Log in</Link>}
        </footer>
      )}
    </div>
  );
}
