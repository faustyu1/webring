import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import type { MySite } from "@webring/shared";
import { ArrowUpRight, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../lib/api";
import { PageShell } from "../components/PageShell";
import { WidgetBuilder } from "../components/WidgetBuilder";

export function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [sites, setSites] = useState<MySite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [freshApiKey, setFreshApiKey] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [openWidgetId, setOpenWidgetId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadSites = async () => {
    try {
      const res = await apiFetch<{ sites: MySite[] }>("/api/v1/me/sites");
      setSites(res.sites);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sites");
    }
  };

  useEffect(() => {
    if (user) loadSites();
  }, [user]);

  if (authLoading) {
    return (
      <PageShell title="Dashboard">
        <p className="text-sm text-neutral-500">Loading…</p>
      </PageShell>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/me/sites", {
        method: "POST",
        body: JSON.stringify({ title, url, description, tags: [] }),
      });
      setTitle("");
      setUrl("");
      setDescription("");
      await loadSites();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit site");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRotateKey = async (siteId: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ apiKey: string }>(`/api/v1/me/sites/${siteId}/rotate-key`, {
        method: "POST",
      });
      setFreshApiKey(res.apiKey);
      await loadSites();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rotate API key");
    }
  };

  const handleCheck = async (siteId: string) => {
    setError(null);
    setCheckingId(siteId);
    try {
      await apiFetch(`/api/v1/me/sites/${siteId}/check`, { method: "POST" });
      await loadSites();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Health check failed");
    } finally {
      setCheckingId(null);
    }
  };

  const handleDelete = async (siteId: string) => {
    if (!confirm("Remove this site from the webring?")) return;
    await apiFetch(`/api/v1/me/sites/${siteId}`, { method: "DELETE" });
    await loadSites();
  };

  return (
    <PageShell title="Dashboard">
      <div className="space-y-8">
        {error && (
          <p className="rounded border border-red-900/60 bg-red-950/30 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}

        {freshApiKey && (
          <div className="rounded border border-neutral-800 bg-[#121212] p-3 text-xs">
            <div className="flex items-center justify-between text-neutral-300">
              <span>New API key (copy now — shown only once):</span>
              <button
                type="button"
                onClick={() => setFreshApiKey(null)}
                className="cursor-pointer text-neutral-500 underline hover:text-neutral-200"
              >
                hide
              </button>
            </div>
            <code className="mt-2 block break-all rounded border border-neutral-800 bg-[#0a0a0a] p-2 font-mono text-neutral-100">
              {freshApiKey}
            </code>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 border-b border-neutral-800/80 pb-6">
          <h2 className="text-sm font-medium text-neutral-200">Submit a site</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Site title"
              className="wr-input"
            />
            <input
              required
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="wr-input"
            />
          </div>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description (optional)"
            className="wr-input"
          />
          <button
            type="submit"
            disabled={submitting}
            className="wr-btn wr-btn-primary disabled:opacity-50"
          >
            {submitting ? "Submitting…" : "Submit for review"}
          </button>
        </form>

        <section className="flex flex-col gap-5">
          {sites.length === 0 ? (
            <p className="text-sm text-neutral-500">You haven&apos;t submitted any sites yet.</p>
          ) : (
            sites.map((site) => (
              <div key={site.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {site.position !== null && (
                        <span className="font-mono text-xs text-neutral-500">
                          #{site.position}
                        </span>
                      )}
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-neutral-100 no-underline hover:text-neutral-400"
                      >
                        {site.title}
                        <ArrowUpRight className="h-3.5 w-3.5 text-neutral-600" />
                      </a>
                      <span className="text-xs text-neutral-500">· {site.moderationStatus}</span>
                      {site.moderationStatus === "approved" && (
                        <span
                          className={`text-xs ${
                            site.healthStatus === "online" ? "text-emerald-400" : "text-red-400"
                          }`}
                        >
                          · {site.healthStatus}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap gap-3 font-mono text-xs text-neutral-500">
                      <span>key: {site.siteKey}</span>
                      {site.apiKeyPrefix && <span>api: {site.apiKeyPrefix}…</span>}
                      <span>
                        {site.clicksIn} in / {site.clicksOut} out
                      </span>
                    </div>

                    {site.rejectionReason && (
                      <p className="mt-1.5 text-xs text-red-400">
                        Rejected: {site.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {site.moderationStatus === "approved" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCheck(site.id)}
                          disabled={checkingId === site.id}
                          className="wr-btn wr-btn-sm"
                        >
                          {checkingId === site.id ? "…" : "Ping"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotateKey(site.id)}
                          className="wr-btn wr-btn-sm"
                        >
                          API key
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenWidgetId(openWidgetId === site.id ? null : site.id)
                          }
                          className="wr-btn wr-btn-sm"
                        >
                          Embed
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(site.id)}
                      className="wr-btn wr-btn-sm text-neutral-500 hover:text-red-400"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {openWidgetId === site.id && site.moderationStatus === "approved" && (
                  <WidgetBuilder siteKey={site.siteKey} />
                )}
              </div>
            ))
          )}
        </section>
      </div>
    </PageShell>
  );
}
