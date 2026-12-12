import { and, asc, desc, eq, sql } from "drizzle-orm";
import type {
  AdminSite,
  AuditLogItem,
  MySite,
  PublicSite,
  RingSettings,
  SiteNeighbors,
} from "@webring/shared";
import { auditLogs, settings, sites, users, type SiteRow, type UserRow } from "../db/schema";
import type { AppDb } from "../db";
import { config } from "../config";
import { generateId } from "./crypto";

function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toPublicSite(site: SiteRow, owner?: UserRow | null): PublicSite {
  return {
    id: site.id,
    siteKey: site.siteKey,
    position: site.position,
    title: site.title,
    url: site.url,
    description: site.description,
    tags: parseTags(site.tagsJson),
    bannerUrl: site.bannerUrl,
    healthStatus: site.healthStatus,
    lastCheckedAt: site.lastCheckedAt,
    lastLatencyMs: site.lastLatencyMs,
    ownerUsername: owner?.username ?? null,
  };
}

export function toMySite(site: SiteRow, owner?: UserRow | null): MySite {
  return {
    ...toPublicSite(site, owner),
    moderationStatus: site.moderationStatus,
    rejectionReason: site.rejectionReason,
    apiKeyPrefix: site.apiKeyPrefix,
    failCount: site.failCount,
    lastHttpStatus: site.lastHttpStatus,
    lastOnlineAt: site.lastOnlineAt,
    clicksIn: site.clicksIn,
    clicksOut: site.clicksOut,
    createdAt: site.createdAt,
  };
}

export function toAdminSite(site: SiteRow, owner: UserRow): AdminSite {
  return {
    ...toMySite(site, owner),
    ownerId: owner.id,
    ownerFirstName: owner.firstName,
    ownerTelegramId: owner.telegramId,
  };
}

/**
 * Pure circular ring navigation algorithm.
 * Given all currently online+approved sites sorted by `position ASC` and a target site's position,
 * finds prev/next/random online sites, skipping offline sites seamlessly while preserving positions.
 */
export function computeNeighborsFromList(
  current: PublicSite,
  onlineSorted: PublicSite[]
): SiteNeighbors {
  const others = onlineSorted.filter((s) => s.id !== current.id);
  if (others.length === 0) {
    return {
      current,
      prev: null,
      next: null,
      random: null,
      totalOnline: onlineSorted.length,
    };
  }

  const pos = current.position ?? Number.MAX_SAFE_INTEGER;

  // Next: first online site with position > pos, otherwise wrap around to the first online site
  const next = others.find((s) => (s.position ?? 0) > pos) ?? others[0];

  // Prev: last online site with position < pos, otherwise wrap around to the last online site
  let prev: PublicSite | null = null;
  for (let i = others.length - 1; i >= 0; i--) {
    if ((others[i].position ?? 0) < pos) {
      prev = others[i];
      break;
    }
  }
  if (!prev) {
    prev = others[others.length - 1];
  }

  const random = others[Math.floor(Math.random() * others.length)] ?? null;

  return {
    current,
    prev,
    next,
    random,
    totalOnline: onlineSorted.length,
  };
}

export async function getApprovedSites(
  db: AppDb,
  onlineOnly: boolean = false
): Promise<PublicSite[]> {
  const whereClause = onlineOnly
    ? and(eq(sites.moderationStatus, "approved"), eq(sites.healthStatus, "online"))
    : eq(sites.moderationStatus, "approved");

  const rows = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .leftJoin(users, eq(sites.ownerId, users.id))
    .where(whereClause)
    .orderBy(asc(sites.position), asc(sites.createdAt));

  return rows.map((r) => toPublicSite(r.site, r.owner));
}

export async function getSiteNeighbors(
  db: AppDb,
  siteKey: string
): Promise<SiteNeighbors | null> {
  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .leftJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.siteKey, siteKey))
    .limit(1);

  const row = found[0];
  if (!row || row.site.moderationStatus !== "approved") {
    return null;
  }

  const onlineSorted = await getApprovedSites(db, true);
  const current = toPublicSite(row.site, row.owner);
  return computeNeighborsFromList(current, onlineSorted);
}

export async function getNextRingPosition(db: AppDb): Promise<number> {
  const res = await db
    .select({ maxPos: sql<number | null>`MAX(${sites.position})` })
    .from(sites);
  return (res[0]?.maxPos ?? 0) + 1;
}

export async function recordTransition(
  db: AppDb,
  fromSiteId: string | null,
  toSiteId: string | null
): Promise<void> {
  if (fromSiteId) {
    await db
      .update(sites)
      .set({ clicksOut: sql`${sites.clicksOut} + 1` })
      .where(eq(sites.id, fromSiteId));
  }
  if (toSiteId) {
    await db
      .update(sites)
      .set({ clicksIn: sql`${sites.clicksIn} + 1` })
      .where(eq(sites.id, toSiteId));
  }
}

const DEFAULT_SETTINGS: RingSettings = {
  ringName: "Webring",
  ringDescription: "Independent ring of personal websites, blogs, and projects.",
  healthCheckIntervalSec: Math.round(config.healthCheckIntervalMs / 1000),
  failThreshold: config.healthCheckFailThreshold,
};

export async function getRingSettings(db: AppDb): Promise<RingSettings> {
  const rows = await db.select().from(settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    ringName: map.get("ringName") ?? DEFAULT_SETTINGS.ringName,
    ringDescription: map.get("ringDescription") ?? DEFAULT_SETTINGS.ringDescription,
    healthCheckIntervalSec: Number(
      map.get("healthCheckIntervalSec") ?? DEFAULT_SETTINGS.healthCheckIntervalSec
    ),
    failThreshold: Number(map.get("failThreshold") ?? DEFAULT_SETTINGS.failThreshold),
  };
}

export async function updateRingSettings(
  db: AppDb,
  patch: Partial<RingSettings>
): Promise<RingSettings> {
  const now = new Date().toISOString();
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  for (const [key, value] of entries) {
    await db
      .insert(settings)
      .values({ key, value: String(value), updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: String(value), updatedAt: now },
      });
  }
  return getRingSettings(db);
}

export async function writeAuditLog(
  db: AppDb,
  entry: {
    actorId?: string | null;
    actorName: string;
    action: string;
    targetSiteId?: string | null;
    details?: string | null;
  }
): Promise<void> {
  await db.insert(auditLogs).values({
    id: generateId(),
    actorId: entry.actorId ?? null,
    actorName: entry.actorName,
    action: entry.action,
    targetSiteId: entry.targetSiteId ?? null,
    details: entry.details ?? null,
    createdAt: new Date().toISOString(),
  });
}

export async function getRecentAuditLogs(
  db: AppDb,
  limit: number = 50
): Promise<AuditLogItem[]> {
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    actorName: r.actorName,
    action: r.action,
    targetSiteId: r.targetSiteId,
    details: r.details,
    createdAt: r.createdAt,
  }));
}
