import { useEffect, useState } from "react";
import type { PublicSite } from "@webring/shared";
import { ArrowUpRight } from "lucide-react";
import { apiFetch } from "../lib/api";
import { PageShell } from "../components/PageShell";
import { SiteIcon } from "../components/SiteIcon";

interface RingResponse {
  ring: {
    name: string;
    description: string;
    totalApproved: number;
    totalOnline: number;
  };
  sites: PublicSite[];
}

export function HomePage() {
  const [data, setData] = useState<RingResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<RingResponse>("/api/v1/ring")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  return (
    <PageShell title={data?.ring.name ?? "Webring"}>
      {loading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : !data || data.sites.length === 0 ? (
        <p className="text-sm text-neutral-500">No sites in the ring yet.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {data.sites.map((site) => {
            const isOffline = site.healthStatus === "offline";
            return (
              <li key={site.id} className="flex items-center gap-3">
                <SiteIcon url={site.url} title={site.title} dimmed={isOffline} />

                <a
                  href={site.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={site.description || site.url}
                  className={`group inline-flex items-center gap-1 text-[16px] no-underline transition ${
                    isOffline
                      ? "text-neutral-600 line-through decoration-neutral-700"
                      : "text-neutral-100 hover:text-neutral-400"
                  }`}
                >
                  <span>{site.title}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-neutral-600 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-neutral-400" />
                </a>

                {isOffline && (
                  <span className="text-xs text-neutral-600">offline</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}
