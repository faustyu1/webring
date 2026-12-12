import { describe, expect, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import { createDb } from "./db";
import { createApp } from "./app";
import { computeNeighborsFromList } from "./services/ring";
import { checkSingleSite, isUrlSafeToProbe } from "./services/health";
import { verifyTelegramAuth } from "./services/crypto";
import { sites } from "./db/schema";
import { eq } from "drizzle-orm";
import type { PublicSite } from "@webring/shared";

function makeSite(pos: number, key: string, health: "online" | "offline" = "online"): PublicSite {
  return {
    id: `id-${pos}`,
    siteKey: key,
    position: pos,
    title: `Site ${pos}`,
    url: `https://site${pos}.example.com`,
    description: "",
    tags: [],
    bannerUrl: null,
    healthStatus: health,
    lastCheckedAt: null,
    lastLatencyMs: null,
    ownerUsername: null,
  };
}

describe("Ring circular traversal & offline skipping", () => {
  test("wraps around from last to first and first to last", () => {
    const s1 = makeSite(1, "s1");
    const s2 = makeSite(2, "s2");
    const s3 = makeSite(3, "s3");
    const online = [s1, s2, s3];

    expect(computeNeighborsFromList(s1, online).next?.siteKey).toBe("s2");
    expect(computeNeighborsFromList(s1, online).prev?.siteKey).toBe("s3");
    expect(computeNeighborsFromList(s3, online).next?.siteKey).toBe("s1");
    expect(computeNeighborsFromList(s3, online).prev?.siteKey).toBe("s2");
  });

  test("skips offline site in the middle and restores its exact position on recovery", () => {
    const s1 = makeSite(1, "s1", "online");
    const s2Offline = makeSite(2, "s2", "offline");
    const s3 = makeSite(3, "s3", "online");

    // Online list excludes s2
    const onlineWithoutS2 = [s1, s3];
    expect(computeNeighborsFromList(s1, onlineWithoutS2).next?.siteKey).toBe("s3");
    expect(computeNeighborsFromList(s3, onlineWithoutS2).prev?.siteKey).toBe("s1");
    // Even if someone clicks next on s2 while offline, it jumps to s3
    expect(computeNeighborsFromList(s2Offline, onlineWithoutS2).next?.siteKey).toBe("s3");
    expect(computeNeighborsFromList(s2Offline, onlineWithoutS2).prev?.siteKey).toBe("s1");

    // Once s2 recovers, it returns to position #2
    const s2Online = makeSite(2, "s2", "online");
    const onlineRestored = [s1, s2Online, s3];
    expect(computeNeighborsFromList(s1, onlineRestored).next?.siteKey).toBe("s2");
    expect(computeNeighborsFromList(s3, onlineRestored).prev?.siteKey).toBe("s2");
  });

  test("SSRF guard blocks localhost and private IPs", () => {
    expect(isUrlSafeToProbe("https://example.com")).toBe(true);
    expect(isUrlSafeToProbe("http://127.0.0.1:8080")).toBe(false);
    expect(isUrlSafeToProbe("http://localhost/admin")).toBe(false);
    expect(isUrlSafeToProbe("http://192.168.1.1")).toBe(false);
    expect(isUrlSafeToProbe("http://10.0.0.5")).toBe(false);
    expect(isUrlSafeToProbe("file:///etc/passwd")).toBe(false);
  });

  test("Telegram Login Widget HMAC verification", () => {
    const botToken = "123456:TEST_BOT_TOKEN";
    const authDate = Math.floor(Date.now() / 1000);
    const data = {
      auth_date: authDate,
      first_name: "Amir",
      id: 424242,
      username: "amir_test",
    };
    const checkStr = Object.entries(data)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
    const secret = createHash("sha256").update(botToken).digest();
    const hash = createHmac("sha256", secret).update(checkStr).digest("hex");

    expect(verifyTelegramAuth({ ...data, hash }, botToken).ok).toBe(true);
    expect(verifyTelegramAuth({ ...data, hash: "00".repeat(32) }, botToken).ok).toBe(false);
  });
});

describe("End-to-end API flow", () => {
  test("submit -> approve -> API key -> redirect -> offline skip -> recovery", async () => {
    const { db } = createDb(":memory:");
    const app = createApp(db);

    // 1. Dev login as admin
    const adminLogin = await app.request("/api/v1/auth/dev", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = adminLogin.headers.get("set-cookie")!.split(";")[0];

    // 2. Submit 3 sites
    const createdIds: string[] = [];
    const createdKeys: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const res = await app.request("/api/v1/me/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          title: `Node ${i}`,
          url: `https://node${i}.example.com`,
          description: `Description ${i}`,
          tags: ["indie"],
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { site: { id: string; siteKey: string } };
      createdIds.push(body.site.id);
      createdKeys.push(body.site.siteKey);
    }

    // 3. Approve all 3 sites; capture API key for site 1
    let site1ApiKey = "";
    for (let i = 0; i < 3; i++) {
      const res = await app.request(`/api/v1/admin/sites/${createdIds[i]}/approve`, {
        method: "POST",
        headers: { Cookie: adminCookie },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        site: { position: number };
        issuedApiKey: string;
      };
      expect(body.site.position).toBe(i + 1);
      if (i === 0) site1ApiKey = body.issuedApiKey;
    }

    // 4. Verify secret API key auth on /api/v1/ring/self
    const selfRes = await app.request("/api/v1/ring/self", {
      headers: { "X-API-Key": site1ApiKey },
    });
    expect(selfRes.status).toBe(200);
    const selfBody = (await selfRes.json()) as {
      site: { position: number };
      neighbors: { next: { siteKey: string } };
    };
    expect(selfBody.site.position).toBe(1);
    expect(selfBody.neighbors.next.siteKey).toBe(createdKeys[1]);

    // 5. Simulate site #2 going offline via health checker
    const site2Row = (await db.select().from(sites).where(eq(sites.id, createdIds[1])))[0];
    await checkSingleSite(db, site2Row, {
      immediateOffline: true,
      probe: async () => ({ ok: false, httpStatus: 503, latencyMs: 120 }),
    });

    // 6. Redirect from site #1 -> next should skip #2 and go to #3
    const goNext = await app.request(`/go/${createdKeys[0]}/next`);
    expect(goNext.status).toBe(302);
    expect(goNext.headers.get("location")).toBe("https://node3.example.com");

    // 7. Site #2 recovers -> redirect from #1 -> next returns to #2!
    const site2RowAfter = (await db.select().from(sites).where(eq(sites.id, createdIds[1])))[0];
    await checkSingleSite(db, site2RowAfter, {
      probe: async () => ({ ok: true, httpStatus: 200, latencyMs: 80 }),
    });

    const goNextRecovered = await app.request(`/go/${createdKeys[0]}/next`);
    expect(goNextRecovered.status).toBe(302);
    expect(goNextRecovered.headers.get("location")).toBe("https://node2.example.com");
  });
});
