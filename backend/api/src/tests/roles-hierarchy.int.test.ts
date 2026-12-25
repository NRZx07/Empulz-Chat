import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import pg from "pg";
import { Redis } from "ioredis";
import type { FastifyInstance } from "fastify";
import { Permissions, formatPermissionBits } from "@empulz/shared";
import { buildApp } from "../app.js";
import { getConfig } from "../config.js";
import { signAccessToken } from "../auth/jwt.js";
import { EXPECTED_MIGRATION_COUNT } from "../db/migrate-prod.js";
import { grantSuperAdminByEmail } from "../db/grant-superadmin.js";
import { assertLocalhost } from "../db/seed.js";
import {
  getTestMigrationUrl,
  getTestRuntimeUrl,
  getTestValkeyUrl,
  setupTestDatabase,
} from "../db/test-setup.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DRIZZLE_DIR = path.resolve(__dirname, "../../drizzle");

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();
const testValkeyUrl = getTestValkeyUrl();

describe("Roles Hierarchy, Super Admin & Delete Server Integration Tests", () => {
  let adminClient: pg.Client;
  let appPool: pg.Pool;
  let valkey: Redis;
  let app: FastifyInstance;
  const baseConfig = getConfig();
  const config = { ...baseConfig, VALKEY_URL: testValkeyUrl };

  beforeAll(async () => {
    await setupTestDatabase();

    adminClient = new pg.Client({ connectionString: adminUrl });
    await adminClient.connect();

    appPool = new pg.Pool({ connectionString: runtimeUrl, max: 10 });
    valkey = new Redis(config.VALKEY_URL);

    app = await buildApp({ db: appPool, valkey, config }, { logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await valkey.quit();
    await appPool.end();
    await adminClient.end();
  });

  beforeEach(async () => {
    await adminClient.query(
      "TRUNCATE workspaces, users, workspace_members, audit_logs, sessions, workspace_invites, channels, channel_members, messages, message_reactions, attachments, polls, poll_options, poll_votes, roles, member_roles, role_requests, email_domain_rules, moderation_actions CASCADE",
    );
  });

  function authed(token: string, hasBody = false) {
    return {
      origin: config.WEB_ORIGIN,
      ...(hasBody ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${token}`,
    };
  }

  async function createUser(email: string, displayName: string, isSuperAdmin = false) {
    const userId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO users (id, email, display_name, email_verified_at, is_super_admin, created_at)
       VALUES ($1, $2, $3, now(), $4, now())`,
      [userId, email, displayName, isSuperAdmin],
    );
    const expiresAt = new Date(Date.now() + 30 * 86400000);
    await adminClient.query(
      `INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, now())`,
      [sessionId, userId, crypto.randomBytes(32).toString("hex"), expiresAt],
    );
    const token = await signAccessToken({ userId, sessionId }, config.JWT_ACCESS_SECRET);
    return { userId, sessionId, token, email, displayName };
  }

  it("1. Migration 0046 converts existing 'owner' rows to 'admin', adds users.is_super_admin, and enforces new CHECK", async () => {
    assertLocalhost(adminUrl);
    const migRes = await adminClient.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM drizzle.__drizzle_migrations`,
    );
    expect(Number(migRes.rows[0]?.count)).toBe(EXPECTED_MIGRATION_COUNT);

    // Run 0000..0004 on an isolated scratch local DB, seed 'owner', then apply 0046
    const scratchDb = `empulz_chat_mig_check_${crypto.randomBytes(3).toString("hex")}`;
    const scratchUrlObj = new URL(adminUrl);
    scratchUrlObj.pathname = `/${scratchDb}`;
    const scratchUrl = scratchUrlObj.toString();

    await adminClient.query(`CREATE DATABASE ${scratchDb}`);
    const scratchClient = new pg.Client({ connectionString: scratchUrl });
    await scratchClient.connect();

    try {
      await scratchClient.query(`
        CREATE FUNCTION public.uuidv7() RETURNS uuid AS $$
          SELECT gen_random_uuid();
        $$ LANGUAGE SQL VOLATILE;
      `);

      const preMigrations = [
        "0000_yummy_stepford_cuckoos.sql",
        "0001_rls_and_security.sql",
        "0002_minimal_grants.sql",
        "0003_sessions_and_nullable_audit_workspace.sql",
        "0004_workspace_invites_and_roles.sql",
      ];
      for (const file of preMigrations) {
        const sql = fs.readFileSync(path.join(DRIZZLE_DIR, file), "utf8");
        await scratchClient.query(sql);
      }

      const wsId = crypto.randomUUID();
      const ownerId = crypto.randomUUID();
      const adminId = crypto.randomUUID();
      const memberId = crypto.randomUUID();

      await scratchClient.query(
        `INSERT INTO workspaces (id, slug, name) VALUES ($1, 'old-ws', 'Old WS')`,
        [wsId],
      );
      await scratchClient.query(
        `INSERT INTO users (id, email, display_name) VALUES
         ($1, 'o@old.test', 'Old Owner'),
         ($2, 'a@old.test', 'Old Admin'),
         ($3, 'm@old.test', 'Old Member')`,
        [ownerId, adminId, memberId],
      );
      await scratchClient.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
         ($1, $2, 'owner'),
         ($1, $3, 'admin'),
         ($1, $4, 'member')`,
        [wsId, ownerId, adminId, memberId],
      );

      // Apply 0046
      const mig0046 = fs.readFileSync(
        path.join(DRIZZLE_DIR, "0046_super_admin_and_roles.sql"),
        "utf8",
      );
      await scratchClient.query(mig0046);

      // Verify users.is_super_admin defaults to false
      const uRes = await scratchClient.query<{ is_super_admin: boolean }>(
        `SELECT is_super_admin FROM users WHERE id = $1`,
        [ownerId],
      );
      expect(uRes.rows[0]?.is_super_admin).toBe(false);

      // Verify 'owner' became 'admin', others preserved
      const mRes = await scratchClient.query<{ user_id: string; role: string }>(
        `SELECT user_id, role FROM workspace_members WHERE workspace_id = $1`,
        [wsId],
      );
      const roleMap = new Map(mRes.rows.map((r) => [r.user_id, r.role]));
      expect(roleMap.get(ownerId)).toBe("admin");
      expect(roleMap.get(adminId)).toBe("admin");
      expect(roleMap.get(memberId)).toBe("member");

      // Verify 'owner' is now rejected by CHECK constraint
      const anotherId = crypto.randomUUID();
      await scratchClient.query(
        `INSERT INTO users (id, email, display_name) VALUES ($1, 'x@old.test', 'X')`,
        [anotherId],
      );
      await expect(
        scratchClient.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
          [wsId, anotherId],
        ),
      ).rejects.toThrow(/check/i);
    } finally {
      await scratchClient.end();
      await adminClient.query(`DROP DATABASE IF EXISTS ${scratchDb} WITH (FORCE)`);
    }
  });

  it("2. CLI grantSuperAdminByEmail enforces existing account, max 4, joins/upgrades all workspaces, and writes audit log", async () => {
    await expect(grantSuperAdminByEmail("missing@test.local", adminUrl)).rejects.toThrow(
      /Account not found/i,
    );

    const sa1 = await createUser("sa1@test.local", "SA 1", false);
    const sa2 = await createUser("sa2@test.local", "SA 2", false);
    const sa3 = await createUser("sa3@test.local", "SA 3", false);
    const sa4 = await createUser("sa4@test.local", "SA 4", false);
    const sa5 = await createUser("sa5@test.local", "SA 5", false);

    // Create two existing workspaces before granting sa1
    const ws1 = crypto.randomUUID();
    const ws2 = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO workspaces (id, slug, name) VALUES ($1, 'ws-one', 'WS One'), ($2, 'ws-two', 'WS Two')`,
      [ws1, ws2],
    );
    await adminClient.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')`,
      [ws1, sa1.userId],
    );

    const res1 = await grantSuperAdminByEmail(sa1.email, adminUrl);
    expect(res1.workspacesUpdated).toBe(2);

    const uCheck = await adminClient.query<{ is_super_admin: boolean }>(
      `SELECT is_super_admin FROM users WHERE id = $1`,
      [sa1.userId],
    );
    expect(uCheck.rows[0]?.is_super_admin).toBe(true);

    const mCheck = await adminClient.query<{ workspace_id: string; role: string }>(
      `SELECT workspace_id, role FROM workspace_members WHERE user_id = $1`,
      [sa1.userId],
    );
    expect(mCheck.rows).toHaveLength(2);
    expect(mCheck.rows.every((r) => r.role === "superadmin")).toBe(true);

    const auditCheck = await adminClient.query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE actor_id = $1 AND action = 'user.superadmin_granted'`,
      [sa1.userId],
    );
    expect(auditCheck.rows).toHaveLength(1);

    await grantSuperAdminByEmail(sa2.email, adminUrl);
    await grantSuperAdminByEmail(sa3.email, adminUrl);
    await grantSuperAdminByEmail(sa4.email, adminUrl);

    // 5th superadmin must be refused
    await expect(grantSuperAdminByEmail(sa5.email, adminUrl)).rejects.toThrow(/maximum of 4/i);
  });

  it("3. Superadmin-only workspace creation, random slug suffix, real creator role, and auto-adding every is_super_admin user", async () => {
    const regular = await createUser("regular@test.local", "Regular", false);

    // Even when 0 superadmins and 0 workspaces exist, regular user cannot create workspace
    const denied = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(regular.token, true),
      payload: { name: "Blocked WS" },
    });
    expect(denied.statusCode).toBe(403);

    const sa1 = await createUser("sa-a@test.local", "SA A", true);
    const sa2 = await createUser("sa-b@test.local", "SA B", true);

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(sa1.token, true),
      payload: { name: "Alpha Team" },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json<{
      workspace: { id: string; slug: string; name: string; role: string };
    }>();
    expect(body.workspace.role).toBe("superadmin");
    expect(body.workspace.slug).toMatch(/^alpha-team-[a-f0-9]{8}$/);

    // Both sa1 and sa2 were added as 'superadmin'
    const membersRes = await adminClient.query<{ user_id: string; role: string }>(
      `SELECT user_id, role FROM workspace_members WHERE workspace_id = $1`,
      [body.workspace.id],
    );
    const byUser = new Map(membersRes.rows.map((r) => [r.user_id, r.role]));
    expect(byUser.get(sa1.userId)).toBe("superadmin");
    expect(byUser.get(sa2.userId)).toBe("superadmin");
    expect(byUser.has(regular.userId)).toBe(false);
  });

  it("4. Enforces all role hierarchy rules across superadmin, admin, and member (promote/demote, remove, leave, invites, channels, timeout, guest expiry, no API superadmin)", async () => {
    const sa1 = await createUser("hier-sa1@test.local", "SA1", true);
    const sa2 = await createUser("hier-sa2@test.local", "SA2", true);
    const admin1 = await createUser("hier-admin1@test.local", "Admin1");
    const admin2 = await createUser("hier-admin2@test.local", "Admin2");
    const member1 = await createUser("hier-mem1@test.local", "Member1");
    const member2 = await createUser("hier-mem2@test.local", "Member2");

    const wsRes = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(sa1.token, true),
      payload: { name: "Hierarchy Corp" },
    });
    expect(wsRes.statusCode).toBe(201);
    const wsId = wsRes.json<{ workspace: { id: string } }>().workspace.id;

    await adminClient.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
       ($1, $2, 'admin'),
       ($1, $3, 'admin'),
       ($1, $4, 'member'),
       ($1, $5, 'member')`,
      [wsId, admin1.userId, admin2.userId, member1.userId, member2.userId],
    );

    // No API route may grant or remove superadmin
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}`,
          headers: authed(sa1.token, true),
          payload: { role: "superadmin" },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${sa2.userId}`,
          headers: authed(sa1.token, true),
          payload: { role: "admin" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/invites`,
          headers: authed(sa1.token, true),
          payload: { email: "nope@test.local", role: "superadmin" },
        })
      ).statusCode,
    ).toBe(400);

    // Promote/demote: only superadmin can promote to admin or demote admin
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}`,
          headers: authed(admin1.token, true),
          payload: { role: "admin" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${admin2.userId}`,
          headers: authed(admin1.token, true),
          payload: { role: "member" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}`,
          headers: authed(member2.token, true),
          payload: { role: "admin" },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}`,
          headers: authed(sa1.token, true),
          payload: { role: "admin" },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}`,
          headers: authed(sa1.token, true),
          payload: { role: "member" },
        })
      ).statusCode,
    ).toBe(200);

    // Admin can manage (timeout, guest-expiry) and remove members only, never admin or superadmin
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/members/${admin2.userId}/timeout`,
          headers: authed(admin1.token, true),
          payload: { durationSeconds: 60 },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/members/${sa1.userId}/timeout`,
          headers: authed(admin1.token, true),
          payload: { durationSeconds: 60 },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}/timeout`,
          headers: authed(admin1.token, true),
          payload: { durationSeconds: 60 },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${admin2.userId}/guest-expiry`,
          headers: authed(admin1.token, true),
          payload: { guestExpiresAt: new Date(Date.now() + 86400000).toISOString() },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${sa1.userId}/guest-expiry`,
          headers: authed(admin1.token, true),
          payload: { guestExpiresAt: new Date(Date.now() + 86400000).toISOString() },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/v1/workspaces/${wsId}/members/${member1.userId}/guest-expiry`,
          headers: authed(admin1.token, true),
          payload: { guestExpiresAt: new Date(Date.now() + 86400000).toISOString() },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${wsId}/members/${admin2.userId}`,
          headers: authed(admin1.token),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${wsId}/members/${sa1.userId}`,
          headers: authed(admin1.token),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${wsId}/members/${member2.userId}`,
          headers: authed(admin1.token),
        })
      ).statusCode,
    ).toBe(200);

    // Invites: admin can invite member, NOT admin; superadmin can invite both; member cannot
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/invites`,
          headers: authed(admin1.token, true),
          payload: { email: "inv-mem@test.local", role: "member" },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/invites`,
          headers: authed(admin1.token, true),
          payload: { email: "inv-adm@test.local", role: "admin" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/invites`,
          headers: authed(sa1.token, true),
          payload: { email: "inv-adm-ok@test.local", role: "admin" },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/invites`,
          headers: authed(member1.token, true),
          payload: { email: "inv-nope@test.local", role: "member" },
        })
      ).statusCode,
    ).toBe(403);

    // Channels: superadmin and admin can create; member cannot
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/channels`,
          headers: authed(sa1.token, true),
          payload: { name: "sa-chan", type: "public" },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/channels`,
          headers: authed(admin1.token, true),
          payload: { name: "adm-chan", type: "public" },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/channels`,
          headers: authed(member1.token, true),
          payload: { name: "mem-chan", type: "public" },
        })
      ).statusCode,
    ).toBe(403);

    // Leave: admin CAN leave; superadmin can leave if >= 2; last superadmin CANNOT leave
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${wsId}/members/me`,
          headers: authed(admin1.token),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${wsId}/members/me`,
          headers: authed(sa2.token),
        })
      ).statusCode,
    ).toBe(200);
    const lastLeave = await app.inject({
      method: "DELETE",
      url: `/api/v1/workspaces/${wsId}/members/me`,
      headers: authed(sa1.token),
    });
    expect(lastLeave.statusCode).toBe(400);
    expect(lastLeave.json().error.code).toBe("CANNOT_LEAVE_AS_LAST_SUPERADMIN");
  });

  it("5. Custom ADMINISTRATOR role: superadmin-only create/approve/governance, admin cannot review admin/superadmin role requests, and DMs always require membership", async () => {
    const sa = await createUser("cust-sa@test.local", "SA", true);
    const admin = await createUser("cust-adm@test.local", "Admin");
    const member = await createUser("cust-mem@test.local", "Member");
    const dmUserA = await createUser("cust-dma@test.local", "DM A");
    const dmUserB = await createUser("cust-dmb@test.local", "DM B");

    const wsRes = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(sa.token, true),
      payload: { name: "Custom Roles WS" },
    });
    const wsId = wsRes.json<{ workspace: { id: string } }>().workspace.id;

    await adminClient.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
       ($1, $2, 'admin'),
       ($1, $3, 'member'),
       ($1, $4, 'member'),
       ($1, $5, 'member')`,
      [wsId, admin.userId, member.userId, dmUserA.userId, dmUserB.userId],
    );

    // Admin cannot create ADMINISTRATOR role; superadmin can
    const admCreateRole = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/roles`,
      headers: authed(admin.token, true),
      payload: {
        name: "IllegalAdmin",
        permissionsBitwise: formatPermissionBits(Permissions.ADMINISTRATOR),
      },
    });
    expect(admCreateRole.statusCode).toBe(403);

    const saCreateRole = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/roles`,
      headers: authed(sa.token, true),
      payload: {
        name: "FullAdmin",
        permissionsBitwise: formatPermissionBits(Permissions.ADMINISTRATOR),
      },
    });
    expect(saCreateRole.statusCode).toBe(201);
    const adminCustomRoleId = saCreateRole.json<{ role: { id: string } }>().role.id;

    const normalRoleRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/roles`,
      headers: authed(admin.token, true),
      payload: { name: "Helper", permissionsBitwise: "0" },
    });
    expect(normalRoleRes.statusCode).toBe(201);
    const normalRoleId = normalRoleRes.json<{ role: { id: string } }>().role.id;

    // Admin cannot set ADMINISTRATOR role as defaultRoleId in domain governance
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/governance/domain-rules`,
          headers: authed(admin.token, true),
          payload: { domain: "acme.test", autoJoinEnabled: true, defaultRoleId: adminCustomRoleId },
        })
      ).statusCode,
    ).toBe(403);

    // Role request for ADMINISTRATOR: member requests, admin cannot approve, superadmin can
    const reqAdminRole = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/role-requests`,
      headers: authed(member.token, true),
      payload: { roleId: adminCustomRoleId },
    });
    expect(reqAdminRole.statusCode).toBe(201);
    const reqAdminRoleId = reqAdminRole.json<{ request: { id: string } }>().request.id;

    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/role-requests/${reqAdminRoleId}/review`,
          headers: authed(admin.token, true),
          payload: { action: "approve" },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/role-requests/${reqAdminRoleId}/review`,
          headers: authed(sa.token, true),
          payload: { action: "approve" },
        })
      ).statusCode,
    ).toBe(200);

    // Admin cannot approve/reject a role request submitted by another admin
    const admin2 = await createUser("cust-adm2@test.local", "Admin 2");
    await adminClient.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')`,
      [wsId, admin2.userId],
    );
    const admReq = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/role-requests`,
      headers: authed(admin2.token, true),
      payload: { roleId: normalRoleId },
    });
    expect(admReq.statusCode).toBe(201);
    const admReqId = admReq.json<{ request: { id: string } }>().request.id;

    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/workspaces/${wsId}/role-requests/${admReqId}/review`,
          headers: authed(admin.token, true),
          payload: { action: "approve" },
        })
      ).statusCode,
    ).toBe(403);

    // Also give 'admin' the ADMINISTRATOR custom role to test both admin & member with ADMINISTRATOR
    await adminClient.query(
      `INSERT INTO member_roles (workspace_id, user_id, role_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [wsId, admin.userId, adminCustomRoleId],
    );

    // Private channel: member with ADMINISTRATOR CAN access without channel membership
    const privCh = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/channels`,
      headers: authed(sa.token, true),
      payload: { name: "secret-ops", type: "private" },
    });
    const privChId = privCh.json<{ channel: { id: string } }>().channel.id;
    expect(
      (
        await app.inject({
          method: "GET",
          url: `/api/v1/workspaces/${wsId}/channels/${privChId}/messages`,
          headers: authed(member.token),
        })
      ).statusCode,
    ).toBe(200);

    // DM between dmUserA and dmUserB: neither member (with ADMINISTRATOR) nor admin (with ADMINISTRATOR) nor sa can read/post
    const dmRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/dms`,
      headers: authed(dmUserA.token, true),
      payload: { userId: dmUserB.userId },
    });
    expect(dmRes.statusCode).toBe(200);
    const dmId = dmRes.json<{ channel: { id: string } }>().channel.id;

    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${wsId}/channels/${dmId}/messages`,
      headers: authed(dmUserA.token, true),
      payload: { body: "Private DM secret", clientMsgId: crypto.randomUUID() },
    });

    for (const outsider of [member, admin, sa]) {
      expect(
        (
          await app.inject({
            method: "GET",
            url: `/api/v1/workspaces/${wsId}/channels/${dmId}/messages`,
            headers: authed(outsider.token),
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: "POST",
            url: `/api/v1/workspaces/${wsId}/channels/${dmId}/messages`,
            headers: authed(outsider.token, true),
            payload: { body: "Intrusion", clientMsgId: crypto.randomUUID() },
          })
        ).statusCode,
      ).toBe(404);
    }
  });

  it("6. Delete server: superadmin-only, exact confirmation string, works as empulz_app via ON DELETE CASCADE, preserves other workspace", async () => {
    const sa = await createUser("del-sa@test.local", "Del SA", true);
    const admin = await createUser("del-adm@test.local", "Del Admin");
    const member = await createUser("del-mem@test.local", "Del Member");

    const ws1Res = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(sa.token, true),
      payload: { name: "Doomed Server" },
    });
    const ws1 = ws1Res.json<{ workspace: { id: string } }>().workspace.id;

    const ws2Res = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(sa.token, true),
      payload: { name: "Surviving Server" },
    });
    const ws2 = ws2Res.json<{ workspace: { id: string } }>().workspace.id;

    await adminClient.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member')`,
      [ws1, admin.userId, member.userId],
    );

    // Populate ws1 with public channel, private channel, messages, thread reply, reactions, attachment, poll, pin, invite, audit log
    const pubChRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels`,
      headers: authed(sa.token, true),
      payload: { name: "general-chat", type: "public" },
    });
    const pubChId = pubChRes.json<{ channel: { id: string } }>().channel.id;

    const privChRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels`,
      headers: authed(sa.token, true),
      payload: { name: "secret-chat", type: "private" },
    });
    const privChId = privChRes.json<{ channel: { id: string } }>().channel.id;

    const rootMsgRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels/${pubChId}/messages`,
      headers: authed(sa.token, true),
      payload: { body: "Root message", clientMsgId: crypto.randomUUID() },
    });
    const rootMsgId = rootMsgRes.json<{ message: { id: string } }>().message.id;

    // Thread reply
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels/${pubChId}/messages`,
      headers: authed(sa.token, true),
      payload: {
        body: "Thread reply",
        parentMessageId: rootMsgId,
        clientMsgId: crypto.randomUUID(),
      },
    });

    // Reaction
    await app.inject({
      method: "PUT",
      url: `/api/v1/workspaces/${ws1}/channels/${pubChId}/messages/${rootMsgId}/reactions/%F0%9F%91%8D`,
      headers: authed(sa.token),
    });

    // Pin
    await app.inject({
      method: "PUT",
      url: `/api/v1/workspaces/${ws1}/channels/${pubChId}/messages/${rootMsgId}/pin`,
      headers: authed(sa.token),
    });

    // Poll
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels/${pubChId}/polls`,
      headers: authed(sa.token, true),
      payload: { question: "Lunch?", options: ["Tacos", "Sushi"] },
    });

    // Attachment (file row)
    await adminClient.query(
      `INSERT INTO attachments (workspace_id, message_id, uploader_id, storage_key, file_name, mime_type, file_size, status)
       VALUES ($1, $2, $3, $4, 'note.txt', 'text/plain', 12, 'ready')`,
      [ws1, rootMsgId, sa.userId, `${ws1}--note.txt`],
    );

    // Invite
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/invites`,
      headers: authed(sa.token, true),
      payload: { maxUses: 3, expiresInHours: 24 },
    });

    // Private channel message
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${ws1}/channels/${privChId}/messages`,
      headers: authed(sa.token, true),
      payload: { body: "Private msg", clientMsgId: crypto.randomUUID() },
    });

    // Non-superadmin cannot delete
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${ws1}`,
          headers: authed(admin.token, true),
          payload: { confirmation: "I want to delete Doomed Server" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${ws1}`,
          headers: authed(member.token, true),
          payload: { confirmation: "I want to delete Doomed Server" },
        })
      ).statusCode,
    ).toBe(403);

    // Wrong confirmation returns 400
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/workspaces/${ws1}`,
          headers: authed(sa.token, true),
          payload: { confirmation: "delete Doomed Server" },
        })
      ).statusCode,
    ).toBe(400);

    // Exact confirmation deletes as empulz_app via ON DELETE CASCADE
    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/workspaces/${ws1}`,
      headers: authed(sa.token, true),
      payload: { confirmation: "I want to delete Doomed Server" },
    });
    expect(delRes.statusCode).toBe(200);

    // Confirm 0 rows remain for ws1 across all tables
    const tablesWithWorkspaceId = [
      "workspaces:id",
      "workspace_members:workspace_id",
      "channels:workspace_id",
      "channel_members:workspace_id",
      "messages:workspace_id",
      "message_reactions:workspace_id",
      "attachments:workspace_id",
      "polls:workspace_id",
      "workspace_invites:workspace_id",
      "audit_logs:workspace_id",
    ];
    for (const entry of tablesWithWorkspaceId) {
      const [tbl, col] = entry.split(":");
      const res = await adminClient.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM ${tbl} WHERE ${col} = $1`,
        [ws1],
      );
      expect(Number(res.rows[0]?.count)).toBe(0);
    }

    // Confirm ws2 is untouched
    const ws2Check = await adminClient.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM workspaces WHERE id = $1`,
      [ws2],
    );
    expect(Number(ws2Check.rows[0]?.count)).toBe(1);
    const ws2Channels = await adminClient.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM channels WHERE workspace_id = $1`,
      [ws2],
    );
    expect(Number(ws2Channels.rows[0]?.count)).toBeGreaterThanOrEqual(1);
  });
});
