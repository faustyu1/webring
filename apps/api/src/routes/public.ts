import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import { sites } from "../db/schema";
import { config } from "../config";
import { requireSiteApiKey, type AppEnv } from "../middleware/auth";
import {
  getApprovedSites,
  getRingSettings,
  getSiteNeighbors,
  recordTransition,
  toMySite,
} from "../services/ring";

export const publicApiRoutes = new Hono<AppEnv>();
export const redirectRoutes = new Hono<AppEnv>();

// --- Direct HTTP 302 redirects for zero-JS HTML links ---
redirectRoutes.get("/:siteKey/:direction", async (c) => {
  const { siteKey, direction } = c.req.param();
  if (direction !== "prev" && direction !== "next" && direction !== "random") {
    return c.json({ error: "Направление должно быть prev, next или random" }, 400);
  }

  const db = c.get("db");
  const neighbors = await getSiteNeighbors(db, siteKey);
  if (!neighbors) {
    return c.redirect(config.webUrl, 302);
  }

  const target = neighbors[direction];
  if (!target) {
    return c.redirect(config.webUrl, 302);
  }

  await recordTransition(db, neighbors.current.id, target.id);
  return c.redirect(target.url, 302);
});

// --- Open JSON API (/api/v1/ring/...) ---
publicApiRoutes.get("/", async (c) => {
  const db = c.get("db");
  const onlineOnly = c.req.query("online_only") === "true";
  const [ringSettings, ringSites] = await Promise.all([
    getRingSettings(db),
    getApprovedSites(db, onlineOnly),
  ]);

  return c.json({
    ring: {
      name: ringSettings.ringName,
      description: ringSettings.ringDescription,
      totalApproved: ringSites.length,
      totalOnline: ringSites.filter((s) => s.healthStatus === "online").length,
    },
    sites: ringSites,
  });
});

publicApiRoutes.get("/stats", async (c) => {
  const db = c.get("db");
  const [ringSettings, allApproved, clickTotals] = await Promise.all([
    getRingSettings(db),
    getApprovedSites(db, false),
    db
      .select({
        totalTransitions: sql<number>`COALESCE(SUM(${sites.clicksOut}), 0)`,
      })
      .from(sites)
      .where(eq(sites.moderationStatus, "approved")),
  ]);

  return c.json({
    ringName: ringSettings.ringName,
    totalSites: allApproved.length,
    onlineSites: allApproved.filter((s) => s.healthStatus === "online").length,
    offlineSites: allApproved.filter((s) => s.healthStatus === "offline").length,
    totalTransitions: Number(clickTotals[0]?.totalTransitions ?? 0),
  });
});

publicApiRoutes.get("/random", async (c) => {
  const db = c.get("db");
  const online = await getApprovedSites(db, true);
  if (online.length === 0) {
    return c.json({ error: "В кольце пока нет доступных сайтов" }, 404);
  }
  const excludeKey = c.req.query("exclude");
  const pool = excludeKey ? online.filter((s) => s.siteKey !== excludeKey) : online;
  const pick = (pool.length > 0 ? pool : online)[
    Math.floor(Math.random() * (pool.length > 0 ? pool.length : online.length))
  ];
  return c.json({ site: pick });
});

publicApiRoutes.get("/sites/:siteKey", async (c) => {
  const db = c.get("db");
  const neighbors = await getSiteNeighbors(db, c.req.param("siteKey"));
  if (!neighbors) {
    return c.json({ error: "Сайт не найден в кольце" }, 404);
  }
  return c.json(neighbors);
});

publicApiRoutes.get("/sites/:siteKey/neighbors", async (c) => {
  const db = c.get("db");
  const neighbors = await getSiteNeighbors(db, c.req.param("siteKey"));
  if (!neighbors) {
    return c.json({ error: "Сайт не найден в кольце" }, 404);
  }
  return c.json({
    current: {
      siteKey: neighbors.current.siteKey,
      position: neighbors.current.position,
      title: neighbors.current.title,
      url: neighbors.current.url,
      healthStatus: neighbors.current.healthStatus,
    },
    prev: neighbors.prev
      ? {
          siteKey: neighbors.prev.siteKey,
          position: neighbors.prev.position,
          title: neighbors.prev.title,
          url: neighbors.prev.url,
        }
      : null,
    next: neighbors.next
      ? {
          siteKey: neighbors.next.siteKey,
          position: neighbors.next.position,
          title: neighbors.next.title,
          url: neighbors.next.url,
        }
      : null,
    random: neighbors.random
      ? {
          siteKey: neighbors.random.siteKey,
          position: neighbors.random.position,
          title: neighbors.random.title,
          url: neighbors.random.url,
        }
      : null,
    totalOnline: neighbors.totalOnline,
  });
});

// --- Server-to-server endpoint authenticated with the site's secret API key ---
publicApiRoutes.get("/self", requireSiteApiKey, async (c) => {
  const db = c.get("db");
  const apiSite = c.get("apiSite")!;
  const neighbors = await getSiteNeighbors(db, apiSite.siteKey);
  return c.json({
    site: toMySite(apiSite),
    neighbors,
  });
});
