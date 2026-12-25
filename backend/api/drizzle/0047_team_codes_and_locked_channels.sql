-- Migration 0047: locked (listed private) channels, channels.team, workspace_members.team,
-- and superadmin workspace listing helper.

ALTER TABLE channels
  ADD COLUMN IF NOT EXISTS is_listed boolean NOT NULL DEFAULT false;

ALTER TABLE channels
  ADD COLUMN IF NOT EXISTS team text;

ALTER TABLE channels
  DROP CONSTRAINT IF EXISTS channels_team_check;

ALTER TABLE channels
  ADD CONSTRAINT channels_team_check
  CHECK (team IS NULL OR team IN ('tech', 'sales', 'design'));

ALTER TABLE workspace_members
  ADD COLUMN IF NOT EXISTS team text;

ALTER TABLE workspace_members
  DROP CONSTRAINT IF EXISTS workspace_members_team_check;

ALTER TABLE workspace_members
  ADD CONSTRAINT workspace_members_team_check
  CHECK (team IS NULL OR team IN ('tech', 'sales', 'general', 'design'));

CREATE OR REPLACE FUNCTION list_all_workspace_ids_for_super_admin()
RETURNS TABLE(workspace_id uuid)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id
  FROM workspaces w
  WHERE EXISTS (
    SELECT 1
    FROM users u
    WHERE u.id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
      AND u.is_super_admin = true
      AND u.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION list_all_workspace_ids_for_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION list_all_workspace_ids_for_super_admin() TO empulz_app;
