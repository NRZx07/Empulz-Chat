import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import sharp from "sharp";
import { buildApp } from "../app.js";
import { getConfig } from "../config.js";
import { signAccessToken } from "../auth/jwt.js";
import { generateOpaqueToken, hashRefreshToken } from "../auth/tokens.js";
import { getTestMigrationUrl, getTestRuntimeUrl, setupTestDatabase } from "../db/test-setup.js";
import { createMemoryValkeyClient } from "../realtime/memory-valkey.js";
import { EICAR_TEST_SIGNATURE } from "../storage/media-processor.js";

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();

describe("Inline Media Processing (No Worker) - EXIF/GPS Strip & EICAR", () => {
  let adminPool: pg.Pool;
  let runtimePool: pg.Pool;
  let storageDir: string;
  let config: ReturnType<typeof getConfig>;

  beforeAll(async () => {
    await setupTestDatabase();
    adminPool = new pg.Pool({ connectionString: adminUrl, max: 5 });
    runtimePool = new pg.Pool({ connectionString: runtimeUrl, max: 10 });
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "empulz-inline-media-"));
    config = getConfig({
      NODE_ENV: "test",
      DATABASE_URL: runtimeUrl,
      DATABASE_MIGRATION_URL: adminUrl,
      STORAGE_DRIVER: "local",
    });
  });

  afterAll(async () => {
    await runtimePool?.end();
    await adminPool?.end();
    await fs.rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await adminPool.query(
      "TRUNCATE TABLE attachments, workspace_members, workspaces, sessions, users RESTART IDENTITY CASCADE",
    );
  });

  async function seedUserAndWorkspace() {
    const userRes = await adminPool.query<{ id: string }>(
      `INSERT INTO users (email, display_name, email_verified_at)
       VALUES ('img@test.local', 'Image Tester', now())
       RETURNING id`,
    );
    const userId = userRes.rows[0]!.id;
    const sessionRes = await adminPool.query<{ id: string }>(
      `INSERT INTO sessions (user_id, refresh_token_hash, expires_at)
       VALUES ($1, $2, now() + interval '7 days')
       RETURNING id`,
      [userId, hashRefreshToken(generateOpaqueToken(), config.JWT_REFRESH_SECRET)],
    );
    const sessionId = sessionRes.rows[0]!.id;
    const wsRes = await adminPool.query<{ id: string }>(
      `INSERT INTO workspaces (name, slug) VALUES ('Img WS', 'img-ws-' || substr(md5(random()::text), 1, 6)) RETURNING id`,
    );
    const workspaceId = wsRes.rows[0]!.id;
    await adminPool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')`,
      [workspaceId, userId],
    );
    const token = await signAccessToken({ userId, sessionId }, config.JWT_ACCESS_SECRET);
    return { userId, workspaceId, token };
  }

  it("strips EXIF/GPS metadata from uploaded JPEG during /complete and serves clean bytes without a worker", async () => {
    const { workspaceId, token } = await seedUserAndWorkspace();
    const app = await buildApp(
      { db: runtimePool, valkey: createMemoryValkeyClient(), config, storageDir },
      { logger: false },
    );

    try {
      const gpsJpeg = await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 120, b: 220 } },
      })
        .jpeg()
        .withMetadata({
          exif: {
            IFD0: { Make: "SpyCam" },
            IFD3: { GPSLatitudeRef: "N" },
          },
        })
        .toBuffer();

      const beforeMeta = await sharp(gpsJpeg).metadata();
      expect(beforeMeta.exif).toBeDefined();

      const presignRes = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/presign`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
        payload: {
          fileName: "vacation.jpg",
          fileSize: gpsJpeg.byteLength,
          mimeType: "image/jpeg",
        },
      });
      expect(presignRes.statusCode).toBe(201);
      const { attachmentId, uploadUrl } = presignRes.json<{
        data: { attachmentId: string; uploadUrl: string };
      }>().data;

      const putRes = await app.inject({
        method: "PUT",
        url: uploadUrl,
        headers: { origin: config.WEB_ORIGIN, "content-type": "image/jpeg" },
        payload: gpsJpeg,
      });
      expect(putRes.statusCode).toBe(200);

      const completeRes = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/${attachmentId}/complete`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
      });
      expect(completeRes.statusCode).toBe(200);
      const { attachment } = completeRes.json<{
        data: {
          attachment: { url: string; thumbnailUrl: string | null; quarantineStatus: string };
        };
      }>().data;
      expect(attachment.quarantineStatus).toBe("clean");
      expect(attachment.thumbnailUrl).toBeTruthy();

      const downloadRes = await app.inject({
        method: "GET",
        url: attachment.url,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(downloadRes.statusCode).toBe(200);
      const servedMeta = await sharp(downloadRes.rawPayload).metadata();
      expect(servedMeta.exif).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("rejects corrupt images and EICAR payloads during /complete and never serves them", async () => {
    const { workspaceId, token } = await seedUserAndWorkspace();
    const app = await buildApp(
      { db: runtimePool, valkey: createMemoryValkeyClient(), config, storageDir },
      { logger: false },
    );

    try {
      const corruptBytes = Buffer.from("not-a-valid-jpeg-payload");
      const p1 = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/presign`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
        payload: { fileName: "bad.jpg", fileSize: corruptBytes.byteLength, mimeType: "image/jpeg" },
      });
      const d1 = p1.json<{
        data: { attachmentId: string; uploadUrl: string; storageKey: string };
      }>().data;
      await app.inject({
        method: "PUT",
        url: d1.uploadUrl,
        headers: { origin: config.WEB_ORIGIN, "content-type": "image/jpeg" },
        payload: corruptBytes,
      });
      const c1 = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/${d1.attachmentId}/complete`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
      });
      expect(c1.statusCode).toBe(422);
      expect(c1.json<{ error: { code: string } }>().error.code).toBe("IMAGE_PROCESSING_FAILED");

      const dl1 = await app.inject({
        method: "GET",
        url: `/api/v1/storage/files/${encodeURIComponent(d1.storageKey)}`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(dl1.statusCode).toBe(404);

      const eicarBytes = Buffer.from(EICAR_TEST_SIGNATURE);
      const p2 = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/presign`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
        payload: { fileName: "eicar.txt", fileSize: eicarBytes.byteLength, mimeType: "text/plain" },
      });
      const d2 = p2.json<{
        data: { attachmentId: string; uploadUrl: string; storageKey: string };
      }>().data;
      await app.inject({
        method: "PUT",
        url: d2.uploadUrl,
        headers: { origin: config.WEB_ORIGIN, "content-type": "text/plain" },
        payload: eicarBytes,
      });
      const c2 = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${workspaceId}/attachments/${d2.attachmentId}/complete`,
        headers: { origin: config.WEB_ORIGIN, authorization: `Bearer ${token}` },
      });
      expect(c2.statusCode).toBe(422);
      expect(c2.json<{ error: { code: string } }>().error.code).toBe("ATTACHMENT_INFECTED");

      const dl2 = await app.inject({
        method: "GET",
        url: `/api/v1/storage/files/${encodeURIComponent(d2.storageKey)}`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(dl2.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
