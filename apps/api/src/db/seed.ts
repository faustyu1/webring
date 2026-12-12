import { db } from "./index";
import { sites, users } from "./schema";
import { generateApiKey, generateId } from "../services/crypto";
import { writeAuditLog } from "../services/ring";

async function seed() {
  const now = new Date().toISOString();

  const existingUsers = await db.select().from(users);
  if (existingUsers.length > 0) {
    console.log("Database already seeded, skipping.");
    return;
  }

  const adminId = generateId();
  const aliceId = generateId();
  const bobId = generateId();
  const charlieId = generateId();

  await db.insert(users).values([
    {
      id: adminId,
      telegramId: "100001",
      username: "ring_founder",
      firstName: "Founder",
      photoUrl: null,
      role: "admin",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: aliceId,
      telegramId: "100002",
      username: "alice_dev",
      firstName: "Alice",
      photoUrl: null,
      role: "member",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: bobId,
      telegramId: "100003",
      username: "bob_notes",
      firstName: "Bob",
      photoUrl: null,
      role: "member",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: charlieId,
      telegramId: "100004",
      username: "charlie_lab",
      firstName: "Charlie",
      photoUrl: null,
      role: "member",
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const k1 = generateApiKey();
  const k2 = generateApiKey();
  const k3 = generateApiKey();
  const k4 = generateApiKey();

  await db.insert(sites).values([
    {
      id: generateId(),
      ownerId: adminId,
      siteKey: "founder-hub",
      apiKeyHash: k1.hash,
      apiKeyPrefix: k1.prefix,
      position: 1,
      title: "Founder's Digital Garden",
      url: "https://example.com",
      description: "Первый узел кольца — заметки про инди-веб, TypeScript и пет-проекты.",
      tagsJson: JSON.stringify(["indieweb", "typescript", "blog"]),
      moderationStatus: "approved",
      healthStatus: "online",
      failCount: 0,
      lastHttpStatus: 200,
      lastLatencyMs: 142,
      lastCheckedAt: now,
      lastOnlineAt: now,
      clicksIn: 48,
      clicksOut: 61,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateId(),
      ownerId: aliceId,
      siteKey: "alice-dev",
      apiKeyHash: k2.hash,
      apiKeyPrefix: k2.prefix,
      position: 2,
      title: "Alice's Pixel & Code",
      url: "https://developer.mozilla.org",
      description: "Эксперименты с CSS, генеративной графикой и веб-стандартами.",
      tagsJson: JSON.stringify(["css", "creative", "frontend"]),
      moderationStatus: "approved",
      healthStatus: "online",
      failCount: 0,
      lastHttpStatus: 200,
      lastLatencyMs: 95,
      lastCheckedAt: now,
      lastOnlineAt: now,
      clicksIn: 32,
      clicksOut: 29,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateId(),
      ownerId: bobId,
      siteKey: "bob-offline-demo",
      apiKeyHash: k3.hash,
      apiKeyPrefix: k3.prefix,
      position: 3,
      title: "Bob's Self-Hosted Server",
      url: "https://offline-demo.invalid",
      description: "Демо недоступного сайта: сохраняет место #3, но автоматически пропускается в кольце.",
      tagsJson: JSON.stringify(["selfhosted", "linux"]),
      moderationStatus: "approved",
      healthStatus: "offline",
      failCount: 3,
      lastHttpStatus: null,
      lastLatencyMs: 6000,
      lastCheckedAt: now,
      lastOnlineAt: null,
      clicksIn: 14,
      clicksOut: 11,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateId(),
      ownerId: charlieId,
      siteKey: "charlie-lab",
      apiKeyHash: k4.hash,
      apiKeyPrefix: k4.prefix,
      position: 4,
      title: "Charlie's Synth Lab",
      url: "https://httpbin.org",
      description: "Веб-синтезаторы, DSP и статьи про звук в браузере.",
      tagsJson: JSON.stringify(["audio", "synth", "web"]),
      moderationStatus: "approved",
      healthStatus: "online",
      failCount: 0,
      lastHttpStatus: 200,
      lastLatencyMs: 210,
      lastCheckedAt: now,
      lastOnlineAt: now,
      clicksIn: 25,
      clicksOut: 34,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateId(),
      ownerId: aliceId,
      siteKey: "pending-zine",
      apiKeyHash: null,
      apiKeyPrefix: null,
      position: null,
      title: "Retro Web Zine",
      url: "https://neocities.org",
      description: "Заявка на модерации — ждёт одобрения администратором.",
      tagsJson: JSON.stringify(["retro", "zine"]),
      moderationStatus: "pending",
      healthStatus: "unknown",
      failCount: 0,
      clicksIn: 0,
      clicksOut: 0,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await writeAuditLog(db, {
    actorId: adminId,
    actorName: "@ring_founder",
    action: "ring.seeded",
    details: "Инициализировано демо-кольцо (4 одобренных сайта, 1 на модерации)",
  });

  console.log("Seeded demo webring data successfully!");
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
