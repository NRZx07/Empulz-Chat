import crypto from "node:crypto";
import type { PoolClient } from "pg";
import {
  DEFAULT_SERVER_ID,
  DEFAULT_SERVER_NAME,
  DEFAULT_SERVER_SLUG,
  type WorkspaceTeam,
} from "@empulz/shared";
import { channelEvents } from "../realtime/channel-events.js";
import { recordTenantAuditLog } from "./audit.js";

export const TEAM_LOCKED_CHANNELS: Record<Exclude<WorkspaceTeam, "general">, readonly string[]> = {
  tech: ["techies", "bugs-and-fixes"],
  sales: ["sales-team", "leads-and-clients"],
  design: ["design-studio"],
};

export const ALL_TEAM_LOCKED_CHANNEL_NAMES = [
  ...TEAM_LOCKED_CHANNELS.tech,
  ...TEAM_LOCKED_CHANNELS.sales,
  ...TEAM_LOCKED_CHANNELS.design,
] as const;

const WELCOME_GUIDE_BODY = `Welcome to **Empulz Chat**! Here is a quick guide to get started:

• **Channels**: Browse public channels on the left. Locked channels (with a lock icon) are team-specific — ask an admin if you need access.
• **Sending & Threads**: Pick any channel to send messages, or reply in a **thread** to keep conversations organized.
• **Mentions**: Type \`@name\` to notify a teammate.
• **Files**: Drag and drop or click the attach button to share files and images.
• **Search**: Press **Cmd/Ctrl + K** to jump to channels, or use Search with filters like \`in:#general\` and \`from:@name\`.
• **Status**: Click your avatar in the bottom-left rail to set your availability status.`;

interface CategorySpec {
  name: string;
  position: number;
  channels: Array<{
    name: string;
    type: "public" | "private";
    isAnnouncement?: boolean;
    isDefault?: boolean;
    isListed?: boolean;
    team?: Exclude<WorkspaceTeam, "general">;
  }>;
}

const DEFAULT_SERVER_CATEGORIES: readonly CategorySpec[] = [
  {
    name: "Start here",
    position: 0,
    channels: [
      { name: "welcome", type: "public", isAnnouncement: true, isDefault: true },
      { name: "announcements", type: "public", isAnnouncement: true, isDefault: true },
    ],
  },
  {
    name: "Everyone",
    position: 1,
    channels: [
      { name: "general", type: "public", isDefault: true },
      { name: "daily-updates", type: "public", isDefault: true },
      { name: "wins", type: "public", isDefault: true },
      { name: "help-desk", type: "public", isDefault: true },
      { name: "chai-break", type: "public", isDefault: true },
    ],
  },
  {
    name: "Tech",
    position: 2,
    channels: [
      { name: "techies", type: "private", isListed: true, team: "tech" },
      { name: "bugs-and-fixes", type: "private", isListed: true, team: "tech" },
    ],
  },
  {
    name: "Sales",
    position: 3,
    channels: [
      { name: "sales-team", type: "private", isListed: true, team: "sales" },
      { name: "leads-and-clients", type: "private", isListed: true, team: "sales" },
    ],
  },
  {
    name: "Design",
    position: 4,
    channels: [{ name: "design-studio", type: "private", isListed: true, team: "design" }],
  },
];

export interface JoinedChannelEvent {
  channelId: string;
  message: unknown;
}

/**
 * Ensures the default server ("Empulz Chat") exists inside the caller's transaction.
 * Uses an advisory lock + fixed primary key so parallel first-redeem requests create it once.
 * Also adds every existing global super admin (`is_super_admin = true`) as 'superadmin' and
 * joins them to all default channels.
 */
export async function ensureDefaultServerInTx(
  client: PoolClient,
  creatorUserId: string,
): Promise<{
  created: boolean;
  superAdminJoinedEvents: Array<{ userId: string; events: JoinedChannelEvent[] }>;
}> {
  await client.query(`SELECT set_config('app.current_workspace_id', $1, true)`, [
    DEFAULT_SERVER_ID,
  ]);
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('empulz-default-server'))`);

  const existing = await client.query<{ id: string }>(`SELECT id FROM workspaces WHERE id = $1`, [
    DEFAULT_SERVER_ID,
  ]);
  if (existing.rows.length > 0) {
    return { created: false, superAdminJoinedEvents: [] };
  }

  await client.query(
    `INSERT INTO workspaces (id, slug, name, created_at)
     VALUES ($1, $2, $3, now())`,
    [DEFAULT_SERVER_ID, DEFAULT_SERVER_SLUG, DEFAULT_SERVER_NAME],
  );

  let welcomeChannelId: string | null = null;
  let chPos = 0;

  for (const cat of DEFAULT_SERVER_CATEGORIES) {
    const catRes = await client.query<{ id: string }>(
      `INSERT INTO channel_categories (workspace_id, name, position)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [DEFAULT_SERVER_ID, cat.name, cat.position],
    );
    const categoryId = catRes.rows[0]!.id;

    for (const ch of cat.channels) {
      const chRes = await client.query<{ id: string }>(
        `INSERT INTO channels (
           id, workspace_id, category_id, type, name, is_announcement, is_default, is_listed, team, position, created_by
         ) VALUES (uuidv7(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          DEFAULT_SERVER_ID,
          categoryId,
          ch.type,
          ch.name,
          ch.isAnnouncement ?? false,
          ch.isDefault ?? false,
          ch.isListed ?? false,
          ch.team ?? null,
          chPos++,
          creatorUserId,
        ],
      );
      if (ch.name === "welcome") {
        welcomeChannelId = chRes.rows[0]!.id;
      }
    }
  }

  if (welcomeChannelId) {
    const clientMsgId = crypto.randomUUID();
    const msgRes = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO messages (workspace_id, channel_id, seq, author_id, client_msg_id, kind, body)
       VALUES ($1, $2, 1, $3, $4, 'user', $5)
       RETURNING id, created_at`,
      [DEFAULT_SERVER_ID, welcomeChannelId, creatorUserId, clientMsgId, WELCOME_GUIDE_BODY],
    );
    const msg = msgRes.rows[0]!;
    await client.query(
      `UPDATE channels
       SET last_seq = 1, last_message_id = $2, last_message_at = $3
       WHERE id = $1`,
      [welcomeChannelId, msg.id, msg.created_at],
    );
  }

  await recordTenantAuditLog(client, {
    workspaceId: DEFAULT_SERVER_ID,
    actorId: creatorUserId,
    actorType: "user",
    action: "workspace.created",
    metadata: { name: DEFAULT_SERVER_NAME, slug: DEFAULT_SERVER_SLUG, isDefaultServer: true },
  });

  // Add every existing super admin (is_super_admin = true) to the newly created default server
  const supersRes = await client.query<{ id: string }>(
    `SELECT id FROM users WHERE is_super_admin = true AND deleted_at IS NULL`,
  );
  const superAdminIds = new Set(supersRes.rows.map((r) => r.id));
  superAdminIds.add(creatorUserId);

  const superAdminJoinedEvents: Array<{ userId: string; events: JoinedChannelEvent[] }> = [];
  for (const saId of superAdminIds) {
    await client.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
       VALUES ($1, $2, 'superadmin', now())
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'superadmin'`,
      [DEFAULT_SERVER_ID, saId],
    );
    const events = await joinDefaultServerChannelsInTx(client, {
      workspaceId: DEFAULT_SERVER_ID,
      userId: saId,
      team: null,
      isSuperAdmin: true,
    });
    superAdminJoinedEvents.push({ userId: saId, events });
  }

  return { created: true, superAdminJoinedEvents };
}

/**
 * Shared channel auto-join function used by team codes, invite redemption, and domain auto-join.
 * - For the default server ("Empulz Chat"): joins Start here + Everyone + the user's team channels
 *   (or all default server channels if `isSuperAdmin` is true).
 * - For any other workspace: keeps the standard behavior (`general`, `random`).
 */
export async function joinDefaultServerChannelsInTx(
  client: PoolClient,
  params: {
    workspaceId: string;
    userId: string;
    team?: WorkspaceTeam | null;
    isSuperAdmin?: boolean;
  },
): Promise<JoinedChannelEvent[]> {
  const { workspaceId, userId, team = null, isSuperAdmin = false } = params;

  let channelsRes: { rows: Array<{ id: string; name: string | null }> };
  if (workspaceId === DEFAULT_SERVER_ID) {
    if (isSuperAdmin) {
      channelsRes = await client.query<{ id: string; name: string | null }>(
        `SELECT id, name
         FROM channels
         WHERE workspace_id = $1
           AND archived_at IS NULL
           AND ((type = 'public' AND is_default = true) OR team IS NOT NULL)`,
        [workspaceId],
      );
    } else if (team && team !== "general") {
      channelsRes = await client.query<{ id: string; name: string | null }>(
        `SELECT id, name
         FROM channels
         WHERE workspace_id = $1
           AND archived_at IS NULL
           AND ((type = 'public' AND is_default = true) OR team = $2)`,
        [workspaceId, team],
      );
    } else {
      channelsRes = await client.query<{ id: string; name: string | null }>(
        `SELECT id, name
         FROM channels
         WHERE workspace_id = $1
           AND archived_at IS NULL
           AND type = 'public'
           AND is_default = true`,
        [workspaceId],
      );
    }
  } else {
    channelsRes = await client.query<{ id: string; name: string | null }>(
      `SELECT id, name
       FROM channels
       WHERE workspace_id = $1
         AND type = 'public'
         AND archived_at IS NULL
         AND name = ANY($2::text[])`,
      [workspaceId, ["general", "random"]],
    );
  }

  const joinedEvents: JoinedChannelEvent[] = [];
  for (const ch of channelsRes.rows) {
    const memInsert = await client.query(
      `INSERT INTO channel_members (channel_id, workspace_id, user_id, last_read_message_id)
       SELECT c.id, $2, $3, c.last_message_id
       FROM channels c
       WHERE c.id = $1
       ON CONFLICT (channel_id, user_id) DO NOTHING
       RETURNING user_id`,
      [ch.id, workspaceId, userId],
    );
    if (memInsert.rows.length > 0) {
      const shouldPostJoinNotice = workspaceId !== DEFAULT_SERVER_ID || ch.name === "general";
      const msg = shouldPostJoinNotice
        ? await channelEvents.onMemberJoined(client, {
            workspaceId,
            channelId: ch.id,
            userId,
          })
        : null;
      joinedEvents.push({ channelId: ch.id, message: msg });
      await recordTenantAuditLog(client, {
        workspaceId,
        actorId: userId,
        actorType: "user",
        action: "channel.joined",
        metadata: { channelId: ch.id },
      });
    }
  }

  return joinedEvents;
}

export async function addSuperAdminsToPrivateChannelInTx(
  client: PoolClient,
  params: {
    workspaceId: string;
    channelId: string;
  },
): Promise<string[]> {
  const { workspaceId, channelId } = params;
  const res = await client.query<{ user_id: string }>(
    `INSERT INTO channel_members (channel_id, workspace_id, user_id)
     SELECT $1, $2, wm.user_id
     FROM workspace_members wm
     WHERE wm.workspace_id = $2
       AND wm.role = 'superadmin'
     ON CONFLICT (channel_id, user_id) DO NOTHING
     RETURNING user_id`,
    [channelId, workspaceId],
  );
  return res.rows.map((r) => r.user_id);
}

/**
 * Shared super admin promotion helper used by both `grant-superadmin.ts` and
 * `POST /team-codes/redeem` (superadmin code).
 */
export async function promoteUserToSuperAdminInTx(
  client: PoolClient,
  params: {
    userId: string;
    workspaceIds: string[];
  },
): Promise<{
  joinedDefaultServerEvents: JoinedChannelEvent[];
  promotedPrivateChannelEvents: Array<{ workspaceId: string; channelId: string }>;
}> {
  const { userId, workspaceIds } = params;
  await client.query(`UPDATE users SET is_super_admin = true WHERE id = $1`, [userId]);

  let joinedDefaultServerEvents: JoinedChannelEvent[] = [];
  const promotedPrivateChannelEvents: Array<{ workspaceId: string; channelId: string }> = [];

  for (const wsId of workspaceIds) {
    await client.query(`SELECT set_config('app.current_workspace_id', $1, true)`, [wsId]);
    await client.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
       VALUES ($1, $2, 'superadmin', now())
       ON CONFLICT (workspace_id, user_id)
       DO UPDATE SET role = 'superadmin'`,
      [wsId, userId],
    );
    if (wsId === DEFAULT_SERVER_ID) {
      joinedDefaultServerEvents = await joinDefaultServerChannelsInTx(client, {
        workspaceId: wsId,
        userId,
        team: null,
        isSuperAdmin: true,
      });
    }
    // Add to all existing private channels in this workspace (never type 'dm')
    const privRes = await client.query<{ channel_id: string }>(
      `INSERT INTO channel_members (channel_id, workspace_id, user_id)
       SELECT c.id, $1, $2
       FROM channels c
       WHERE c.workspace_id = $1
         AND c.type = 'private'
       ON CONFLICT (channel_id, user_id) DO NOTHING
       RETURNING channel_id`,
      [wsId, userId],
    );
    for (const row of privRes.rows) {
      promotedPrivateChannelEvents.push({ workspaceId: wsId, channelId: row.channel_id });
    }
  }

  return { joinedDefaultServerEvents, promotedPrivateChannelEvents };
}
