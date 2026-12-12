import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { eq } from "drizzle-orm";
import { DevAuthSchema, TelegramAuthSchema, type AuthUser } from "@webring/shared";
import { users, type UserRow } from "../db/schema";
import { config } from "../config";
import { generateId, signSessionToken, verifyTelegramAuth } from "../services/crypto";
import { SESSION_COOKIE, type AppEnv } from "../middleware/auth";

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    telegramId: row.telegramId,
    username: row.username,
    firstName: row.firstName,
    photoUrl: row.photoUrl,
    role: row.role,
  };
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/config", (c) => {
  return c.json({
    telegramBotUsername: config.telegramBotUsername || null,
    telegramConfigured: Boolean(config.telegramBotToken && config.telegramBotUsername),
    devAuthEnabled: config.devAuthEnabled,
  });
});

authRoutes.get("/me", (c) => {
  const user = c.get("user");
  return c.json({ user: user ? toAuthUser(user) : null });
});

authRoutes.post("/telegram", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = TelegramAuthSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Некорректные данные Telegram", details: parsed.error.flatten() }, 400);
  }

  const check = verifyTelegramAuth(parsed.data);
  if (!check.ok) {
    return c.json({ error: check.error }, 401);
  }

  const db = c.get("db");
  const tgId = String(parsed.data.id);
  const now = new Date().toISOString();
  const isAdmin = config.adminTelegramIds.has(tgId);

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, tgId))
    .limit(1);

  let user: UserRow;
  if (existing[0]) {
    const nextRole = isAdmin ? "admin" : existing[0].role;
    await db
      .update(users)
      .set({
        username: parsed.data.username ?? existing[0].username,
        firstName: parsed.data.first_name,
        photoUrl: parsed.data.photo_url ?? existing[0].photoUrl,
        role: nextRole,
        updatedAt: now,
      })
      .where(eq(users.id, existing[0].id));
    user = {
      ...existing[0],
      username: parsed.data.username ?? existing[0].username,
      firstName: parsed.data.first_name,
      photoUrl: parsed.data.photo_url ?? existing[0].photoUrl,
      role: nextRole,
      updatedAt: now,
    };
  } else {
    user = {
      id: generateId(),
      telegramId: tgId,
      username: parsed.data.username ?? null,
      firstName: parsed.data.first_name,
      photoUrl: parsed.data.photo_url ?? null,
      role: isAdmin ? "admin" : "member",
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(users).values(user);
  }

  const token = signSessionToken(user.id, user.role);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  return c.json({ user: toAuthUser(user) });
});

authRoutes.post("/dev", async (c) => {
  if (!config.devAuthEnabled) {
    return c.json({ error: "Dev-авторизация отключена" }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = DevAuthSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Неверные параметры dev-входа" }, 400);
  }

  const db = c.get("db");
  const isAdmin = parsed.data.role === "admin";
  const tgId = isAdmin ? "100001" : "100002";
  const username = parsed.data.username || (isAdmin ? "ring_founder" : "alice_dev");
  const firstName = isAdmin ? "Founder" : "Alice";
  const now = new Date().toISOString();

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, tgId))
    .limit(1);

  let user: UserRow;
  if (existing[0]) {
    user = existing[0];
  } else {
    user = {
      id: generateId(),
      telegramId: tgId,
      username,
      firstName,
      photoUrl: null,
      role: isAdmin ? "admin" : "member",
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(users).values(user);
  }

  const token = signSessionToken(user.id, user.role);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  return c.json({ user: toAuthUser(user) });
});

authRoutes.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});
