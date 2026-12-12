import { useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "../components/PageShell";
import { WidgetBuilder } from "../components/WidgetBuilder";

const ENDPOINTS = [
  ["GET", "/go/:siteKey/next", "302 redirect to the next online site in the ring"],
  ["GET", "/go/:siteKey/prev", "302 redirect to the previous online site"],
  ["GET", "/go/:siteKey/random", "302 redirect to a random online site"],
  ["GET", "/api/v1/ring", "List all approved ring members (?online_only=true)"],
  ["GET", "/api/v1/ring/sites/:siteKey/neighbors", "JSON with current site and live neighbors (prev/next/random)"],
  ["GET", "/api/v1/ring/random", "Random online site (JSON)"],
  ["GET", "/api/v1/ring/stats", "Ring statistics"],
  ["GET", "/api/v1/ring/self", "Authenticated member info (X-API-Key header)"],
];

export function DocsPage() {
  const [key, setKey] = useState("founder-hub");

  return (
    <PageShell title="API">
      <div className="space-y-8">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-neutral-200">Embed code</h2>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="site_key"
              className="wr-input max-w-[180px] font-mono text-xs"
            />
          </div>
          <WidgetBuilder siteKey={key || "founder-hub"} />
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-medium text-neutral-200">Public endpoints</h2>
          <ul className="flex flex-col gap-4 text-sm">
            {ENDPOINTS.map(([method, path, desc]) => (
              <li key={path} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="text-neutral-500">{method}</span>
                  <code className="text-neutral-100">{path}</code>
                </div>
                <span className="text-xs text-neutral-500">{desc}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="text-sm text-neutral-500">
          <Link to="/" className="no-underline hover:text-neutral-100">
            ← Back
          </Link>
        </p>
      </div>
    </PageShell>
  );
}
