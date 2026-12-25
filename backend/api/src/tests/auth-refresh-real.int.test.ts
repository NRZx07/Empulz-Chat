import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { Redis } from "ioredis";
import { buildApp } from "../app.js";
import {
  getTestMigrationUrl,
  getTestRuntimeUrl,
  getTestValkeyUrl,
  setupTestDatabase,
} from "../db/test-setup.js";

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();
const testValkeyUrl = getTestValkeyUrl();

const testConfig = {
  NODE_ENV: "test" as const,
  PORT: 4000,
  LOG_LEVEL: "info" as const,
  WEB_ORIGIN: "http://localhost:5173",
  DATABASE_URL: runtimeUrl,
  DATABASE_MIGRATION_URL: adminUrl,
  VALKEY_URL: testValkeyUrl,
  AUTO_VERIFY_EMAIL: true,
  JWT_ACCESS_SECRET: "k8xL9pQ2mZ4vB7cD1eF3aH5jK6nM8oP0qR2sT4uV6wX8",
  JWT_REFRESH_SECRET: "y9zB1cD3eF5gH7jK9mN1oP3qR5sT7uV9wX1yZ3aB5cD7",
  GITHUB_REDIRECT_URI: "http://localhost:4000/api/v1/integrations/github/callback",
  GOOGLE_REDIRECT_URI: "http://localhost:4000/api/v1/integrations/google/callback",
};

function extractRefreshCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const refresh = cookies.find((c) => c.startsWith("refresh_token="));
  if (!refresh) {
    throw new Error("Missing refresh_token Set-Cookie header");
  }
  return refresh.split(";")[0]!;
}

describe("Auth Refresh Real Request Integration Tests", () => {
  let adminClient: pg.Client;
  let appPool: pg.Pool;
  let valkey: Redis;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    await setupTestDatabase();

    adminClient = new pg.Client({ connectionString: adminUrl });
    await adminClient.connect();

    appPool = new pg.Pool({ connectionString: runtimeUrl, max: 10 });
    valkey = new Redis(testConfig.VALKEY_URL);

    app = await buildApp({ db: appPool, valkey, config: testConfig }, { logger: false });
  });

  afterAll(async () => {
    await app.close();
    await valkey.quit();
    await appPool.end();
    await adminClient.end();
  });

  beforeEach(async () => {
    await adminClient.query(
      "TRUNCATE TABLE audit_logs, sessions, channel_members, channels, workspace_members, workspaces, users CASCADE",
    );
    const keys = await valkey.keys("rl:*");
    if (keys.length > 0) {
      await valkey.del(...keys);
    }
  });

  it("accepts POST /api/v1/auth/refresh with Content-Type: application/json and empty body after normal login", async () => {
    const email = `refresh-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const password = `Xy!${crypto.randomBytes(12).toString("base64url")}9z`;

    const signupRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      headers: { origin: testConfig.WEB_ORIGIN },
      payload: { email, password, displayName: "Refresh User" },
    });
    expect(signupRes.statusCode).toBe(201);
    const cookie = extractRefreshCookie(signupRes.headers["set-cookie"]);

    // Simulate legacy browser tab sending Content-Type: application/json with empty body
    const refreshRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: {
        origin: testConfig.WEB_ORIGIN,
        cookie,
        "content-type": "application/json",
      },
      payload: "",
    });
    expect(refreshRes.statusCode).toBe(200);
    const body = refreshRes.json() as { accessToken?: string };
    expect(typeof body.accessToken).toBe("string");
    expect(body.accessToken!.length).toBeGreaterThan(10);
  });

  it("keeps refresh-token reuse detection strict on double refresh with the same cookie", async () => {
    const email = `reuse-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const password = `Xy!${crypto.randomBytes(12).toString("base64url")}9z`;

    const signupRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      headers: { origin: testConfig.WEB_ORIGIN },
      payload: { email, password, displayName: "Reuse User" },
    });
    expect(signupRes.statusCode).toBe(201);
    const firstCookie = extractRefreshCookie(signupRes.headers["set-cookie"]);

    const firstRefresh = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { origin: testConfig.WEB_ORIGIN, cookie: firstCookie },
    });
    expect(firstRefresh.statusCode).toBe(200);
    const rotatedCookie = extractRefreshCookie(firstRefresh.headers["set-cookie"]);

    // Reusing firstCookie triggers reuse detection and revokes the session
    const secondRefresh = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { origin: testConfig.WEB_ORIGIN, cookie: firstCookie },
    });
    expect(secondRefresh.statusCode).toBe(401);

    // Session is now revoked so even rotatedCookie is rejected
    const afterRevoke = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { origin: testConfig.WEB_ORIGIN, cookie: rotatedCookie },
    });
    expect(afterRevoke.statusCode).toBe(401);
  });

  it("does NOT loosen empty JSON body parsing for other routes (POST /auth/login still returns 400)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: {
        origin: testConfig.WEB_ORIGIN,
        "content-type": "application/json",
      },
      payload: "",
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as {
      code?: string;
      message?: string;
      error?: { code?: string; message?: string };
    };
    const msg = body.error?.message ?? body.message ?? "";
    expect(msg).toContain("Body cannot be empty");
  });
});
