import { fileURLToPath } from "node:url";
import pg from "pg";
import { promoteUserToSuperAdminInTx } from "../workspaces/default-server.js";
import { loadEnvIfPresent } from "./seed.js";

export const MAX_SUPER_ADMINS = 4;

export interface GrantSuperAdminResult {
  userId: string;
  email: string;
  alreadySuperAdmin: boolean;
  workspacesUpdated: number;
}

export function assertGrantRemoteAllowed(urlStr: string): void {
  if (process.env.ALLOW_REMOTE_GRANT_SUPERADMIN === "1") return;
  const parsed = new URL(urlStr);
  const host = parsed.hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(
      `Remote guard refusal: grant-superadmin refuses non-localhost database host (${host}) unless ALLOW_REMOTE_GRANT_SUPERADMIN=1.`,
    );
  }
}

/**
 * Grants global super admin (`users.is_super_admin = true`) to an existing
 * non-deleted account by email, enforces the maximum of 4 super admins,
 * ensures 'superadmin' membership in all existing workspaces (and all default
 * server channels if present), and records an audit log — all in one transaction.
 */
export async function grantSuperAdminByEmail(
  rawEmail: string,
  targetUrl?: string,
): Promise<GrantSuperAdminResult> {
  loadEnvIfPresent();
  const connectionString = targetUrl ?? process.env.DATABASE_MIGRATION_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_MIGRATION_URL environment variable is required to grant super admin.",
    );
  }

  assertGrantRemoteAllowed(connectionString);

  const normalizedEmail = rawEmail.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    throw new Error("A valid email address is required.");
  }

  const pool = new pg.Pool({ connectionString, max: 1 });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock existing super admins to prevent concurrent grants from exceeding MAX_SUPER_ADMINS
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
       WHERE LOWER(email) = $1 AND deleted_at IS NULL
       FOR UPDATE`,
      [normalizedEmail],
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new Error(`Account not found for email: ${normalizedEmail}`);
    }

    const alreadySuperAdmin = Boolean(user.is_super_admin);
    if (!alreadySuperAdmin && existingSupersRes.rows.length >= MAX_SUPER_ADMINS) {
      throw new Error(
        `Cannot grant super admin: maximum of ${MAX_SUPER_ADMINS} super admins already reached.`,
      );
    }

    const wsRes = await client.query<{ id: string }>(`SELECT id FROM workspaces`);
    const workspaceIds = wsRes.rows.map((r) => r.id);

    await promoteUserToSuperAdminInTx(client, {
      userId: user.id,
      workspaceIds,
    });

    // Account-level audit log (workspace_id IS NULL)
    await client.query(
      `INSERT INTO audit_logs (workspace_id, actor_id, actor_type, action, target_type, target_id, metadata)
       VALUES (NULL, $1, 'system', 'user.superadmin_granted', 'user', $2, $3::jsonb)`,
      [
        user.id,
        user.id,
        JSON.stringify({
          email: user.email,
          alreadySuperAdmin,
          workspacesUpdated: workspaceIds.length,
        }),
      ],
    );

    await client.query("COMMIT");

    return {
      userId: user.id,
      email: user.email,
      alreadySuperAdmin,
      workspacesUpdated: workspaceIds.length,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const emailArg = process.argv[2];
  if (!emailArg) {
    // eslint-disable-next-line no-console
    console.error("Usage: pnpm db:grant-superadmin <email>");
    process.exit(1);
  }

  grantSuperAdminByEmail(emailArg)
    .then((result) => {
      // eslint-disable-next-line no-console
      console.log(
        `Granted super admin to ${result.email} (${result.userId}); updated ${result.workspacesUpdated} workspace(s).`,
      );
      process.exit(0);
    })
    .catch((err: unknown) => {
      // eslint-disable-next-line no-console
      console.error("Failed to grant super admin:", err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
