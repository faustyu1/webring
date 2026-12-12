import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import type { AdminSite, AuditLogItem, RingSettings } from "@webring/shared";
import { ArrowDown, ArrowUp, ArrowUpRight, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../lib/api";
import { PageShell } from "../components/PageShell";

type Tab = "pending" | "ring" | "logs" | "settings";

export function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>("pending");
  const [sites, setSites] = useState<AdminSite[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [settings, setSettings] = useState<RingSettings | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, lRes, cfgRes] = await Promise.all([
        apiFetch<{ sites: AdminSite[] }>("/api/v1/admin/sites"),
        apiFetch<{ logs: AuditLogItem[] }>("/api/v1/admin/audit-log"),
        apiFetch<{ settings: RingSettings }>("/api/v1/admin/settings"),
      ]);
      setSites(sRes.sites);
      setLogs(lRes.logs);
      setSettings(cfgRes.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data");
    }
  };

  useEffect(() => {
    if (user?.role === "admin") loadAll();
  }, [user]);

  if (authLoading) {
    return (
      <PageShell title="Admin">
        <p className="text-sm text-neutral-500">Loading…</p>
      </PageShell>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") {
    return (
      <PageShell title="Admin">
        <p className="text-sm text-neutral-500">Admin access required.</p>
      </PageShell>
    );
  }

  const pending = sites.filter((s) => s.moderationStatus === "pending");
  const ring = sites
    .filter((s) => s.moderationStatus === "approved" || s.moderationStatus === "suspended")
    .sort((a, b) => (a.position ?? 9999) - (b.position ?? 9999));

  const approve = async (id: string) => {
    const res = await apiFetch<{ site: AdminSite }>(`/api/v1/admin/sites/${id}/approve`, {
      method: "POST",
    });
    setNotice(`Approved: ${res.site.title} (#${res.site.position})`);
    await loadAll();
  };

  const reject = async (id: string) => {
    const reason = prompt("Rejection reason:");
    if (!reason || reason.trim().length < 2) return;
    await apiFetch(`/api/v1/admin/sites/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason: reason.trim() }),
    });
    setNotice("Submission rejected.");
    await loadAll();
  };

  const move = async (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= ring.length) return;
    const copy = [...ring];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    await apiFetch("/api/v1/admin/sites/reorder", {
      method: "PATCH",
      body: JSON.stringify({ orderedIds: copy.map((s) => s.id) }),
    });
    await loadAll();
  };

  const toggleSuspend = async (site: AdminSite) => {
    const action = site.moderationStatus === "suspended" ? "unsuspend" : "suspend";
    await apiFetch(`/api/v1/admin/sites/${site.id}/${action}`, { method: "POST" });
    await loadAll();
  };

  const checkOne = async (id: string) => {
    await apiFetch(`/api/v1/admin/sites/${id}/check`, { method: "POST" });
    await loadAll();
  };

  const checkAll = async () => {
    const res = await apiFetch<{ checked: number }>("/api/v1/admin/check-all", { method: "POST" });
    setNotice(`Checked ${res.checked} sites.`);
    await loadAll();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this site permanently?")) return;
    await apiFetch(`/api/v1/admin/sites/${id}`, { method: "DELETE" });
    await loadAll();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await apiFetch<{ settings: RingSettings }>("/api/v1/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(settings),
    });
    setSettings(res.settings);
    setNotice("Settings saved.");
  };

  return (
    <PageShell title="Admin">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800/80 pb-3">
          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                ["pending", `Pending (${pending.length})`],
                ["ring", `Ring (${ring.length})`],
                ["logs", "Logs"],
                ["settings", "Settings"],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`cursor-pointer rounded px-2.5 py-1.5 font-medium transition ${
                  tab === id
                    ? "bg-neutral-100 text-neutral-950"
                    : "text-neutral-500 hover:bg-neutral-900 hover:text-neutral-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button onClick={checkAll} className="wr-btn wr-btn-sm">
            Check all
          </button>
        </div>

        {notice && <p className="text-xs text-emerald-400">{notice}</p>}
        {error && <p className="text-xs text-red-400">{error}</p>}

        {tab === "pending" && (
          <div className="flex flex-col gap-4">
            {pending.length === 0 ? (
              <p className="text-sm text-neutral-500">No pending submissions.</p>
            ) : (
              pending.map((site) => (
                <div
                  key={site.id}
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-sm">
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-neutral-100 no-underline hover:text-neutral-400"
                      >
                        {site.title}
                        <ArrowUpRight className="h-3.5 w-3.5 text-neutral-600" />
                      </a>
                      <span className="text-xs text-neutral-500">
                        {site.ownerUsername ? `@${site.ownerUsername}` : site.ownerFirstName}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500">{site.url}</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button onClick={() => approve(site.id)} className="wr-btn wr-btn-primary wr-btn-sm">
                      Approve
                    </button>
                    <button onClick={() => reject(site.id)} className="wr-btn wr-btn-sm">
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "ring" && (
          <div className="flex flex-col gap-3">
            {ring.map((site, idx) => (
              <div
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex gap-0.5">
                    <button
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                      className="cursor-pointer rounded p-1 text-neutral-500 hover:bg-neutral-900 hover:text-neutral-100 disabled:opacity-25"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      disabled={idx === ring.length - 1}
                      onClick={() => move(idx, 1)}
                      className="cursor-pointer rounded p-1 text-neutral-500 hover:bg-neutral-900 hover:text-neutral-100 disabled:opacity-25"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="font-mono text-xs text-neutral-500">#{site.position}</span>
                  <a
                    href={site.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-neutral-100 no-underline hover:text-neutral-400"
                  >
                    {site.title}
                  </a>
                  <span
                    className={`text-xs ${
                      site.healthStatus === "online" ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {site.healthStatus}
                  </span>
                  {site.moderationStatus === "suspended" && (
                    <span className="text-xs text-neutral-500">(paused)</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button onClick={() => checkOne(site.id)} className="wr-btn wr-btn-sm">
                    Ping
                  </button>
                  <button onClick={() => toggleSuspend(site)} className="wr-btn wr-btn-sm">
                    {site.moderationStatus === "suspended" ? "Resume" : "Pause"}
                  </button>
                  <button
                    onClick={() => remove(site.id)}
                    className="wr-btn wr-btn-sm text-neutral-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "logs" && (
          <ul className="flex flex-col gap-2.5 text-xs">
            {logs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <span className="font-medium text-neutral-200">{log.actorName}</span>
                  <code className="text-neutral-400">{log.action}</code>
                  {log.details && <span className="text-neutral-500">{log.details}</span>}
                </div>
                <span className="text-neutral-600">
                  {new Date(log.createdAt).toLocaleString("en-US")}
                </span>
              </li>
            ))}
          </ul>
        )}

        {tab === "settings" && settings && (
          <form onSubmit={saveSettings} className="max-w-md space-y-3">
            <div>
              <label className="mb-1 block text-xs text-neutral-400">Ring name</label>
              <input
                value={settings.ringName}
                onChange={(e) => setSettings({ ...settings, ringName: e.target.value })}
                className="wr-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-neutral-400">
                Health check interval (sec)
              </label>
              <input
                type="number"
                min={30}
                value={settings.healthCheckIntervalSec}
                onChange={(e) =>
                  setSettings({ ...settings, healthCheckIntervalSec: Number(e.target.value) })
                }
                className="wr-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-neutral-400">
                Failures before marking offline
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.failThreshold}
                onChange={(e) =>
                  setSettings({ ...settings, failThreshold: Number(e.target.value) })
                }
                className="wr-input"
              />
            </div>
            <button type="submit" className="wr-btn wr-btn-primary">
              Save
            </button>
          </form>
        )}
      </div>
    </PageShell>
  );
}
