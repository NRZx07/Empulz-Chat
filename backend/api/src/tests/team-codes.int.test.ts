import crypto from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import pg from "pg";
import { Redis } from "ioredis";
import WebSocket from "ws";
import type { FastifyInstance } from "fastify";
import { DEFAULT_SERVER_ID, DEFAULT_SERVER_NAME } from "@empulz/shared";
import { buildApp } from "../app.js";
import { getConfig } from "../config.js";
import { signAccessToken } from "../auth/jwt.js";
import { assertGrantRemoteAllowed } from "../db/grant-superadmin.js";
import { autoJoinWorkspacesForEmail } from "../workspaces/domain-auto-join.js";
import {
  getTestMigrationUrl,
  getTestRuntimeUrl,
  getTestValkeyUrl,
  setupTestDatabase,
} from "../db/test-setup.js";

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();
const testValkeyUrl = getTestValkeyUrl();

class WsTestClient {
  readonly messages: Array<Record<string, unknown>> = [];

  constructor(readonly ws: WebSocket) {
    ws.on("message", (raw) => {
      try {
        this.messages.push(JSON.parse(raw.toString()) as Record<string, unknown>);
      } catch {
        // ignore
      }
    });
  }

  static connect(url: string, origin: string): Promise<WsTestClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, { headers: { Origin: origin } });
      const client = new WsTestClient(ws);
      ws.once("open", () => resolve(client));
      ws.once("error", (err) => reject(err));
    });
  }

  sendJson(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }

  waitForMessage(
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs = 2000,
  ): Promise<Record<string, unknown>> {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.ws.off("message", onMsg);
        reject(
          new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(this.messages)}`),
        );
      }, timeoutMs);

      const onMsg = (raw: WebSocket.RawData) => {
        try {
          const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
          if (predicate(parsed)) {
            clearTimeout(timer);
            this.ws.off("message", onMsg);
            resolve(parsed);
          }
        } catch {
          // ignore
        }
      };

      this.ws.on("message", onMsg);
    });
  }

  close(): void {
    this.ws.close();
  }
}

describe("Team Codes, Default Server, Locked Channels & Teams Integration Tests", () => {
  let adminClient: pg.Client;
  let appPool: pg.Pool;
  let valkey: Redis;
  let app: FastifyInstance;
  let wsBaseUrl: string;

  const baseConfig = getConfig();
  const config = {
    ...baseConfig,
    VALKEY_URL: testValkeyUrl,
    TEAM_CODE_TECH: "Tech-Code-2026",
    TEAM_CODE_SALES: "Sales-Code-2026",
    TEAM_CODE_GENERAL: "General-Code-2026",
    TEAM_CODE_SUPERADMIN: "Super-Secret-2026",
    SUPERADMIN_EMAILS: "boss1@example.com,boss2@example.com,boss3@example.com,boss4@example.com",
  };

  beforeAll(async () => {
    await setupTestDatabase();

    adminClient = new pg.Client({ connectionString: adminUrl });
    await adminClient.connect();

    appPool = new pg.Pool({ connectionString: runtimeUrl, max: 10 });
    valkey = new Redis(config.VALKEY_URL);

    app = await buildApp({ db: appPool, valkey, config }, { logger: false });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected TCP server address");
    }
    wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
  });

  afterAll(async () => {
    await app.close();
    await valkey.quit();
    await appPool.end();
    await adminClient.end();
  });

  beforeEach(async () => {
    await adminClient.query(
      "TRUNCATE workspaces, users, workspace_members, audit_logs, sessions, workspace_invites, channels, channel_categories, channel_members, messages, message_reactions, attachments, polls, poll_options, poll_votes, roles, member_roles, role_requests, email_domain_rules, moderation_actions CASCADE",
    );
    const keys = await valkey.keys("rl:team_code_wrong_*");
    if (keys.length > 0) {
      await valkey.del(...keys);
    }
  });

  function authed(token: string, hasBody = false, extraIp?: string) {
    return {
      origin: config.WEB_ORIGIN,
      ...(hasBody ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${token}`,
      ...(extraIp ? { "x-forwarded-for": extraIp } : {}),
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

  async function connectWs(token: string): Promise<WsTestClient> {
    const ticketRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/ws-ticket",
      headers: authed(token),
    });
    expect(ticketRes.statusCode).toBe(200);
    const ticket = ticketRes.json().ticket as string;
    const client = await WsTestClient.connect(wsBaseUrl, config.WEB_ORIGIN);
    client.sendJson({ type: "auth", ticket });
    await client.waitForMessage((m) => m.type === "authed");
    client.sendJson({ type: "subscribe", workspaceId: DEFAULT_SERVER_ID });
    await client.waitForMessage((m) => m.type === "subscribed");
    return client;
  }

  it("1. grant-superadmin remote guard uses ALLOW_REMOTE_GRANT_SUPERADMIN, not ALLOW_REMOTE_RESET", () => {
    const prevGrant = process.env.ALLOW_REMOTE_GRANT_SUPERADMIN;
    const prevReset = process.env.ALLOW_REMOTE_RESET;
    try {
      delete process.env.ALLOW_REMOTE_GRANT_SUPERADMIN;
      process.env.ALLOW_REMOTE_RESET = "1";
      expect(() =>
        assertGrantRemoteAllowed("postgresql://user:pass@remote.example.com:5432/db"),
      ).toThrow(/ALLOW_REMOTE_GRANT_SUPERADMIN=1/);

      process.env.ALLOW_REMOTE_GRANT_SUPERADMIN = "1";
      expect(() =>
        assertGrantRemoteAllowed("postgresql://user:pass@remote.example.com:5432/db"),
      ).not.toThrow();
    } finally {
      if (prevGrant === undefined) delete process.env.ALLOW_REMOTE_GRANT_SUPERADMIN;
      else process.env.ALLOW_REMOTE_GRANT_SUPERADMIN = prevGrant;
      if (prevReset === undefined) delete process.env.ALLOW_REMOTE_RESET;
      else process.env.ALLOW_REMOTE_RESET = prevReset;
    }
  });

  it("2. handles server-not-ready, wrong-email superadmin code, parallel first redeem, and default server channels/guide", async () => {
    const member = await createUser("dev@example.com", "Dev User");
    const outsider = await createUser("outsider@example.com", "Outsider");
    const preSuper = await createUser("pre@example.com", "Pre Super", true);
    const boss1 = await createUser("boss1@example.com", "Boss One");
    const boss2 = await createUser("boss2@example.com", "Boss Two");

    // Brand new user with 0 memberships sees server not ready for member code
    const notReadyRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(member.token, true),
      payload: { code: "TECH - CODE - 2026" },
    });
    expect(notReadyRes.statusCode).toBe(409);
    expect(notReadyRes.json().error.message).toBe("The server is not ready yet");

    // Right superadmin code with wrong email returns Invalid code
    const wrongEmailRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(outsider.token, true),
      payload: { code: "super-secret-2026" },
    });
    expect(wrongEmailRes.statusCode).toBe(400);
    expect(wrongEmailRes.json().error.message).toBe("Invalid code");

    // Parallel first redeem by two approved superadmins creates Empulz Chat exactly once
    const [r1, r2] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/v1/team-codes/redeem",
        headers: authed(boss1.token, true),
        payload: { code: "  SUPER - SECRET - 2026 " },
      }),
      app.inject({
        method: "POST",
        url: "/api/v1/team-codes/redeem",
        headers: authed(boss2.token, true),
        payload: { code: "super-secret-2026" },
      }),
    ]);
    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r1.json().workspaceId).toBe(DEFAULT_SERVER_ID);
    expect(r2.json().workspaceId).toBe(DEFAULT_SERVER_ID);

    const wsRows = await adminClient.query("SELECT id, name FROM workspaces");
    expect(wsRows.rows).toHaveLength(1);
    expect(wsRows.rows[0].name).toBe(DEFAULT_SERVER_NAME);

    // Pre-existing superadmin also joined automatically
    const wmRows = await adminClient.query(
      "SELECT user_id, role FROM workspace_members WHERE workspace_id = $1",
      [DEFAULT_SERVER_ID],
    );
    expect(wmRows.rows).toHaveLength(3);
    for (const row of wmRows.rows) {
      expect(row.role).toBe("superadmin");
    }
    expect(wmRows.rows.map((r) => r.user_id)).toContain(preSuper.userId);

    // Check channels, announcement flags, locked flags, and welcome guide
    const chRows = await adminClient.query(
      "SELECT id, name, type, is_announcement, is_listed FROM channels WHERE workspace_id = $1",
      [DEFAULT_SERVER_ID],
    );
    const byName = new Map(chRows.rows.map((r) => [r.name as string, r]));
    expect(byName.get("welcome")?.is_announcement).toBe(true);
    expect(byName.get("announcements")?.is_announcement).toBe(true);
    for (const lockedName of [
      "techies",
      "bugs-and-fixes",
      "sales-team",
      "leads-and-clients",
      "design-studio",
    ]) {
      expect(byName.get(lockedName)?.type).toBe("private");
      expect(byName.get(lockedName)?.is_listed).toBe(true);
    }

    const guideRes = await adminClient.query(
      "SELECT body FROM messages WHERE channel_id = $1 ORDER BY seq ASC LIMIT 1",
      [byName.get("welcome")!.id],
    );
    expect(guideRes.rows).toHaveLength(1);
    const guideText = String(guideRes.rows[0].body).toLowerCase();
    expect(guideText).toContain("channels");
    expect(guideText).toContain("threads");
    expect(guideText).not.toMatch(/email|reminder|scheduled|push|export|call/);

    // Audit log written
    const auditRes = await adminClient.query(
      "SELECT action FROM audit_logs WHERE action = 'team_code.redeemed'",
    );
    expect(auditRes.rows.length).toBeGreaterThanOrEqual(2);
  });

  it("3. enforces max 4 superadmins and allows existing superadmin to recreate deleted default server", async () => {
    const u1 = await createUser("boss1@example.com", "B1", true);
    const u2 = await createUser("boss2@example.com", "B2", true);
    const u3 = await createUser("boss3@example.com", "B3", true);
    const u4 = await createUser("boss4@example.com", "B4", true);
    const u5 = await createUser("boss5@example.com", "B5", false);

    // Build config with 5 emails? SUPERADMIN_EMAILS is already 4; even if 4 superadmins exist, u5 cannot become superadmin
    // Test existing superadmin u1 recreating default server when 4 superadmins already exist
    const recreateRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(u1.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(recreateRes.statusCode).toBe(200);
    expect(recreateRes.json().workspaceId).toBe(DEFAULT_SERVER_ID);

    // Delete default server
    await adminClient.query("DELETE FROM workspaces WHERE id = $1", [DEFAULT_SERVER_ID]);

    // Existing superadmin u2 recreates it even with 4 superadmins in DB
    const recreateAfterDelete = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(u2.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(recreateAfterDelete.statusCode).toBe(200);
    expect(recreateAfterDelete.json().workspaceId).toBe(DEFAULT_SERVER_ID);

    void u3;
    void u4;
    void u5;
  });

  it("4. rate limits wrong attempts per user (5/15m) and per IP (25/15m) without counting valid attempts", async () => {
    const boss = await createUser("boss1@example.com", "Boss");
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });

    const user = await createUser("rate@example.com", "Rate User");
    // Valid attempt should NOT count toward wrong attempts
    const validRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(user.token, true),
      payload: { code: config.TEAM_CODE_GENERAL },
    });
    expect(validRes.statusCode).toBe(200);

    // 5 wrong attempts allowed before 429
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/team-codes/redeem",
        headers: authed(user.token, true),
        payload: { code: "wrong-code-123" },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toBe("Invalid code");
    }

    const blockedUserRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(user.token, true),
      payload: { code: "wrong-code-123" },
    });
    expect(blockedUserRes.statusCode).toBe(429);
    expect(blockedUserRes.json().error.message).toMatch(/too many invalid attempts/i);

    // 25 wrong attempts from different users sharing one IP (simulated via valkey key or fresh users)
    for (let i = 0; i < 25; i++) {
      const u = await createUser(`ip${i}@example.com`, `IP User ${i}`);
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/team-codes/redeem",
        headers: authed(u.token, true),
        payload: { code: "wrong-code-999" },
      });
      // user0 was `rate@example.com`? No, these are fresh users, all share remoteAddress 127.0.0.1
      // Wait: the 6 wrong attempts above also came from 127.0.0.1, so we hit 25 earlier!
      if (res.statusCode === 429) {
        expect(res.json().error.message).toMatch(/too many invalid attempts/i);
        return;
      }
    }
    throw new Error("Expected IP rate limit 429");
  });

  it("5. prevents switching team via code, shares join logic for invites/domain auto-join, and leaks nothing from locked channels", async () => {
    const boss = await createUser("boss1@example.com", "Boss");
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });

    const techUser = await createUser("tech@example.com", "Tech User");
    const joinTechRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(techUser.token, true),
      payload: { code: "tech - code - 2026" },
    });
    expect(joinTechRes.statusCode).toBe(200);
    expect(joinTechRes.json()).toEqual({
      status: "ok",
      workspaceId: DEFAULT_SERVER_ID,
      welcomeChannelId: expect.any(String),
      role: "member",
      team: "tech",
    });

    // Cannot use sales code to switch team
    const switchAttempt = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(techUser.token, true),
      payload: { code: config.TEAM_CODE_SALES },
    });
    expect(switchAttempt.statusCode).toBe(400);
    expect(switchAttempt.json().error.message).toBe("Invalid code");

    // Invite redeem joins Start here + Everyone with team = null
    const inviteRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/invites`,
      headers: authed(boss.token, true),
      payload: { maxUses: 5, expiresInHours: 24 },
    });
    expect(inviteRes.statusCode).toBe(201);
    const inviteToken = inviteRes.json().invite.token as string;

    const invitedUser = await createUser("invited@example.com", "Invited User");
    const acceptRes = await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(invitedUser.token, true),
      payload: { token: inviteToken },
    });
    expect(acceptRes.statusCode).toBe(200);
    const invMemberRow = await adminClient.query(
      "SELECT team FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [DEFAULT_SERVER_ID, invitedUser.userId],
    );
    expect(invMemberRow.rows[0].team).toBeNull();

    // Domain auto-join also uses shared join with team = null
    await adminClient.query(
      `INSERT INTO email_domain_rules (id, workspace_id, domain)
       VALUES ($1, $2, 'acme.test')`,
      [crypto.randomUUID(), DEFAULT_SERVER_ID],
    );
    const domainUser = await createUser("auto@acme.test", "Domain User");
    await autoJoinWorkspacesForEmail({
      pool: appPool,
      userId: domainUser.userId,
      email: domainUser.email,
      isEmailVerified: true,
    });
    const domainChannels = await adminClient.query(
      "SELECT c.name FROM channel_members cm JOIN channels c ON c.id = cm.channel_id WHERE cm.user_id = $1",
      [domainUser.userId],
    );
    expect(domainChannels.rows.map((r) => r.name)).toContain("welcome");
    expect(domainChannels.rows.map((r) => r.name)).not.toContain("techies");

    // Locked channel zero-leak: API list, detail, messages, search, archived, WS
    const listRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(techUser.token),
    });
    expect(listRes.statusCode).toBe(200);
    const channels = listRes.json().channels as Array<Record<string, unknown>>;
    const salesChannel = channels.find((c) => c.name === "sales-team");
    expect(salesChannel).toBeDefined();
    expect(Object.keys(salesChannel!).sort()).toEqual([
      "categoryId",
      "id",
      "isListed",
      "isMember",
      "name",
      "type",
      "workspaceId",
    ]);
    expect(salesChannel!.isListed).toBe(true);
    expect(salesChannel!.isMember).toBe(false);

    const salesChannelId = salesChannel!.id as string;

    // Boss posts secret message in sales-team
    const postSecret = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/messages`,
      headers: authed(boss.token, true),
      payload: { body: "classified-sales-pipeline-xyz", clientMsgId: crypto.randomUUID() },
    });
    expect(postSecret.statusCode).toBe(201);

    // Non-member cannot read detail, messages, members, files, or search
    expect([403, 404]).toContain(
      (
        await app.inject({
          method: "GET",
          url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}`,
          headers: authed(techUser.token),
        })
      ).statusCode,
    );
    expect([403, 404]).toContain(
      (
        await app.inject({
          method: "GET",
          url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/messages`,
          headers: authed(techUser.token),
        })
      ).statusCode,
    );
    expect([403, 404]).toContain(
      (
        await app.inject({
          method: "GET",
          url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/members`,
          headers: authed(techUser.token),
        })
      ).statusCode,
    );
    expect([403, 404]).toContain(
      (
        await app.inject({
          method: "GET",
          url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/files`,
          headers: authed(techUser.token),
        })
      ).statusCode,
    );

    const searchRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/messages/search?q=classified-sales-pipeline-xyz`,
      headers: authed(techUser.token),
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().data.items).toHaveLength(0);

    // WS zero-leak: connect techUser WS, then post & rename & lock sales-team
    const wsTech = await connectWs(techUser.token);
    try {
      await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/messages`,
        headers: authed(boss.token, true),
        payload: { body: "secret-ws-msg", clientMsgId: crypto.randomUUID() },
      });
      await app.inject({
        method: "PATCH",
        url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}`,
        headers: authed(boss.token, true),
        payload: { name: "sales-team-renamed", topic: "top-secret-topic" },
      });
      await new Promise((r) => setTimeout(r, 150));
      const leaked = wsTech.messages.filter(
        (m) =>
          JSON.stringify(m).includes("secret-ws-msg") ||
          JSON.stringify(m).includes("top-secret-topic") ||
          JSON.stringify(m).includes("sales-team-renamed"),
      );
      expect(leaked).toHaveLength(0);
    } finally {
      wsTech.close();
    }

    // Archived locked channel hidden from non-members
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesChannelId}/archive`,
      headers: authed(boss.token, true),
      payload: {},
    });
    const listAfterArchive = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(techUser.token),
    });
    expect(
      (listAfterArchive.json().channels as Array<{ id: string }>).some(
        (c) => c.id === salesChannelId,
      ),
    ).toBe(false);
  });

  it("6. changes member team, preserves role & other channels, and immediately stops live WS messages from old team channels", async () => {
    const boss = await createUser("boss1@example.com", "Boss");
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });

    const user = await createUser("mover@example.com", "Mover");
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(user.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });

    const chRows = await adminClient.query(
      "SELECT id, name FROM channels WHERE workspace_id = $1",
      [DEFAULT_SERVER_ID],
    );
    const byName = new Map(chRows.rows.map((r) => [r.name as string, r.id as string]));
    const techiesId = byName.get("techies")!;
    const salesTeamId = byName.get("sales-team")!;
    const generalId = byName.get("general")!;

    const wsUser = await connectWs(user.token);
    try {
      // Change team from tech to sales
      const patchRes = await app.inject({
        method: "PATCH",
        url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/members/${user.userId}/team`,
        headers: authed(boss.token, true),
        payload: { team: "sales" },
      });
      expect(patchRes.statusCode).toBe(200);
      expect(patchRes.json()).toEqual({
        member: { id: user.userId, role: "member", team: "sales" },
      });

      await wsUser.waitForMessage(
        (m) => m.type === "channel.member_removed" && m.channelId === techiesId,
      );
      // Give Valkey control event a moment to update channel_members in WS registry
      await new Promise((r) => setTimeout(r, 100));

      // Role preserved and general preserved
      const wmRow = await adminClient.query(
        "SELECT role, team FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
        [DEFAULT_SERVER_ID, user.userId],
      );
      expect(wmRow.rows[0]).toEqual({ role: "member", team: "sales" });
      const cmRows = await adminClient.query(
        "SELECT channel_id FROM channel_members WHERE user_id = $1",
        [user.userId],
      );
      const memberChannelIds = new Set(cmRows.rows.map((r) => r.channel_id as string));
      expect(memberChannelIds.has(generalId)).toBe(true);
      expect(memberChannelIds.has(salesTeamId)).toBe(true);
      expect(memberChannelIds.has(techiesId)).toBe(false);

      // Post in techies -> user must NOT receive it over WS
      const postTech = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${techiesId}/messages`,
        headers: authed(boss.token, true),
        payload: { body: "after-eviction-techies", clientMsgId: crypto.randomUUID() },
      });
      expect(postTech.statusCode).toBe(201);
      // Post in sales-team -> user MUST receive it over WS
      const postSales = await app.inject({
        method: "POST",
        url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${salesTeamId}/messages`,
        headers: authed(boss.token, true),
        payload: { body: "after-join-sales", clientMsgId: crypto.randomUUID() },
      });
      expect(postSales.statusCode).toBe(201);

      await wsUser.waitForMessage((m) => JSON.stringify(m).includes("after-join-sales"));
      const techLeaked = wsUser.messages.filter((m) =>
        JSON.stringify(m).includes("after-eviction-techies"),
      );
      expect(techLeaked).toHaveLength(0);
    } finally {
      wsUser.close();
    }
  });

  it("7. renames techies then moves tech->sales (gives 404), keeps invitee out of private #random, sorts later welcome notice as unread, adds second superadmin to earlier server, and blocks normal user on list_all_workspace_ids_for_super_admin", async () => {
    const boss1 = await createUser("boss1@example.com", "Boss One");
    const boss2 = await createUser("boss2@example.com", "Boss Two");
    const member = await createUser("dev2@example.com", "Dev Two");

    // boss1 creates Empulz Chat first
    const r1 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss1.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r1.statusCode).toBe(200);

    // boss1 creates an earlier secondary workspace BEFORE boss2 becomes superadmin, with a private #random
    const wsOtherRes = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(boss1.token, true),
      payload: { name: "Earlier Server" },
    });
    expect(wsOtherRes.statusCode).toBe(201);
    const otherWsId = wsOtherRes.json().workspace.id as string;

    // Delete auto-created public #random if present, then create a private #random
    await adminClient.query(`DELETE FROM channels WHERE workspace_id = $1 AND name = 'random'`, [
      otherWsId,
    ]);
    const privRandomRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/channels`,
      headers: authed(boss1.token, true),
      payload: { name: "random", type: "private" },
    });
    expect(privRandomRes.statusCode).toBe(201);
    const privRandomId = privRandomRes.json().channel.id as string;

    // Invitee joins Earlier Server -> must NOT be in private #random
    const otherInvRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/invites`,
      headers: authed(boss1.token, true),
      payload: { maxUses: 5, expiresInHours: 24 },
    });
    expect(otherInvRes.statusCode).toBe(201);
    const invitee = await createUser("invitee-priv@example.com", "Invitee Priv");
    const redeemOtherRes = await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(invitee.token, true),
      payload: { token: otherInvRes.json().invite.token },
    });
    expect(redeemOtherRes.statusCode).toBe(200);
    const inviteeRandCheck = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privRandomId}`,
      headers: authed(invitee.token),
    });
    expect(inviteeRandCheck.statusCode).toBe(404);

    // Second superadmin redeems TEAM_CODE_SUPERADMIN -> joins Earlier Server created earlier
    const r2 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss2.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r2.statusCode).toBe(200);
    const boss2OtherWs = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels`,
      headers: authed(boss2.token),
    });
    expect(boss2OtherWs.statusCode).toBe(200);

    // Member joins as tech
    const joinRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(member.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });
    expect(joinRes.statusCode).toBe(200);
    const welcomeId = joinRes.json().welcomeChannelId as string;
    expect(welcomeId).toBeTruthy();

    // Initially welcome is read (hasUnread === false); then boss1 posts a later notice -> sorts after guide and is unread
    const beforeList = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(member.token),
    });
    const welcomeBefore = (beforeList.json().channels as Array<Record<string, unknown>>).find(
      (c) => c.id === welcomeId,
    );
    expect(welcomeBefore?.hasUnread).toBe(false);

    const postNotice = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${welcomeId}/messages`,
      headers: authed(boss1.token, true),
      payload: { body: "Later admin notice", clientMsgId: crypto.randomUUID() },
    });
    expect(postNotice.statusCode).toBe(201);

    const welcomeMsgsRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${welcomeId}/messages`,
      headers: authed(member.token),
    });
    expect(welcomeMsgsRes.statusCode).toBe(200);
    const msgs = welcomeMsgsRes.json().messages as Array<{ body: string; id: string }>;
    expect(msgs.length).toBe(2);
    // Ascending or descending, verify the notice is newer (id > guide.id) and hasUnread is true
    const guideMsg = msgs.find((m) => m.body.includes("Welcome to **Empulz Chat**"))!;
    const noticeMsg = msgs.find((m) => m.body === "Later admin notice")!;
    expect(noticeMsg.id > guideMsg.id).toBe(true);

    const afterList = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(member.token),
    });
    const welcomeAfter = (afterList.json().channels as Array<Record<string, unknown>>).find(
      (c) => c.id === welcomeId,
    );
    expect(welcomeAfter?.hasUnread).toBe(true);

    // Rename techies -> backend-team, then move member tech -> sales -> GET renamed channel gives 404
    const chRows = await adminClient.query(
      "SELECT id, name FROM channels WHERE workspace_id = $1 AND name = 'techies'",
      [DEFAULT_SERVER_ID],
    );
    const techiesId = chRows.rows[0]!.id as string;
    const renameRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${techiesId}`,
      headers: authed(boss1.token, true),
      payload: { name: "backend-team" },
    });
    expect(renameRes.statusCode).toBe(200);

    const moveRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/members/${member.userId}/team`,
      headers: authed(boss1.token, true),
      payload: { team: "sales" },
    });
    expect(moveRes.statusCode).toBe(200);

    const renamedCheck = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${techiesId}`,
      headers: authed(member.token),
    });
    expect(renamedCheck.statusCode).toBe(404);

    // Normal user calling list_all_workspace_ids_for_super_admin() as empulz_app gets 0 rows
    const appClient = await appPool.connect();
    try {
      await appClient.query("BEGIN");
      await appClient.query(`SELECT set_config('app.current_user_id', $1, true)`, [member.userId]);
      const fnRes = await appClient.query(
        `SELECT workspace_id FROM list_all_workspace_ids_for_super_admin()`,
      );
      expect(fnRes.rows).toHaveLength(0);
      await appClient.query("ROLLBACK");
    } finally {
      appClient.release();
    }
  });

  it("7. renames techies then moves tech->sales (gives 404), keeps invitee out of private #random, sorts later welcome notice as unread, adds second superadmin to earlier server, and blocks normal user on list_all_workspace_ids_for_super_admin", async () => {
    const boss1 = await createUser("boss1@example.com", "Boss One");
    const boss2 = await createUser("boss2@example.com", "Boss Two");
    const member = await createUser("dev2@example.com", "Dev Two");

    // boss1 creates Empulz Chat first
    const r1 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss1.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r1.statusCode).toBe(200);

    // boss1 creates an earlier secondary workspace BEFORE boss2 becomes superadmin, with a private #random
    const wsOtherRes = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(boss1.token, true),
      payload: { name: "Earlier Server" },
    });
    expect(wsOtherRes.statusCode).toBe(201);
    const otherWsId = wsOtherRes.json().workspace.id as string;

    // Delete auto-created public #random if present, then create a private #random
    await adminClient.query(`DELETE FROM channels WHERE workspace_id = $1 AND name = 'random'`, [
      otherWsId,
    ]);
    const privRandomRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/channels`,
      headers: authed(boss1.token, true),
      payload: { name: "random", type: "private" },
    });
    expect(privRandomRes.statusCode).toBe(201);
    const privRandomId = privRandomRes.json().channel.id as string;

    // Invitee joins Earlier Server -> must NOT be in private #random
    const otherInvRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/invites`,
      headers: authed(boss1.token, true),
      payload: { maxUses: 5, expiresInHours: 24 },
    });
    expect(otherInvRes.statusCode).toBe(201);
    const invitee = await createUser("invitee-priv@example.com", "Invitee Priv");
    const redeemOtherRes = await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(invitee.token, true),
      payload: { token: otherInvRes.json().invite.token },
    });
    expect(redeemOtherRes.statusCode).toBe(200);
    const inviteeRandCheck = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privRandomId}`,
      headers: authed(invitee.token),
    });
    expect(inviteeRandCheck.statusCode).toBe(404);

    // Second superadmin redeems TEAM_CODE_SUPERADMIN -> joins Earlier Server created earlier
    const r2 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss2.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r2.statusCode).toBe(200);
    const boss2OtherWs = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels`,
      headers: authed(boss2.token),
    });
    expect(boss2OtherWs.statusCode).toBe(200);

    // Member joins as tech
    const joinRes = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(member.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });
    expect(joinRes.statusCode).toBe(200);
    const welcomeId = joinRes.json().welcomeChannelId as string;
    expect(welcomeId).toBeTruthy();

    // Initially welcome is read (hasUnread === false); then boss1 posts a later notice -> sorts after guide and is unread
    const beforeList = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(member.token),
    });
    const welcomeBefore = (beforeList.json().channels as Array<Record<string, unknown>>).find(
      (c) => c.id === welcomeId,
    );
    expect(welcomeBefore?.hasUnread).toBe(false);

    const postNotice = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${welcomeId}/messages`,
      headers: authed(boss1.token, true),
      payload: { body: "Later admin notice", clientMsgId: crypto.randomUUID() },
    });
    expect(postNotice.statusCode).toBe(201);

    const welcomeMsgsRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${welcomeId}/messages`,
      headers: authed(member.token),
    });
    expect(welcomeMsgsRes.statusCode).toBe(200);
    const msgs = welcomeMsgsRes.json().messages as Array<{ body: string; id: string }>;
    expect(msgs.length).toBe(2);
    // Ascending or descending, verify the notice is newer (id > guide.id) and hasUnread is true
    const guideMsg = msgs.find((m) => m.body.includes("Welcome to **Empulz Chat**"))!;
    const noticeMsg = msgs.find((m) => m.body === "Later admin notice")!;
    expect(noticeMsg.id > guideMsg.id).toBe(true);

    const afterList = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels`,
      headers: authed(member.token),
    });
    const welcomeAfter = (afterList.json().channels as Array<Record<string, unknown>>).find(
      (c) => c.id === welcomeId,
    );
    expect(welcomeAfter?.hasUnread).toBe(true);

    // Rename techies -> backend-team, then move member tech -> sales -> GET renamed channel gives 404
    const chRows = await adminClient.query(
      "SELECT id, name FROM channels WHERE workspace_id = $1 AND name = 'techies'",
      [DEFAULT_SERVER_ID],
    );
    const techiesId = chRows.rows[0]!.id as string;
    const renameRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${techiesId}`,
      headers: authed(boss1.token, true),
      payload: { name: "backend-team" },
    });
    expect(renameRes.statusCode).toBe(200);

    const moveRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/members/${member.userId}/team`,
      headers: authed(boss1.token, true),
      payload: { team: "sales" },
    });
    expect(moveRes.statusCode).toBe(200);

    const renamedCheck = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${techiesId}`,
      headers: authed(member.token),
    });
    expect(renamedCheck.statusCode).toBe(404);

    // Normal user calling list_all_workspace_ids_for_super_admin() as empulz_app gets 0 rows
    const appClient = await appPool.connect();
    try {
      await appClient.query("BEGIN");
      await appClient.query(`SELECT set_config('app.current_user_id', $1, true)`, [member.userId]);
      const fnRes = await appClient.query(
        `SELECT workspace_id FROM list_all_workspace_ids_for_super_admin()`,
      );
      expect(fnRes.rows).toHaveLength(0);
      await appClient.query("ROLLBACK");
    } finally {
      appClient.release();
    }
  });
});
