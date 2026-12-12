import { z } from "zod";

export const ModerationStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "suspended",
]);
export type ModerationStatus = z.infer<typeof ModerationStatusSchema>;

export const HealthStatusSchema = z.enum(["online", "offline", "unknown"]);
export type HealthStatus = z.infer<typeof HealthStatusSchema>;

export const UserRoleSchema = z.enum(["member", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const CreateSiteSchema = z.object({
  title: z.string().trim().min(2, "Минимум 2 символа").max(80, "Максимум 80 символов"),
  url: z
    .string()
    .trim()
    .url("Нужен корректный URL (https://...)")
    .refine((val) => val.startsWith("http://") || val.startsWith("https://"), {
      message: "URL должен начинаться с http:// или https://",
    }),
  description: z.string().trim().max(280, "Максимум 280 символов").default(""),
  tags: z.array(z.string().trim().min(1).max(24)).max(5).default([]),
  bannerUrl: z
    .string()
    .trim()
    .url()
    .optional()
    .or(z.literal("")),
});
export type CreateSiteInput = z.infer<typeof CreateSiteSchema>;

export const UpdateSiteSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  url: z
    .string()
    .trim()
    .url()
    .refine((val) => val.startsWith("http://") || val.startsWith("https://"), {
      message: "URL должен начинаться с http:// или https://",
    })
    .optional(),
  description: z.string().trim().max(280).optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(5).optional(),
  bannerUrl: z.string().trim().url().optional().or(z.literal("")),
});
export type UpdateSiteInput = z.infer<typeof UpdateSiteSchema>;

export const RejectSiteSchema = z.object({
  reason: z.string().trim().min(2, "Укажите причину отклонения").max(300),
});

export const ReorderSitesSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

export const UpdateSettingsSchema = z.object({
  ringName: z.string().trim().min(2).max(60).optional(),
  ringDescription: z.string().trim().max(300).optional(),
  healthCheckIntervalSec: z.number().int().min(30).max(86400).optional(),
  failThreshold: z.number().int().min(1).max(10).optional(),
});

export const TelegramAuthSchema = z.object({
  id: z.coerce.number().int(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().optional(),
  auth_date: z.coerce.number().int(),
  hash: z.string().min(1),
});
export type TelegramAuthPayload = z.infer<typeof TelegramAuthSchema>;

export const DevAuthSchema = z.object({
  role: z.enum(["admin", "member"]).default("member"),
  username: z.string().trim().min(2).max(32).optional(),
});

export interface PublicSite {
  id: string;
  siteKey: string;
  position: number | null;
  title: string;
  url: string;
  description: string;
  tags: string[];
  bannerUrl: string | null;
  healthStatus: HealthStatus;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  ownerUsername: string | null;
}

export interface SiteNeighbors {
  current: PublicSite;
  prev: PublicSite | null;
  next: PublicSite | null;
  random: PublicSite | null;
  totalOnline: number;
}

export interface RingSettings {
  ringName: string;
  ringDescription: string;
  healthCheckIntervalSec: number;
  failThreshold: number;
}

export interface AuthUser {
  id: string;
  telegramId: string;
  username: string | null;
  firstName: string;
  photoUrl: string | null;
  role: UserRole;
}

export interface MySite extends PublicSite {
  moderationStatus: ModerationStatus;
  rejectionReason: string | null;
  apiKeyPrefix: string | null;
  failCount: number;
  lastHttpStatus: number | null;
  lastOnlineAt: string | null;
  clicksIn: number;
  clicksOut: number;
  createdAt: string;
}

export interface AdminSite extends MySite {
  ownerId: string;
  ownerFirstName: string;
  ownerTelegramId: string;
}

export interface AuditLogItem {
  id: string;
  actorName: string;
  action: string;
  targetSiteId: string | null;
  details: string | null;
  createdAt: string;
}
