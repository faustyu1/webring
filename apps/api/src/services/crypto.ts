import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { TelegramAuthPayload } from "@webring/shared";
import { config } from "../config";

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateSiteKey(): string {
  return `wr_${randomBytes(6).toString("hex")}`;
}

export function generateApiKey(): { raw: string; hash: string; prefix: string } {
  const raw = `wr_sec_${randomBytes(24).toString("base64url")}`;
  const hash = sha256Hex(raw);
  const prefix = raw.slice(0, 14);
  return { raw, hash, prefix };
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

// --- Lightweight HS256 JWT (zero extra dependencies) ---

function base64UrlEncode(data: string | Buffer): string {
  return Buffer.from(data).toString("base64url");
}

function base64UrlDecode(str: string): string {
  return Buffer.from(str, "base64url").toString("utf8");
}

export interface SessionJwtPayload {
  sub: string;
  role: "member" | "admin";
  exp: number;
}

export function signSessionToken(
  userId: string,
  role: "member" | "admin",
  ttlSeconds: number = 60 * 60 * 24 * 14
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      role,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    } satisfies SessionJwtPayload)
  );
  const sig = createHmac("sha256", config.jwtSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionJwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = createHmac("sha256", config.jwtSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payload)) as SessionJwtPayload;
    if (!parsed.sub || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// --- Telegram Login Widget HMAC-SHA256 verification ---
// Spec: https://core.telegram.org/widgets/login#checking-authorization
export function verifyTelegramAuth(
  payload: TelegramAuthPayload,
  botToken: string = config.telegramBotToken,
  maxAgeSeconds: number = 86_400
): { ok: true } | { ok: false; error: string } {
  if (!botToken) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN не настроен на сервере" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (now - payload.auth_date > maxAgeSeconds) {
    return { ok: false, error: "Данные авторизации Telegram устарели" };
  }

  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === "hash" || value === undefined || value === null || value === "") {
      continue;
    }
    fields[key] = String(value);
  }

  const dataCheckString = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");

  const secretKey = createHash("sha256").update(botToken).digest();
  const computedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const computedBuf = Buffer.from(computedHash, "hex");
  const providedBuf = Buffer.from(payload.hash, "hex");
  if (
    computedBuf.length !== providedBuf.length ||
    !timingSafeEqual(computedBuf, providedBuf)
  ) {
    return { ok: false, error: "Неверная подпись Telegram" };
  }

  return { ok: true };
}
