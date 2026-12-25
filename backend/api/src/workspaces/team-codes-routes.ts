import crypto from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import type { Pool } from "pg";
import {
  DEFAULT_SERVER_ID,
  redeemTeamCodeSchema,
  z,
  type WorkspaceRole,
  type WorkspaceTeam,
} from "@empulz/shared";
import type { AppDependencies } from "../app.js";
import { createRequireAuth } from "../auth/middleware.js";
import { extractClientIp } from "../auth/rate-limiter.js";
import { openApiDoc } from "../openapi.js";
import {
  CTRL_MEMBERSHIP_CHANNEL,
  publishControlEvent,
  publishWorkspaceEvent,
} from "../realtime/events.js";
import { withTenantContext } from "../security/rls-context.js";
import { recordTenantAuditLog } from "./audit.js";
import {
  ensureDefaultServerInTx,
  joinDefaultServerChannelsInTx,
  promoteUserToSuperAdminInTx,
  type JoinedChannelEvent,
} from "./default-server.js";

const WRONG_ATTEMPT_WINDOW_SEC = 15 * 60;
const MAX_WRONG_PER_USER = 5;
const MAX_WRONG_PER_IP = 25;
const MAX_SUPER_ADMINS = 4;

type MatchedCodeKind = "tech" | "sales" | "general" | "superadmin";

function normalizeCode(raw: string): string {
  return raw.replace(/\s+/g, "").toLowerCase();
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

function matchTeamCode(
  inputRaw: string,
  configuredCodes: Array<{ kind: MatchedCodeKind; value: string | undefined }>,
): MatchedCodeKind | null {
  const inputNormalized = normalizeCode(inputRaw);
  const inputDigest = sha256Digest(inputNormalized);
  let matched: MatchedCodeKind | null = null;

  for (const entry of configuredCodes) {
    const candidateNormalized = entry.value ? normalizeCode(entry.value) : "";
    const candidateDigest = sha256Digest(candidateNormalized);
    const isEqual = crypto.timingSafeEqual(inputDigest, candidateDigest);
    if (isEqual && candidateNormalized.length >= 7) {
      matched = entry.kind;
    }
  }

  return matched;
}

const redeemResponseSchema = z.object({
  status: z.literal("ok"),
  workspaceId: z.string().uuid(),
  welcomeChannelId: z.string().uuid().nullable(),
  role: z.enum(["superadmin", "admin", "member"]),
  team: z.enum(["tech", "sales", "general", "design"]).nullable(),
});

export const teamCodeRoutes: FastifyPluginAsync<{ deps: AppDependencies }> = async (
  fastify,
  opts,
) => {
  const { deps } = opts;
  const { db, valkey, config } = deps;
  const pool = db as unknown as Pool;
  const rateClient = valkey as unknown as {
    get(key: string): Promise<string | null>;
    ttl(key: string): Promise<number>;
    incr(key: string): Promise<number>;
    expire(key: string, seconds: number): Promise<number>;
  };

  const requireAuth = createRequireAuth(db, config.JWT_ACCESS_SECRET);

  const trustProxy = config.TRUST_PROXY ?? false;
  const originSecret = config.ORIGIN_SECRET;

  async function isRateLimited(
    userId: string,
    ip: string,
  ): Promise<{ limited: boolean; retryAfter: number }> {
    const userKey = `rl:team_code_wrong_user:${userId}`;
    const ipKey = `rl:team_code_wrong_ip:${ip}`;
    const [userRaw, ipRaw] = await Promise.all([rateClient.get(userKey), rateClient.get(ipKey)]);
    const userCount = Number(userRaw ?? "0");
    const ipCount = Number(ipRaw ?? "0");

    if (userCount >= MAX_WRONG_PER_USER || ipCount >= MAX_WRONG_PER_IP) {
      const [userTtl, ipTtl] = await Promise.all([rateClient.ttl(userKey), rateClient.ttl(ipKey)]);
      const retryAfter = Math.max(
        1,
        userCount >= MAX_WRONG_PER_USER ? userTtl : 0,
        ipCount >= MAX_WRONG_PER_IP ? ipTtl : 0,
      );
      return { limited: true, retryAfter };
    }
    return { limited: false, retryAfter: 0 };
  }

  async function recordWrongAttempt(userId: string, ip: string): Promise<void> {
    const userKey = `rl:team_code_wrong_user:${userId}`;
    const ipKey = `rl:team_code_wrong_ip:${ip}`;
    const [uCount, iCount] = await Promise.all([rateClient.incr(userKey), rateClient.incr(ipKey)]);
    await Promise.all([
      uCount === 1 ? rateClient.expire(userKey, WRONG_ATTEMPT_WINDOW_SEC) : Promise.resolve(0),
      iCount === 1 ? rateClient.expire(ipKey, WRONG_ATTEMPT_WINDOW_SEC) : Promise.resolve(0),
    ]);
  }

  // POST /api/v1/team-codes/redeem
  fastify.post(
    "/team-codes/redeem",
    {
      ...openApiDoc({
        tags: ["Workspaces"],
        summary: "Redeem a team code to join the default server",
        bearerAuth: true,
        body: redeemTeamCodeSchema,
        response: { 200: redeemResponseSchema },
      }),
      preHandler: [requireAuth],
    },
    async (request, reply) => {
      const principal = request.principal!;
      const clientIp = extractClientIp(request, trustProxy, originSecret);

      const rl = await isRateLimited(principal.userId, clientIp);
      if (rl.limited) {
        reply.header("Retry-After", String(rl.retryAfter));
        return reply.status(429).send({
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "Too many invalid attempts. Please try again later.",
            retryAfter: rl.retryAfter,
            requestId: request.id,
          },
        });
      }

      const body = redeemTeamCodeSchema.parse(request.body);

      const matchedKind = matchTeamCode(body.code, [
        { kind: "tech", value: config.TEAM_CODE_TECH },
        { kind: "sales", value: config.TEAM_CODE_SALES },
        { kind: "general", value: config.TEAM_CODE_GENERAL },
        { kind: "superadmin", value: config.TEAM_CODE_SUPERADMIN },
      ]);

      if (!matchedKind) {
        await recordWrongAttempt(principal.userId, clientIp);
        return reply.status(400).send({
          error: {
            code: "INVALID_CODE",
            message: "Invalid code",
            requestId: request.id,
          },
        });
      }

      if (matchedKind === "superadmin") {
        const allowedEmails = (config.SUPERADMIN_EMAILS ?? "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);

        const txResult = await withTenantContext(
          pool,
          { workspaceId: DEFAULT_SERVER_ID, userId: principal.userId },
          async (_tx, client) => {
            const existingSupersRes = await client.query<{ id: string }>(
              `SELECT id FROM users WHERE is_super_admin = true AND deleted_at IS NULL FOR UPDATE`,
            );
            const userRes = await client.query<{
              id: string;
              email: string;
              is_super_admin: boolean;
            }>(
              `SELECT id, email, is_super_admin
               FROM users
               WHERE id = $1 AND deleted_at IS NULL
               FOR UPDATE`,
              [principal.userId],
            );
            const user = userRes.rows[0];
            if (!user) {
              return { error: "INVALID_CODE" as const };
            }

            if (!allowedEmails.includes(user.email.trim().toLowerCase())) {
              return { error: "INVALID_CODE" as const };
            }

            if (!user.is_super_admin && existingSupersRes.rows.length >= MAX_SUPER_ADMINS) {
              return { error: "INVALID_CODE" as const };
            }

            await client.query(`UPDATE users SET is_super_admin = true WHERE id = $1`, [
              principal.userId,
            ]);

            const { created, superAdminJoinedEvents } = await ensureDefaultServerInTx(
              client,
              principal.userId,
            );

            const allWsRes = await client.query<{ workspace_id: string }>(
              `SELECT workspace_id FROM list_all_workspace_ids_for_super_admin()`,
            );

            const workspaceIds = Array.from(
              new Set([DEFAULT_SERVER_ID, ...allWsRes.rows.map((r) => r.workspace_id)]),
            );

            const { joinedDefaultServerEvents, promotedPrivateChannelEvents } =
              await promoteUserToSuperAdminInTx(client, {
                userId: principal.userId,
                workspaceIds,
              });

            await client.query(`SELECT set_config('app.current_workspace_id', $1, true)`, [
              DEFAULT_SERVER_ID,
            ]);
            const welcomeRes = await client.query<{ id: string }>(
              `SELECT id FROM channels
               WHERE workspace_id = $1 AND type = 'public' AND name = 'welcome' AND archived_at IS NULL
               LIMIT 1`,
              [DEFAULT_SERVER_ID],
            );
            const welcomeChannelId = welcomeRes.rows[0]?.id ?? null;

            // Account-level audit log for superadmin grant
            await client.query(
              `INSERT INTO audit_logs (workspace_id, actor_id, actor_type, action, target_type, target_id, metadata)
               VALUES (NULL, $1, 'user', 'user.superadmin_granted', 'user', $2, $3::jsonb)`,
              [
                principal.userId,
                principal.userId,
                JSON.stringify({
                  source: "team_code",
                  email: user.email,
                  defaultServerCreated: created,
                }),
              ],
            );

            await client.query(`SELECT set_config('app.current_workspace_id', $1, true)`, [
              DEFAULT_SERVER_ID,
            ]);
            await recordTenantAuditLog(client, {
              workspaceId: DEFAULT_SERVER_ID,
              actorId: principal.userId,
              actorType: "user",
              action: "team_code.redeemed",
              metadata: { team: "superadmin", defaultServerCreated: created },
              ipAddress: request.ip,
              userAgent: request.headers["user-agent"],
            });

            return {
              ok: true as const,
              welcomeChannelId,
              role: "superadmin" as WorkspaceRole,
              team: null as WorkspaceTeam | null,
              superAdminJoinedEvents,
              joinedDefaultServerEvents,
              promotedPrivateChannelEvents,
            };
          },
        );

        if ("error" in txResult) {
          await recordWrongAttempt(principal.userId, clientIp);
          return reply.status(400).send({
            error: {
              code: "INVALID_CODE",
              message: "Invalid code",
              requestId: request.id,
            },
          });
        }

        const publishEventsForUser = async (userId: string, events: JoinedChannelEvent[]) => {
          for (const ev of events) {
            await publishControlEvent(
              valkey,
              CTRL_MEMBERSHIP_CHANNEL,
              {
                type: "channel.member_added",
                workspaceId: DEFAULT_SERVER_ID,
                channelId: ev.channelId,
                userId,
              },
              request.log,
            );
            if (ev.message) {
              await publishWorkspaceEvent(
                valkey,
                {
                  type: "message.created",
                  workspaceId: DEFAULT_SERVER_ID,
                  channelId: ev.channelId,
                  data: ev.message,
                },
                request.log,
              );
            }
          }
        };

        for (const item of txResult.superAdminJoinedEvents) {
          await publishEventsForUser(item.userId, item.events);
        }
        await publishEventsForUser(principal.userId, txResult.joinedDefaultServerEvents);
        for (const ev of txResult.promotedPrivateChannelEvents) {
          await publishControlEvent(
            valkey,
            CTRL_MEMBERSHIP_CHANNEL,
            {
              type: "channel.member_added",
              workspaceId: ev.workspaceId,
              channelId: ev.channelId,
              userId: principal.userId,
            },
            request.log,
          );
        }

        return reply.status(200).send({
          status: "ok",
          workspaceId: DEFAULT_SERVER_ID,
          welcomeChannelId: txResult.welcomeChannelId,
          role: txResult.role,
          team: txResult.team,
        });
      }

      // Member team codes: tech | sales | general
      const team: WorkspaceTeam = matchedKind;
      const txResult = await withTenantContext(
        pool,
        { workspaceId: DEFAULT_SERVER_ID, userId: principal.userId },
        async (_tx, client) => {
          const wsRes = await client.query<{ id: string }>(
            `SELECT id FROM workspaces WHERE id = $1`,
            [DEFAULT_SERVER_ID],
          );
          if (wsRes.rows.length === 0) {
            return { error: "SERVER_NOT_READY" as const };
          }

          const existingMem = await client.query<{ role: WorkspaceRole }>(
            `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
            [DEFAULT_SERVER_ID, principal.userId],
          );
          if (existingMem.rows.length > 0) {
            return { error: "INVALID_CODE" as const };
          }

          await client.query(
            `INSERT INTO workspace_members (workspace_id, user_id, role, team, joined_at)
             VALUES ($1, $2, 'member', $3, now())`,
            [DEFAULT_SERVER_ID, principal.userId, team],
          );

          const joinedEvents = await joinDefaultServerChannelsInTx(client, {
            workspaceId: DEFAULT_SERVER_ID,
            userId: principal.userId,
            team,
            isSuperAdmin: false,
          });

          const welcomeRes = await client.query<{ id: string }>(
            `SELECT id FROM channels
             WHERE workspace_id = $1 AND type = 'public' AND name = 'welcome' AND archived_at IS NULL
             LIMIT 1`,
            [DEFAULT_SERVER_ID],
          );
          const welcomeChannelId = welcomeRes.rows[0]?.id ?? null;

          await recordTenantAuditLog(client, {
            workspaceId: DEFAULT_SERVER_ID,
            actorId: principal.userId,
            actorType: "user",
            action: "team_code.redeemed",
            metadata: { team },
            ipAddress: request.ip,
            userAgent: request.headers["user-agent"],
          });

          return {
            ok: true as const,
            welcomeChannelId,
            role: "member" as WorkspaceRole,
            team,
            joinedEvents,
          };
        },
      );

      if ("error" in txResult) {
        if (txResult.error === "SERVER_NOT_READY") {
          return reply.status(409).send({
            error: {
              code: "SERVER_NOT_READY",
              message: "The server is not ready yet",
              requestId: request.id,
            },
          });
        }
        await recordWrongAttempt(principal.userId, clientIp);
        return reply.status(400).send({
          error: {
            code: "INVALID_CODE",
            message: "Invalid code",
            requestId: request.id,
          },
        });
      }

      for (const ev of txResult.joinedEvents) {
        await publishControlEvent(
          valkey,
          CTRL_MEMBERSHIP_CHANNEL,
          {
            type: "channel.member_added",
            workspaceId: DEFAULT_SERVER_ID,
            channelId: ev.channelId,
            userId: principal.userId,
          },
          request.log,
        );
        if (ev.message) {
          await publishWorkspaceEvent(
            valkey,
            {
              type: "message.created",
              workspaceId: DEFAULT_SERVER_ID,
              channelId: ev.channelId,
              data: ev.message,
            },
            request.log,
          );
        }
      }

      return reply.status(200).send({
        status: "ok",
        workspaceId: DEFAULT_SERVER_ID,
        welcomeChannelId: txResult.welcomeChannelId,
        role: txResult.role,
        team: txResult.team,
      });
    },
  );
};
