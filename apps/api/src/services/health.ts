import { eq } from "drizzle-orm";
import type { AppDb } from "../db";
import { sites, type SiteRow } from "../db/schema";
import { config } from "../config";
import { getRingSettings, writeAuditLog } from "./ring";

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/,
  /^\[?fc/i,
  /^\[?fd/i,
  /^\[?fe80:/i,
];

export function isUrlSafeToProbe(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname;
    if (!host) return false;
    return !PRIVATE_HOST_PATTERNS.some((re) => re.test(host));
  } catch {
    return false;
  }
}

export interface HealthProbeResult {
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  error?: string;
}

export async function probeUrl(
  url: string,
  timeoutMs: number = config.healthCheckTimeoutMs
): Promise<HealthProbeResult> {
  if (!isUrlSafeToProbe(url)) {
    return {
      ok: false,
      httpStatus: null,
      latencyMs: 0,
      error: "Blocked private or invalid URL",
    };
  }

  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "WebringHealthBot/1.0" },
    });

    // Some static hosts reject HEAD with 405/403 — fall back to GET
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: { "User-Agent": "WebringHealthBot/1.0" },
      });
    }

    const latencyMs = Math.round(performance.now() - startedAt);
    const ok = res.status >= 200 && res.status < 400;
    return { ok, httpStatus: res.status, latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      ok: false,
      httpStatus: null,
      latencyMs,
      error: err instanceof Error ? err.message : "Network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkSingleSite(
  db: AppDb,
  site: SiteRow,
  options?: { immediateOffline?: boolean; probe?: typeof probeUrl }
): Promise<{
  healthStatus: "online" | "offline";
  httpStatus: number | null;
  latencyMs: number;
  failCount: number;
}> {
  const probe = options?.probe ?? probeUrl;
  const ringSettings = await getRingSettings(db);
  const threshold = options?.immediateOffline ? 1 : ringSettings.failThreshold;
  const result = await probe(site.url);
  const now = new Date().toISOString();

  let newStatus: "online" | "offline";
  let newFailCount: number;

  if (result.ok) {
    newStatus = "online";
    newFailCount = 0;
  } else {
    newFailCount = site.failCount + 1;
    newStatus = newFailCount >= threshold ? "offline" : site.healthStatus === "offline" ? "offline" : "online";
    // If site was never online yet ('unknown'), mark offline immediately on failure
    if (site.healthStatus === "unknown") {
      newStatus = "offline";
    }
  }

  await db
    .update(sites)
    .set({
      healthStatus: newStatus,
      failCount: newFailCount,
      lastHttpStatus: result.httpStatus,
      lastLatencyMs: result.latencyMs,
      lastCheckedAt: now,
      lastOnlineAt: result.ok ? now : site.lastOnlineAt,
      updatedAt: now,
    })
    .where(eq(sites.id, site.id));

  if (site.healthStatus !== newStatus) {
    await writeAuditLog(db, {
      actorName: "HealthChecker",
      action: newStatus === "online" ? "site.recovered" : "site.went_offline",
      targetSiteId: site.id,
      details: `${site.title} (${site.url}) → ${newStatus} (HTTP ${result.httpStatus ?? "ERR"})`,
    });
  }

  return {
    healthStatus: newStatus,
    httpStatus: result.httpStatus,
    latencyMs: result.latencyMs,
    failCount: newFailCount,
  };
}

export async function checkAllApprovedSites(db: AppDb): Promise<number> {
  const approved = await db
    .select()
    .from(sites)
    .where(eq(sites.moderationStatus, "approved"));

  // Check in small parallel batches of 5 to avoid flooding sockets
  const batchSize = 5;
  for (let i = 0; i < approved.length; i += batchSize) {
    const batch = approved.slice(i, i + batchSize);
    await Promise.all(batch.map((site) => checkSingleSite(db, site)));
  }

  return approved.length;
}

export function startHealthChecker(db: AppDb): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleNext = async () => {
    if (stopped) return;
    const { healthCheckIntervalSec } = await getRingSettings(db);
    const delayMs = Math.max(30_000, healthCheckIntervalSec * 1000);
    timer = setTimeout(async () => {
      try {
        await checkAllApprovedSites(db);
      } catch (err) {
        console.error("[HealthChecker] error:", err);
      } finally {
        scheduleNext();
      }
    }, delayMs);
  };

  scheduleNext();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
