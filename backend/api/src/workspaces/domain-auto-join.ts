import type { Redis } from "ioredis";
import type { Pool } from "pg";
import { withTenantContext } from "../security/rls-context.js";
import {
  CTRL_MEMBERSHIP_CHANNEL,
  publishControlEvent,
  publishWorkspaceEvent,
} from "../realtime/events.js";
import { recordTenantAuditLog } from "./audit.js";
import { joinDefaultServerChannelsInTx } from "./default-server.js";

export interface AutoJoinWorkspacesParams {
  pool: Pool;
  valkey?: Pick<Redis, "publish">;
  userId: string;
  email: string;
  isEmailVerified: boolean;
}

/**
 * Checks all workspaces for an enabled `email_domain_rules` match for a verified user's email
 * domain, auto-joining them into matching workspaces, default role, and default public channels.
 */
export async function autoJoinWorkspacesForEmail(
  params: AutoJoinWorkspacesParams,
): Promise<string[]> {
  if (!params.isEmailVerified) return [];
  const normalized = params.email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1 || atIndex === normalized.length - 1) return [];
  const domain = normalized.slice(atIndex + 1);

  const matchingRulesRes = await params.pool.query<{
    workspace_id: string;
    default_role_id: string | null;
  }>(`SELECT workspace_id, default_role_id FROM find_auto_join_workspaces_by_domain($1)`, [domain]);
  const joinedWorkspaceIds: string[] = [];

  for (const ws of matchingRulesRes.rows) {
    const txRes = await withTenantContext(
      params.pool,
      { workspaceId: ws.workspace_id, userId: params.userId },
      async (_tx, client) => {
        const ruleRes = await client.query<{
          id: string;
          default_role_id: string | null;
        }>(
          `SELECT id, default_role_id
           FROM email_domain_rules
           WHERE workspace_id = $1
             AND domain = $2
             AND auto_join_enabled = true
           LIMIT 1`,
          [ws.workspace_id, domain],
        );
        const rule = ruleRes.rows[0];
        if (!rule) return null;

        const existing = await client.query<{ user_id: string }>(
          `SELECT user_id FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
          [ws.workspace_id, params.userId],
        );
        if (existing.rows.length > 0) return null;

        await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
           VALUES ($1, $2, 'member', now())
           ON CONFLICT (workspace_id, user_id) DO NOTHING`,
          [ws.workspace_id, params.userId],
        );

        if (rule.default_role_id) {
          await client.query(
            `INSERT INTO member_roles (workspace_id, user_id, role_id)
             VALUES ($1, $2, $3)
             ON CONFLICT (workspace_id, user_id, role_id) DO NOTHING`,
            [ws.workspace_id, params.userId, rule.default_role_id],
          );
        }

        const joinedEvents = await joinDefaultServerChannelsInTx(client, {
          workspaceId: ws.workspace_id,
          userId: params.userId,
          team: null,
          isSuperAdmin: false,
        });

        await recordTenantAuditLog(client, {
          workspaceId: ws.workspace_id,
          actorId: params.userId,
          actorType: "user",
          action: "workspace.member_auto_joined",
          metadata: {
            domain,
            ruleId: rule.id,
            defaultRoleId: rule.default_role_id,
          },
        });

        return { workspaceId: ws.workspace_id, joinedEvents };
      },
    );

    if (txRes) {
      joinedWorkspaceIds.push(txRes.workspaceId);
      if (params.valkey) {
        for (const joined of txRes.joinedEvents) {
          await publishControlEvent(params.valkey as Redis, CTRL_MEMBERSHIP_CHANNEL, {
            type: "channel.member_added",
            workspaceId: txRes.workspaceId,
            channelId: joined.channelId,
            userId: params.userId,
          });
          await publishWorkspaceEvent(params.valkey as Redis, {
            type: "message.created",
            workspaceId: txRes.workspaceId,
            channelId: joined.channelId,
            data: { message: joined.message },
          });
        }
      }
    }
  }

  return joinedWorkspaceIds;
}
