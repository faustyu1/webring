import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PublicSite } from "@webring/shared";
import { ArrowUpRight } from "lucide-react";
import { apiFetch } from "../lib/api";
import { PageShell } from "../components/PageShell";
import { SiteIcon } from "../components/SiteIcon";

interface RingResponse {
  ring: {
    name: string;
    totalApproved: number;
    totalOnline: number;
  };
  sites: PublicSite[];
}

export function HealthPage() {
  const [data, setData] = useState<RingResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<RingResponse>("/api/v1/ring")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  return (
    <PageShell title="Health">
      <p className="mb-6 text-sm leading-relaxed text-neutral-500">
        Live availability of ring members. Unreachable sites are skipped during ring traversal while
        keeping their slot, and return automatically once back online.
      </p>

      {loading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : !data || data.sites.length === 0 ? (
        <p className="text-sm text-neutral-500">No sites to check.</p>
      ) : (
        <ul className="flex flex-col gap-5">
          {data.sites.map((site) => {
            const isOnline = site.healthStatus === "online";
            return (
              <li key={site.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <SiteIcon url={site.url} title={site.title} size="sm" dimmed={!isOnline} />

                    <a
                      href={site.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium text-neutral-100 no-underline hover:text-neutral-400"
                    >
                      <span>{site.title}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-neutral-600" />
                    </a>

                    <span className="font-mono text-xs text-neutral-500">#{site.position}</span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isOnline ? "bg-emerald-500" : "bg-red-500"
                      }`}
                    />
                    <span className={isOnline ? "text-neutral-300" : "text-red-400"}>
                      {isOnline ? "OK" : "DOWN"}
                    </span>
                    {isOnline && site.lastLatencyMs !== null && (
                      <span className="text-neutral-500">{site.lastLatencyMs}ms</span>
                    )}
                  </span>
                </div>

                {!isOnline && (
                  <p className="mt-1 pl-[26px] text-xs text-neutral-500">
                    Unreachable — skipped in ring navigation, slot #{site.position} preserved.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 text-sm text-neutral-500">
        <Link to="/" className="no-underline hover:text-neutral-100">
          ← Back
        </Link>
      </p>
    </PageShell>
  );
}
