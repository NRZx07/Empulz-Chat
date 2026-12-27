import crypto from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import pg from "pg";
import { Redis } from "ioredis";
import type { FastifyInstance } from "fastify";
import { DEFAULT_SERVER_ID, WS_PROTOCOL_VERSION } from "@empulz/shared";
import { buildApp } from "../app.js";
import { getConfig } from "../config.js";
import { signAccessToken } from "../auth/jwt.js";
import { WsRegistry, type RegisteredSocket } from "../realtime/ws-registry.js";
import {
  getTestMigrationUrl,
  getTestRuntimeUrl,
  getTestValkeyUrl,
  setupTestDatabase,
} from "../db/test-setup.js";

const adminUrl = getTestMigrationUrl();
const runtimeUrl = getTestRuntimeUrl();
const testValkeyUrl = getTestValkeyUrl();

describe("Part 3: Superadmin Private Channels, Read Receipts, Long File Names, Expired Status & WS Registry", () => {
  let adminClient: pg.Client;
  let appPool: pg.Pool;
  let valkey: Redis;
  let app: FastifyInstance;

  const baseConfig = getConfig();
  const config = {
    ...baseConfig,
    VALKEY_URL: testValkeyUrl,
    TEAM_CODE_TECH: "Tech-Code-2026",
    TEAM_CODE_SUPERADMIN: "Super-Secret-2026",
    SUPERADMIN_EMAILS: "boss1@example.com,boss2@example.com",
  };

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
      "TRUNCATE workspaces, users, workspace_members, audit_logs, sessions, workspace_invites, channels, channel_categories, channel_members, messages, message_reactions, attachments, polls, poll_options, poll_votes, roles, member_roles, role_requests, email_domain_rules, moderation_actions CASCADE",
    );
    const keys = await valkey.keys("rl:*");
    if (keys.length > 0) {
      await valkey.del(...keys);
    }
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

  it("1. auto-adds superadmins to new private channels and existing private channels in OTHER workspaces on promotion (never DMs or group DMs), and prevents removal/leaving", async () => {
    const boss1 = await createUser("boss1@example.com", "Boss One");
    const boss2 = await createUser("boss2@example.com", "Boss Two");
    const alice = await createUser("alice@example.com", "Alice");
    const bob = await createUser("bob@example.com", "Bob");
    const charlie = await createUser("charlie@example.com", "Charlie");

    // boss1 redeems superadmin code -> creates Empulz Chat
    const r1 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss1.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r1.statusCode).toBe(200);

    // boss1 creates ANOTHER workspace ("Secret Lab") with Alice and Bob as members
    const wsRes = await app.inject({
      method: "POST",
      url: "/api/v1/workspaces",
      headers: authed(boss1.token, true),
      payload: { name: "Secret Lab" },
    });
    expect(wsRes.statusCode).toBe(201);
    const otherWsId = wsRes.json().workspace.id as string;

    const invRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/invites`,
      headers: authed(boss1.token, true),
      payload: { maxUses: 5, expiresInHours: 24 },
    });
    const invToken = invRes.json().invite.token as string;
    await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(alice.token, true),
      payload: { token: invToken },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(bob.token, true),
      payload: { token: invToken },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/invites/redeem",
      headers: authed(charlie.token, true),
      payload: { token: invToken },
    });

    // Promote alice to admin in Secret Lab so she can create a private channel
    const roleRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${otherWsId}/members/${alice.userId}`,
      headers: authed(boss1.token, true),
      payload: { role: "admin" },
    });
    expect(roleRes.statusCode).toBe(200);

    // Alice creates a private channel in Secret Lab -> boss1 (superadmin) is auto-added
    const privRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/channels`,
      headers: authed(alice.token, true),
      payload: { name: "exec-private", type: "private" },
    });
    expect(privRes.statusCode).toBe(201);
    const privChannelId = privRes.json().channel.id as string;

    const boss1Priv = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privChannelId}`,
      headers: authed(boss1.token),
    });
    expect(boss1Priv.statusCode).toBe(200);

    // Alice creates a 1:1 DM with Bob and a Group DM with Bob in Secret Lab
    const dmRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/dms`,
      headers: authed(alice.token, true),
      payload: { userId: bob.userId },
    });
    expect(dmRes.statusCode).toBe(200);
    const dmId = dmRes.json().channel.id as string;

    const gdmRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/group-dms`,
      headers: authed(alice.token, true),
      payload: { memberIds: [bob.userId, charlie.userId], name: "AliceBobCharlie" },
    });
    expect(gdmRes.statusCode).toBe(201);
    const gdmId = gdmRes.json().channel.id as string;

    // Now boss2 promotes through the redeem API running as empulz_app
    const r2 = await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss2.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    expect(r2.statusCode).toBe(200);

    // boss2 can read exec-private in Secret Lab!
    const boss2Priv = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privChannelId}`,
      headers: authed(boss2.token),
    });
    expect(boss2Priv.statusCode).toBe(200);

    // boss2 is NOT in Alice<->Bob DM or Group DM
    const dmMembers = await adminClient.query(
      `SELECT user_id FROM channel_members WHERE channel_id = ANY($1::uuid[])`,
      [[dmId, gdmId]],
    );
    expect(dmMembers.rows.map((r) => r.user_id)).not.toContain(boss2.userId);

    // Nobody can remove boss1 or boss2 from exec-private, and they cannot leave
    const removeAttempt = await app.inject({
      method: "DELETE",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privChannelId}/members/${boss2.userId}`,
      headers: authed(alice.token),
    });
    expect(removeAttempt.statusCode).toBe(403);

    const leaveAttempt = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${otherWsId}/channels/${privChannelId}/leave`,
      headers: authed(boss2.token, true),
      payload: {},
    });
    expect(leaveAttempt.statusCode).toBe(403);
  });

  it("2. returns accurate read receipts for read, unread, late joiner, and DM, and 404 for non-member or superadmin on someone else's DM", async () => {
    const boss = await createUser("boss1@example.com", "Boss One");
    const reader = await createUser("reader@example.com", "Reader");
    const unreadUser = await createUser("unread@example.com", "Unread User");
    const lateJoiner = await createUser("late@example.com", "Late Joiner");

    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(reader.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(unreadUser.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });

    const genRes = await adminClient.query(
      `SELECT id FROM channels WHERE workspace_id = $1 AND name = 'general'`,
      [DEFAULT_SERVER_ID],
    );
    const generalId = genRes.rows[0]!.id as string;

    // Boss posts a top-level message in #general
    const msgRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/messages`,
      headers: authed(boss.token, true),
      payload: { body: "Receipt test message", clientMsgId: crypto.randomUUID() },
    });
    expect(msgRes.statusCode).toBe(201);
    const msgId = msgRes.json().message.id as string;

    // Reader marks it read
    await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/read`,
      headers: authed(reader.token, true),
      payload: { messageId: msgId },
    });

    // Late joiner joins AFTER the message was created (auto-sets last_read_message_id to latest)
    await new Promise((r) => setTimeout(r, 25));
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(lateJoiner.token, true),
      payload: { code: config.TEAM_CODE_TECH },
    });

    // Receipts: reader in readBy, unreadUser in notReadBy, boss (author) & lateJoiner excluded
    const receiptsRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/messages/${msgId}/receipts`,
      headers: authed(boss.token),
    });
    expect(receiptsRes.statusCode).toBe(200);
    const receipts = receiptsRes.json() as {
      readBy: Array<{ id: string }>;
      notReadBy: Array<{ id: string }>;
    };
    expect(receipts.readBy.map((u) => u.id)).toEqual([reader.userId]);
    expect(receipts.notReadBy.map((u) => u.id)).toEqual([unreadUser.userId]);

    // Who reacted: names for a channel member, 404 for a message in someone else's DM (below)
    const thumbsUp = encodeURIComponent("👍");
    await app.inject({
      method: "PUT",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/messages/${msgId}/reactions/${thumbsUp}`,
      headers: authed(reader.token),
    });
    const reactionsRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/messages/${msgId}/reactions`,
      headers: authed(boss.token),
    });
    expect(reactionsRes.statusCode).toBe(200);
    expect(reactionsRes.json().reactions).toMatchObject([{ emoji: "👍", userId: reader.userId }]);

    // DM receipts + superadmin 404 on someone else's DM (identical to missing message)
    const dmRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/dms`,
      headers: authed(reader.token, true),
      payload: { userId: unreadUser.userId },
    });
    const dmId = dmRes.json().channel.id as string;
    const dmMsgRes = await app.inject({
      method: "POST",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${dmId}/messages`,
      headers: authed(reader.token, true),
      payload: { body: "DM secret", clientMsgId: crypto.randomUUID() },
    });
    const dmMsgId = dmMsgRes.json().message.id as string;

    const dmRecUnread = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${dmId}/messages/${dmMsgId}/receipts`,
      headers: authed(reader.token),
    });
    expect(dmRecUnread.statusCode).toBe(200);
    expect(dmRecUnread.json().notReadBy.map((u: { id: string }) => u.id)).toEqual([
      unreadUser.userId,
    ]);

    const bossDmRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${dmId}/messages/${dmMsgId}/receipts`,
      headers: authed(boss.token),
    });
    const bossDmReactionsRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${dmId}/messages/${dmMsgId}/reactions`,
      headers: authed(boss.token),
    });
    expect(bossDmReactionsRes.statusCode).toBe(404);
    const missingRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/channels/${generalId}/messages/${crypto.randomUUID()}/receipts`,
      headers: authed(boss.token),
    });
    expect(bossDmRes.statusCode).toBe(404);
    expect(missingRes.statusCode).toBe(404);
    expect(bossDmRes.json().error.message).toBe(missingRes.json().error.message);
  });

  it("3. accepts long file names in route params without 414 and hides expired custom status", async () => {
    const boss = await createUser("boss1@example.com", "Boss One");
    await app.inject({
      method: "POST",
      url: "/api/v1/team-codes/redeem",
      headers: authed(boss.token, true),
      payload: { code: config.TEAM_CODE_SUPERADMIN },
    });

    // Long file name (>200 chars) in route param -> not 414
    const longFileName = `${"a".repeat(260)}.png`;
    const fileRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/files/${crypto.randomUUID()}/${longFileName}`,
      headers: authed(boss.token),
    });
    expect(fileRes.statusCode).not.toBe(414);

    // Expired custom status returns null from PATCH /status and GET /members
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const statusRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/members/me/status`,
      headers: authed(boss.token, true),
      payload: {
        customStatusText: "In a meeting",
        customStatusEmoji: "📅",
        customStatusExpiresAt: pastIso,
      },
    });
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().status.customStatusText).toBeNull();
    expect(statusRes.json().status.customStatusEmoji).toBeNull();
    expect(statusRes.json().status.customStatusExpiresAt).toBeNull();

    const membersRes = await app.inject({
      method: "GET",
      url: `/api/v1/workspaces/${DEFAULT_SERVER_ID}/members`,
      headers: authed(boss.token),
    });
    expect(membersRes.statusCode).toBe(200);
    const selfRow = (membersRes.json().members as Array<Record<string, unknown>>).find(
      (m) => m.id === boss.userId,
    );
    expect(selfRow?.customStatusText).toBeNull();
    expect(selfRow?.customStatusEmoji).toBeNull();
    expect(selfRow?.customStatusExpiresAt).toBeNull();
  });

  it("4. WsRegistry delivers to all valid members when many cached memberships expire and blocks a user revoked mid-check", async () => {
    let nowMs = 1_000_000;
    const registry = new WsRegistry(undefined, {
      now: () => nowMs,
      channelMembershipTtlMs: 1000,
    });

    const wsId = crypto.randomUUID();
    const chId = crypto.randomUUID();

    function makeMockSocket(userId: string) {
      const sent: string[] = [];
      const entry: RegisteredSocket = {
        id: crypto.randomUUID(),
        socket: {
          readyState: 1,
          bufferedAmount: 0,
          send: (data: string) => sent.push(data),
          close: () => {},
          ping: () => {},
          terminate: () => {},
        } as unknown as RegisteredSocket["socket"],
        userId,
        sessionId: crypto.randomUUID(),
        isAlive: true,
        channelsByWorkspace: new Map(),
      };
      registry.registerAuthenticated(entry);
      registry.subscribeWorkspace(entry, wsId, [chId]);
      return { entry, sent };
    }

    const u1 = makeMockSocket(crypto.randomUUID());
    const u2 = makeMockSocket(crypto.randomUUID());
    const uRevoked = makeMockSocket(crypto.randomUUID());

    // Advance clock past cache expiry
    nowMs += 2000;

    let releaseLookup!: () => void;
    const lookupGate = new Promise<void>((resolve) => {
      releaseLookup = resolve;
    });

    const dispatchPromise = registry.dispatchWorkspaceEvent(
      {
        v: WS_PROTOCOL_VERSION,
        type: "message.created",
        workspaceId: wsId,
        channelId: chId,
        ts: new Date(nowMs).toISOString(),
        data: { id: crypto.randomUUID(), body: "hello" },
      },
      async (_w, _u, _c) => {
        await lookupGate;
        return true;
      },
    );

    // Revoke uRevoked WHILE the parallel re-check is still waiting
    await new Promise((r) => setTimeout(r, 10));
    registry.handleControlMembership({
      type: "channel.member_removed",
      workspaceId: wsId,
      channelId: chId,
      userId: uRevoked.entry.userId,
    });

    releaseLookup();
    await dispatchPromise;

    expect(u1.sent).toHaveLength(1);
    expect(u2.sent).toHaveLength(1);
    expect(uRevoked.sent.some((s) => s.includes("message.created"))).toBe(false);
  });

  it("5. WsRegistry overlapping dispatch keeps valid fresh member, isolates lookup errors, and drops denied members", async () => {
    let nowMs = 1_000_000;
    const registry = new WsRegistry(
      { info: () => {}, warn: () => {}, error: () => {} },
      { now: () => nowMs, channelMembershipTtlMs: 1000 },
    );
    const wsId = crypto.randomUUID();
    const chId = crypto.randomUUID();

    function makeSocket(userId: string, initialChannels: string[]) {
      const sent: string[] = [];
      const entry: RegisteredSocket = {
        id: crypto.randomUUID(),
        socket: {
          readyState: 1,
          bufferedAmount: 0,
          send: (data: string) => sent.push(data),
          close: () => {},
          ping: () => {},
          terminate: () => {},
        } as unknown as RegisteredSocket["socket"],
        userId,
        sessionId: crypto.randomUUID(),
        isAlive: true,
        channelsByWorkspace: new Map(),
      };
      registry.registerAuthenticated(entry);
      registry.subscribeWorkspace(entry, wsId, initialChannels);
      return { entry, sent };
    }

    // (a) Event A waits on user X's lookup while user Y is fresh; Y's cache then expires and event B starts; Y receives both A and B.
    const userX = makeSocket(crypto.randomUUID(), []); // uncached -> forces lookup on A
    const userY = makeSocket(crypto.randomUUID(), [chId]); // fresh at t=1_000_000 (expires 1_001_000)

    let releaseX!: () => void;
    const xGate = new Promise<void>((resolve) => {
      releaseX = resolve;
    });

    const eventAPromise = registry.dispatchWorkspaceEvent(
      {
        v: WS_PROTOCOL_VERSION,
        type: "message.created",
        workspaceId: wsId,
        channelId: chId,
        ts: new Date(nowMs).toISOString(),
        data: { id: "evt-A" },
      },
      async (_w, uid) => {
        if (uid === userX.entry.userId) await xGate;
        return true;
      },
    );

    // Advance clock past Y's expiry and start Event B while Event A is still waiting on X
    nowMs += 2000;
    const eventBPromise = registry.dispatchWorkspaceEvent(
      {
        v: WS_PROTOCOL_VERSION,
        type: "message.created",
        workspaceId: wsId,
        channelId: chId,
        ts: new Date(nowMs).toISOString(),
        data: { id: "evt-B" },
      },
      async () => true,
    );

    await eventBPromise;
    releaseX();
    await eventAPromise;

    expect(userY.sent.some((s) => s.includes("evt-A"))).toBe(true);
    expect(userY.sent.some((s) => s.includes("evt-B"))).toBe(true);

    // (b) One user's lookup throws and others still get the message; (c) lookup returning false gets nothing
    const userErr = makeSocket(crypto.randomUUID(), []);
    const userDenied = makeSocket(crypto.randomUUID(), [chId]);
    const userOk = makeSocket(crypto.randomUUID(), [chId]);
    nowMs += 2000; // expire userDenied and userOk

    await registry.dispatchWorkspaceEvent(
      {
        v: WS_PROTOCOL_VERSION,
        type: "message.created",
        workspaceId: wsId,
        channelId: chId,
        ts: new Date(nowMs).toISOString(),
        data: { id: "evt-C" },
      },
      async (_w, uid) => {
        if (uid === userErr.entry.userId) throw new Error("DB error");
        if (uid === userDenied.entry.userId) return false;
        return true;
      },
    );

    expect(userOk.sent.some((s) => s.includes("evt-C"))).toBe(true);
    expect(userErr.sent.some((s) => s.includes("evt-C"))).toBe(false);
    expect(userDenied.sent.some((s) => s.includes("evt-C"))).toBe(false);
    expect(userDenied.entry.channelsByWorkspace.get(wsId)?.has(chId)).toBe(false);
  });
});
