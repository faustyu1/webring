import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { CreateSiteSchema, UpdateSiteSchema } from "@webring/shared";
import { sites } from "../db/schema";
import { requireAuth, type AppEnv } from "../middleware/auth";
import { generateApiKey, generateId, generateSiteKey } from "../services/crypto";
import { checkSingleSite } from "../services/health";
import { toMySite, writeAuditLog } from "../services/ring";

const manualCheckCooldown = new Map<string, number>();
const COOLDOWN_MS = 60_000;

export const meRoutes = new Hono<AppEnv>();

meRoutes.use("*", requireAuth);

meRoutes.get("/sites", async (c) => {
  const db = c.get("db");
  const user = c.get("user")!;
  const rows = await db
    .select()
    .from(sites)
    .where(eq(sites.ownerId, user.id))
    .orderBy(desc(sites.createdAt));

  return c.json({ sites: rows.map((r) => toMySite(r, user)) });
});

meRoutes.post("/sites", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = CreateSiteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Проверьте поля формы", details: parsed.error.flatten() },
      400
    );
  }

  const db = c.get("db");
  const user = c.get("user")!;
  const now = new Date().toISOString();
  const id = generateId();
  const siteKey = generateSiteKey();

  const newRow = {
    id,
    ownerId: user.id,
    siteKey,
    apiKeyHash: null,
    apiKeyPrefix: null,
    position: null,
    title: parsed.data.title,
    url: parsed.data.url,
    description: parsed.data.description,
    tagsJson: JSON.stringify(parsed.data.tags),
    bannerUrl: parsed.data.bannerUrl || null,
    moderationStatus: "pending" as const,
    rejectionReason: null,
    healthStatus: "unknown" as const,
    failCount: 0,
    lastHttpStatus: null,
    lastLatencyMs: null,
    lastCheckedAt: null,
    lastOnlineAt: null,
    clicksIn: 0,
    clicksOut: 0,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(sites).values(newRow);
  await writeAuditLog(db, {
    actorId: user.id,
    actorName: user.username ? `@${user.username}` : user.firstName,
    action: "site.submitted",
    targetSiteId: id,
    details: `${parsed.data.title} (${parsed.data.url})`,
  });

  return c.json({ site: toMySite(newRow, user) }, 201);
});

meRoutes.patch("/sites/:id", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = UpdateSiteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Проверьте поля формы", details: parsed.error.flatten() },
      400
    );
  }

  const db = c.get("db");
  const user = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, user.id)))
    .limit(1);

  const existing = found[0];
  if (!existing) {
    return c.json({ error: "Сайт не найден" }, 404);
  }

  const now = new Date().toISOString();
  const urlChanged = parsed.data.url !== undefined && parsed.data.url !== existing.url;

  const updates: Partial<typeof sites.$inferInsert> = {
    updatedAt: now,
  };
  if (parsed.data.title !== undefined) updates.title = parsed.data.title;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description;
  if (parsed.data.tags !== undefined) updates.tagsJson = JSON.stringify(parsed.data.tags);
  if (parsed.data.bannerUrl !== undefined) updates.bannerUrl = parsed.data.bannerUrl || null;
  if (urlChanged) {
    updates.url = parsed.data.url;
    // If site was rejected and user edits it, allow re-submission to moderation
    if (existing.moderationStatus === "rejected") {
      updates.moderationStatus = "pending";
      updates.rejectionReason = null;
    }
  } else if (existing.moderationStatus === "rejected") {
    updates.moderationStatus = "pending";
    updates.rejectionReason = null;
  }

  await db.update(sites).set(updates).where(eq(sites.id, siteId));
  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ site: toMySite(updated, user) });
});

meRoutes.delete("/sites/:id", async (c) => {
  const db = c.get("db");
  const user = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, user.id)))
    .limit(1);

  if (!found[0]) {
    return c.json({ error: "Сайт не найден" }, 404);
  }

  await db.delete(sites).where(eq(sites.id, siteId));
  await writeAuditLog(db, {
    actorId: user.id,
    actorName: user.username ? `@${user.username}` : user.firstName,
    action: "site.deleted_by_owner",
    targetSiteId: siteId,
    details: found[0].title,
  });

  return c.json({ ok: true });
});

meRoutes.post("/sites/:id/rotate-key", async (c) => {
  const db = c.get("db");
  const user = c.get("user")!;
  const siteId = c.req.param("id");

  const found = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, user.id)))
    .limit(1);

  const site = found[0];
  if (!site) {
    return c.json({ error: "Сайт не найден" }, 404);
  }
  if (site.moderationStatus !== "approved") {
    return c.json({ error: "API-ключ доступен только для одобренных сайтов" }, 400);
  }

  const key = generateApiKey();
  await db
    .update(sites)
    .set({
      apiKeyHash: key.hash,
      apiKeyPrefix: key.prefix,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(sites.id, siteId));

  return c.json({
    apiKey: key.raw,
    apiKeyPrefix: key.prefix,
    note: "Сохраните этот ключ сейчас — повторно он не отобразится.",
  });
});

meRoutes.post("/sites/:id/check", async (c) => {
  const db = c.get("db");
  const user = c.get("user")!;
  const siteId = c.req.param("id");

  const last = manualCheckCooldown.get(siteId) ?? 0;
  if (Date.now() - last < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - (Date.now() - last)) / 1000);
    return c.json({ error: `Подождите ${waitSec} сек. перед следующей проверкой` }, 429);
  }

  const found = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, user.id)))
    .limit(1);

  if (!found[0]) {
    return c.json({ error: "Сайт не найден" }, 404);
  }

  manualCheckCooldown.set(siteId, Date.now());
  const result = await checkSingleSite(db, found[0], { immediateOffline: true });
  const updated = (await db.select().from(sites).where(eq(sites.id, siteId)).limit(1))[0];
  return c.json({ result, site: toMySite(updated, user) });
});
