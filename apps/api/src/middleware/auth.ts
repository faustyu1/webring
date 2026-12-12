import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import { eq } from "drizzle-orm";
import type { AppDb } from "../db";
import { sites, users, type SiteRow, type UserRow } from "../db/schema";
import { sha256Hex, verifySessionToken } from "../services/crypto";

export const SESSION_COOKIE = "wr_session";

export type AppEnv = {
  Variables: {
    db: AppDb;
    user: UserRow | null;
    apiSite: SiteRow | null;
  };
};

export function attachSession() {
  return createMiddleware<AppEnv>(async (c, next) => {
    const db = c.get("db");
    const token = getCookie(c, SESSION_COOKIE);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        const found = await db
          .select()
          .from(users)
          .where(eq(users.id, payload.sub))
          .limit(1);
        c.set("user", found[0] ?? null);
      } else {
        c.set("user", null);
      }
    } else {
      c.set("user", null);
    }
    c.set("apiSite", null);
    await next();
  });
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Требуется авторизация" }, 401);
  }
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Требуется авторизация" }, 401);
  }
  if (user.role !== "admin") {
    return c.json({ error: "Доступ только для администраторов" }, 403);
  }
  await next();
});

export const requireSiteApiKey = createMiddleware<AppEnv>(async (c, next) => {
  const db = c.get("db");
  const authHeader = c.req.header("authorization");
  const xApiKey = c.req.header("x-api-key");
  let rawKey = xApiKey?.trim() || "";
  if (!rawKey && authHeader?.toLowerCase().startsWith("bearer ")) {
    rawKey = authHeader.slice(7).trim();
  }
  if (!rawKey) {
    return c.json({ error: "Передайте API-ключ в X-API-Key или Authorization: Bearer" }, 401);
  }

  const hash = sha256Hex(rawKey);
  const found = await db
    .select()
    .from(sites)
    .where(eq(sites.apiKeyHash, hash))
    .limit(1);

  const site = found[0];
  if (!site || site.moderationStatus !== "approved") {
    return c.json({ error: "Неверный или неактивный API-ключ" }, 401);
  }

  c.set("apiSite", site);
  await next();
});
