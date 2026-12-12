export const config = {
  port: Number(process.env.PORT || 3001),
  publicUrl: (process.env.PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, ""),
  webUrl: (process.env.WEB_URL || "http://localhost:5173").replace(/\/+$/, ""),
  databasePath: process.env.DATABASE_PATH || "./data/webring.sqlite",
  jwtSecret: process.env.JWT_SECRET || "dev-webring-secret-change-in-production",
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "",
  telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || "",
  adminTelegramIds: new Set(
    (process.env.ADMIN_TELEGRAM_IDS || "100001")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  ),
  devAuthEnabled: (process.env.DEV_AUTH_ENABLED ?? "true") !== "false",
  healthCheckIntervalMs: Number(process.env.HEALTH_CHECK_INTERVAL_MS || 300_000),
  healthCheckTimeoutMs: Number(process.env.HEALTH_CHECK_TIMEOUT_MS || 6_000),
  healthCheckFailThreshold: Number(process.env.HEALTH_CHECK_FAIL_THRESHOLD || 3),
};
