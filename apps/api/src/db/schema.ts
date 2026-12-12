import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  telegramId: text("telegram_id").notNull().unique(),
  username: text("username"),
  firstName: text("first_name").notNull(),
  photoUrl: text("photo_url"),
  role: text("role", { enum: ["member", "admin"] }).notNull().default("member"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const sites = sqliteTable(
  "sites",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Public key bound to the site & its position in the ring (safe for embed/widget/URLs)
    siteKey: text("site_key").notNull().unique(),
    // Secret API key hash for server-to-server API access
    apiKeyHash: text("api_key_hash"),
    apiKeyPrefix: text("api_key_prefix"),
    // Fixed slot in the ring; preserved even when healthStatus becomes 'offline'
    position: integer("position"),
    title: text("title").notNull(),
    url: text("url").notNull(),
    description: text("description").notNull().default(""),
    tagsJson: text("tags_json").notNull().default("[]"),
    bannerUrl: text("banner_url"),
    moderationStatus: text("moderation_status", {
      enum: ["pending", "approved", "rejected", "suspended"],
    })
      .notNull()
      .default("pending"),
    rejectionReason: text("rejection_reason"),
    healthStatus: text("health_status", {
      enum: ["online", "offline", "unknown"],
    })
      .notNull()
      .default("unknown"),
    failCount: integer("fail_count").notNull().default(0),
    lastHttpStatus: integer("last_http_status"),
    lastLatencyMs: integer("last_latency_ms"),
    lastCheckedAt: text("last_checked_at"),
    lastOnlineAt: text("last_online_at"),
    clicksIn: integer("clicks_in").notNull().default(0),
    clicksOut: integer("clicks_out").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("sites_position_idx").on(table.position),
    index("sites_moderation_health_idx").on(table.moderationStatus, table.healthStatus),
    index("sites_owner_idx").on(table.ownerId),
  ]
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actorId: text("actor_id"),
  actorName: text("actor_name").notNull(),
  action: text("action").notNull(),
  targetSiteId: text("target_site_id"),
  details: text("details"),
  createdAt: text("created_at").notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type SiteRow = typeof sites.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
