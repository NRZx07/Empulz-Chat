import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { buildApp } from "../app.js";
import { hashPassword } from "../auth/argon2.js";
import { FILE_SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { getConfig } from "../config.js";
import { signAccessToken } from "../auth/jwt.js";
import { generateOpaqueToken, hashRefreshToken } from "../auth/tokens.js";
import { getTestMigrationUrl, getTestRuntimeUrl, setupTestDatabase } from "../db/test-setup.js";
import { createMemoryValkeyClient } from "../realtime/memory-valkey.js";
import { createSafeStorageKey } from "../storage/storage-service.js";

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();

describe("File Access Security (Signed file_session Cookie & AuthZ)", () => {
  let adminPool: pg.Pool;
  let runtimePool: pg.Pool;
  let storageDir: string;
  let config: ReturnType<typeof getConfig>;

  beforeAll(async () => {
    await setupTestDatabase();
    adminPool = new pg.Pool({ connectionString: adminUrl, max: 5 });
    runtimePool = new pg.Pool({ connectionString: runtimeUrl, max: 10 });
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "empulz-file-sec-"));
    config = getConfig({
      NODE_ENV: "test",
      DATABASE_URL: runtimeUrl,
      DATABASE_MIGRATION_URL: adminUrl,
      STORAGE_DRIVER: "local",
      AUTO_VERIFY_EMAIL: "true",
    });
  });

  afterAll(async () => {
    await runtimePool?.end();
    await adminPool?.end();
    await fs.rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await adminPool.query(
      "TRUNCATE TABLE attachments, messages, channel_members, channels, data_export_jobs, workspace_members, workspaces, sessions, users RESTART IDENTITY CASCADE",
    );
  });

  async function createUserWithSession(email: string, displayName: string) {
    const pwHash = await hashPassword("Str0ng!FileSec#2026");
    const uRes = await adminPool.query<{ id: string }>(
      `INSERT INTO users (email, display_name, password_hash, email_verified_at)
       VALUES ($1, $2, $3, now())
       RETURNING id`,
      [email, displayName, pwHash],
    );
    const userId = uRes.rows[0]!.id;
    const rawRefresh = generateOpaqueToken();
    const sRes = await adminPool.query<{ id: string }>(
      `INSERT INTO sessions (user_id, refresh_token_hash, expires_at)
       VALUES ($1, $2, now() + interval '7 days')
       RETURNING id`,
      [userId, hashRefreshToken(rawRefresh, config.JWT_REFRESH_SECRET)],
    );
    const sessionId = sRes.rows[0]!.id;
    const accessToken = await signAccessToken({ userId, sessionId }, config.JWT_ACCESS_SECRET);
    return { userId, sessionId, accessToken, rawRefresh };
  }

  async function seedLocalFile(storageKey: string, content = "secret-pdf-bytes") {
    await fs.writeFile(path.join(storageDir, storageKey), content, "utf8");
    await fs.writeFile(
      path.join(storageDir, `${storageKey}.meta.json`),
      JSON.stringify({ mimeType: "application/pdf", fileName: "doc.pdf", size: content.length }),
      "utf8",
    );
  }

  it("sets file_session cookie on login/refresh and enforces membership, private-channel, cross-workspace, and session revocation", async () => {
    const alice = await createUserWithSession("alice-file@test.local", "Alice");
    const bob = await createUserWithSession("bob-file@test.local", "Bob");
    const outsider = await createUserWithSession("outsider-file@test.local", "Outsider");

    const ws1Res = await adminPool.query<{ id: string }>(
      `INSERT INTO workspaces (name, slug) VALUES ('WS1', 'ws1-sec') RETURNING id`,
    );
    const ws1 = ws1Res.rows[0]!.id;
    const ws2Res = await adminPool.query<{ id: string }>(
      `INSERT INTO workspaces (name, slug) VALUES ('WS2', 'ws2-sec') RETURNING id`,
    );
    const ws2 = ws2Res.rows[0]!.id;

    await adminPool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member'), ($4, $5, 'admin')`,
      [ws1, alice.userId, bob.userId, ws2, outsider.userId],
    );

    const privChRes = await adminPool.query<{ id: string }>(
      `INSERT INTO channels (workspace_id, name, type, is_group_dm, created_by)
       VALUES ($1, 'secret-ch', 'private', false, $2)
       RETURNING id`,
      [ws1, alice.userId],
    );
    const privCh = privChRes.rows[0]!.id;
    await adminPool.query(
      `INSERT INTO channel_members (workspace_id, channel_id, user_id) VALUES ($1, $2, $3)`,
      [ws1, privCh, alice.userId],
    );

    const msgId = crypto.randomUUID();
    await adminPool.query(
      `INSERT INTO messages (id, workspace_id, channel_id, seq, author_id, client_msg_id, kind, body)
       VALUES ($1, $2, $3, 1, $4, $5, 'user', 'private doc')`,
      [msgId, ws1, privCh, alice.userId, crypto.randomUUID()],
    );

    const storageKey = createSafeStorageKey(ws1, crypto.randomUUID(), "doc.pdf");
    await seedLocalFile(storageKey);
    await adminPool.query(
      `INSERT INTO attachments (workspace_id, message_id, uploader_id, file_name, file_size, mime_type, storage_key, status, quarantine_status)
       VALUES ($1, $2, $3, 'doc.pdf', 16, 'application/pdf', $4, 'ready', 'clean')`,
      [ws1, msgId, alice.userId, storageKey],
    );

    const app = await buildApp(
      { db: runtimePool, valkey: createMemoryValkeyClient(), config, storageDir },
      { logger: false },
    );

    try {
      // Login Alice to obtain file_session cookie
      const loginRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin: config.WEB_ORIGIN },
        payload: { email: "alice-file@test.local", password: "Str0ng!FileSec#2026" },
      });
      expect(loginRes.statusCode).toBe(200);
      const aliceFileCookie = loginRes.cookies.find((c) => c.name === FILE_SESSION_COOKIE_NAME);
      expect(aliceFileCookie).toBeDefined();
      expect(aliceFileCookie?.path).toBe("/api/v1/storage/files");
      expect(aliceFileCookie?.httpOnly).toBe(true);

      const fileUrl = `/api/v1/storage/files/${encodeURIComponent(storageKey)}`;

      // 1. Unauthenticated -> 404
      expect((await app.inject({ method: "GET", url: fileUrl })).statusCode).toBe(404);

      // 2. Valid private channel member (Alice) via file_session cookie -> 200
      const okRes = await app.inject({
        method: "GET",
        url: fileUrl,
        cookies: { [FILE_SESSION_COOKIE_NAME]: aliceFileCookie!.value },
      });
      expect(okRes.statusCode).toBe(200);

      // 3. Workspace member outside private channel (Bob) -> 404
      expect(
        (
          await app.inject({
            method: "GET",
            url: fileUrl,
            headers: { authorization: `Bearer ${bob.accessToken}` },
          })
        ).statusCode,
      ).toBe(404);

      // 4. User in another workspace (Outsider) -> 404
      expect(
        (
          await app.inject({
            method: "GET",
            url: fileUrl,
            headers: { authorization: `Bearer ${outsider.accessToken}` },
          })
        ).statusCode,
      ).toBe(404);

      // 5. Add Bob to private channel -> 200, then remove Bob from workspace -> 404
      await adminPool.query(
        `INSERT INTO channel_members (workspace_id, channel_id, user_id) VALUES ($1, $2, $3)`,
        [ws1, privCh, bob.userId],
      );
      expect(
        (
          await app.inject({
            method: "GET",
            url: fileUrl,
            headers: { authorization: `Bearer ${bob.accessToken}` },
          })
        ).statusCode,
      ).toBe(200);

      await adminPool.query(
        `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
        [ws1, bob.userId],
      );
      expect(
        (
          await app.inject({
            method: "GET",
            url: fileUrl,
            headers: { authorization: `Bearer ${bob.accessToken}` },
          })
        ).statusCode,
      ).toBe(404);

      // 6. Revoke Alice's session -> cookie immediately stops working (404)
      await adminPool.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1`, [
        alice.userId,
      ]);
      expect(
        (
          await app.inject({
            method: "GET",
            url: fileUrl,
            cookies: { [FILE_SESSION_COOKIE_NAME]: aliceFileCookie!.value },
          })
        ).statusCode,
      ).toBe(404);

      // 7. Logout clears file_session cookie
      const bobLogin = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin: config.WEB_ORIGIN },
        payload: { email: "bob-file@test.local", password: "Str0ng!FileSec#2026" },
      });
      const bobRefresh = bobLogin.cookies.find((c) => c.name === "refresh_token")!;
      const logoutRes = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { origin: config.WEB_ORIGIN },
        cookies: { refresh_token: bobRefresh.value },
      });
      expect(logoutRes.statusCode).toBe(200);
      const clearedFile = logoutRes.cookies.find((c) => c.name === FILE_SESSION_COOKIE_NAME);
      expect(clearedFile?.value).toBe("");
    } finally {
      await app.close();
    }
  });
});
