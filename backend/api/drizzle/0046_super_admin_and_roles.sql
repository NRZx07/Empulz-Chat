-- Migration 0046: users.is_super_admin and workspace_members.role ('superadmin', 'admin', 'member')

-- 1. Add is_super_admin flag to users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false;

-- 2. Migrate any legacy 'owner' workspace_members rows to 'admin'
UPDATE workspace_members
  SET role = 'admin'
  WHERE role = 'owner';

-- 3. Drop existing role CHECK constraint(s) on workspace_members and enforce ('superadmin', 'admin', 'member')
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'workspace_members'::regclass
      AND c.contype = 'c'
      AND a.attname = 'role'
  LOOP
    EXECUTE format('ALTER TABLE workspace_members DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE workspace_members
  ADD CONSTRAINT workspace_members_role_check
  CHECK (role IN ('superadmin', 'admin', 'member'));
