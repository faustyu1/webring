import { Hono } from "hono";
import { asc, desc, eq } from "drizzle-orm";
import {
  RejectSiteSchema,
  ReorderSitesSchema,
  UpdateSettingsSchema,
} from "@webring/shared";
import { sites, users } from "../db/schema";
import { requireAdmin, type AppEnv } from "../middleware/auth";
import { generateApiKey } from "../services/crypto";
import { checkAllApprovedSites, checkSingleSite } from "../services/health";
import {
  getNextRingPosition,
  getRecentAuditLogs,
  getRingSettings,
  toAdminSite,
  updateRingSettings,
  writeAuditLog,
} from "../services/ring";

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireAdmin);

adminRoutes.get("/sites", async (c) => {
  const db = c.get("db");
  const statusFilter = c.req.query("status");

  const rows = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .orderBy(asc(sites.position), desc(sites.createdAt));

  let list = rows.map((r) => toAdminSite(r.site, r.owner));
  if (statusFilter === "offline") {
    list = list.filter((s) => s.moderationStatus === "approved" && s.healthStatus === "offline");
  } else if (
    statusFilter === "pending" ||
    statusFilter === "approved" ||
    statusFilter === "rejected" ||
    statusFilter === "suspended"
  ) {
    list = list.filter((s) => s.moderationStatus === statusFilter);
  }

  return c.json({ sites: list });
});

adminRoutes.post("/sites/:id/approve", async (c) => {
  const db = c.get("db");
  const admin = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.id, siteId))
    .limit(1);

  if (!found[0]) {
    return c.json({ error: "Сайт не найден" }, 404);
  }

  const existing = found[0].site;
  const now = new Date().toISOString();
  const position = existing.position ?? (await getNextRingPosition(db));

  let issuedRawKey: string | null = null;
  let apiKeyHash = existing.apiKeyHash;
  let apiKeyPrefix = existing.apiKeyPrefix;

  if (!apiKeyHash) {
    const key = generateApiKey();
    issuedRawKey = key.raw;
    apiKeyHash = key.hash;
    apiKeyPrefix = key.prefix;
  }

  await db
    .update(sites)
    .set({
      moderationStatus: "approved",
      rejectionReason: null,
      position,
      apiKeyHash,
      apiKeyPrefix,
      // Optimistically mark online on approval; background checker will verify
      healthStatus: existing.healthStatus === "unknown" ? "online" : existing.healthStatus,
      updatedAt: now,
    })
    .where(eq(sites.id, siteId));

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "site.approved",
    targetSiteId: siteId,
    details: `${existing.title} → место #${position}`,
  });

  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({
    site: toAdminSite(updated, found[0].owner),
    issuedApiKey: issuedRawKey,
  });
});

adminRoutes.post("/sites/:id/reject", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = RejectSiteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Укажите причину отклонения" }, 400);
  }

  const db = c.get("db");
  const admin = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.id, siteId))
    .limit(1);

  if (!found[0]) {
    return c.json({ error: "Сайт не найден" }, 404);
  }

  await db
    .update(sites)
    .set({
      moderationStatus: "rejected",
      rejectionReason: parsed.data.reason,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(sites.id, siteId));

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "site.rejected",
    targetSiteId: siteId,
    details: `${found[0].site.title}: ${parsed.data.reason}`,
  });

  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ site: toAdminSite(updated, found[0].owner) });
});

adminRoutes.post("/sites/:id/suspend", async (c) => {
  const db = c.get("db");
  const admin = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.id, siteId))
    .limit(1);

  if (!found[0]) return c.json({ error: "Сайт не найден" }, 404);

  await db
    .update(sites)
    .set({ moderationStatus: "suspended", updatedAt: new Date().toISOString() })
    .where(eq(sites.id, siteId));

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "site.suspended",
    targetSiteId: siteId,
    details: found[0].site.title,
  });

  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ site: toAdminSite(updated, found[0].owner) });
});

adminRoutes.post("/sites/:id/unsuspend", async (c) => {
  const db = c.get("db");
  const admin = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.id, siteId))
    .limit(1);

  if (!found[0]) return c.json({ error: "Сайт не найден" }, 404);

  await db
    .update(sites)
    .set({ moderationStatus: "approved", updatedAt: new Date().toISOString() })
    .where(eq(sites.id, siteId));

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "site.unsuspended",
    targetSiteId: siteId,
    details: found[0].site.title,
  });

  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ site: toAdminSite(updated, found[0].owner) });
});

adminRoutes.patch("/sites/reorder", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = ReorderSitesSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Передайте orderedIds" }, 400);
  }

  const db = c.get("db");
  const admin = c.get("user")!;
  const now = new Date().toISOString();

  for (let i = 0; i < parsed.data.orderedIds.length; i++) {
    await db
      .update(sites)
      .set({ position: i + 1, updatedAt: now })
      .where(eq(sites.id, parsed.data.orderedIds[i]));
  }

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "ring.reordered",
    details: `Обновлён порядок (${parsed.data.orderedIds.length} сайтов)`,
  });

  return c.json({ ok: true });
});

adminRoutes.post("/sites/:id/check", async (c) => {
  const db = c.get("db");
  const siteId = c.req.param("id");

  const found = await db
    .select({ site: sites, owner: users })
    .from(sites)
    .innerJoin(users, eq(sites.ownerId, users.id))
    .where(eq(sites.id, siteId))
    .limit(1);

  if (!found[0]) return c.json({ error: "Сайт не найден" }, 404);

  const result = await checkSingleSite(db, found[0].site, { immediateOffline: true });
  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ result, site: toAdminSite(updated, found[0].owner) });
});

adminRoutes.post("/check-all", async (c) => {
  const db = c.get("db");
  const count = await checkAllApprovedSites(db);
  return c.json({ checked: count });
});

adminRoutes.delete("/sites/:id", async (c) => {
  const db = c.get("db");
  const admin = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
  if (!found[0]) return c.json({ error: "Сайт не найден" }, 404);

  await db.delete(sites).where(eq(sites.id, siteId));
  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "site.deleted_by_admin",
    targetSiteId: siteId,
    details: found[0].title,
  });

  return c.json({ ok: true });
});

adminRoutes.get("/audit-log", async (c) => {
  const db = c.get("db");
  const logs = await getRecentAuditLogs(db, 60);
  return c.json({ logs });
});

adminRoutes.get("/settings", async (c) => {
  const db = c.get("db");
  return c.json({ settings: await getRingSettings(db) });
});

adminRoutes.patch("/settings", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Неверные настройки", details: parsed.error.flatten() }, 400);
  }

  const db = c.get("db");
  const admin = c.get("user")!;
  const next = await updateRingSettings(db, parsed.data);

  await writeAuditLog(db, {
    actorId: admin.id,
    actorName: admin.username ? `@${admin.username}` : admin.firstName,
    action: "settings.updated",
    details: JSON.stringify(parsed.data),
  });

  return c.json({ settings: next });
});
