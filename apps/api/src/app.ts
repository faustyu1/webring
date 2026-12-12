import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { AppDb } from "./db";
import { config } from "./config";
import { attachSession, type AppEnv } from "./middleware/auth";
import { authRoutes } from "./routes/auth";
import { publicApiRoutes, redirectRoutes } from "./routes/public";
import { meRoutes } from "./routes/me";
import { adminRoutes } from "./routes/admin";
import { widgetRoutes } from "./routes/widget";

export function createApp(db: AppDb) {
  const app = new Hono<AppEnv>();

  app.use("*", logger());

  // Open CORS for public API & widget so any member site can fetch neighbors
  app.use(
    "/api/v1/ring/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key"],
    })
  );
  app.use("/widget.js", cors({ origin: "*" }));

  // Authenticated CORS for dashboard/admin SPA
  app.use(
    "/api/v1/*",
    cors({
      origin: (origin) => origin || config.webUrl,
      credentials: true,
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key"],
    })
  );

  // Inject DB & session user into context
  app.use("*", async (c, next) => {
    c.set("db", db);
    await next();
  });
  app.use("*", attachSession());

  app.get("/health", (c) => c.json({ ok: true, service: "webring-api" }));

  // Public redirects & embed widget
  app.route("/go", redirectRoutes);
  app.route("/", widgetRoutes);

  // Versioned JSON API
  app.route("/api/v1/ring", publicApiRoutes);
  app.route("/api/v1/auth", authRoutes);
  app.route("/api/v1/me", meRoutes);
  app.route("/api/v1/admin", adminRoutes);

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((err, c) => {
    console.error("[API Error]", err);
    return c.json({ error: "Internal server error" }, 500);
  });

  return app;
}
