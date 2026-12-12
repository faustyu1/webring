import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PageShell } from "../components/PageShell";
import { TelegramLoginButton } from "../components/TelegramLoginButton";

export function LoginPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [user, loading, navigate]);

  return (
    <PageShell title="Log in" hideFooter>
      <div className="my-10 text-center">
        <p className="text-sm text-neutral-400">
          Log in with your Telegram account to manage your sites in the webring.
        </p>

        <div className="mt-6">
          <TelegramLoginButton />
        </div>

        <p className="mt-10 text-sm text-neutral-500">
          <Link to="/" className="no-underline hover:text-neutral-100">
            ← Back
          </Link>
        </p>
      </div>
    </PageShell>
  );
}
