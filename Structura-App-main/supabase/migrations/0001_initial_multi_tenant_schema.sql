-- STRUCTURA Migration 0001: Multi-Tenant Core Schema & Row Level Security
-- Target: Supabase PostgreSQL 15+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  job_title TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. Workspaces (Tenants)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  industry TEXT DEFAULT 'Advisory & Operations',
  website TEXT DEFAULT '',
  billing_email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. Custom Roles & Fine-Grained Permissions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, slug)
);

-- ---------------------------------------------------------------------------
-- 4. Workspace Memberships (Tenant Membership Bridge)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL CHECK (role_key IN ('admin', 'member', 'client')),
  custom_role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'deactivated')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON public.workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_ws ON public.workspace_members(workspace_id);

-- ---------------------------------------------------------------------------
-- 5. Clients (CRM Directory & Client Portal Bridge)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  portal_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  business_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  website TEXT DEFAULT '',
  business_description TEXT DEFAULT '',
  business_goals TEXT DEFAULT '',
  priorities TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('onboarding', 'active', 'paused', 'archived')),
  onboarding_status TEXT NOT NULL DEFAULT 'not_started' CHECK (onboarding_status IN ('not_started', 'in_progress', 'submitted', 'changes_requested', 'approved')),
  assigned_member_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  internal_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_workspace ON public.clients(workspace_id);

-- ---------------------------------------------------------------------------
-- 6. Audit Logs (Immutable Tenant Trail)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_workspace_created ON public.audit_logs(workspace_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 7. Automatic Updated-At Trigger & Auth Profile Sync
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_workspaces_updated_at BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_clients_updated_at BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- 8. Security Definer RLS Helpers (Prevent Recursive Policy Lookups)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_workspace_member(target_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = target_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_workspace_role(target_workspace_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = target_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.status = 'active'
      AND wm.role_key = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_client_record_owner(target_client_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clients c
    WHERE c.id = target_client_id
      AND c.portal_user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- 9. Enable Row Level Security & Tenant Isolation Policies
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can read their own profile or profiles within shared workspaces; update only their own
CREATE POLICY profiles_select_shared_workspace ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members self_wm
      JOIN public.workspace_members peer_wm ON peer_wm.workspace_id = self_wm.workspace_id
      WHERE self_wm.user_id = auth.uid()
        AND self_wm.status = 'active'
        AND peer_wm.user_id = profiles.id
    )
  );

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Workspaces: Visible only to active members; editable only by workspace admins; creatable by authenticated users
CREATE POLICY workspaces_select_member ON public.workspaces
  FOR SELECT USING (public.is_workspace_member(id));

CREATE POLICY workspaces_insert_owner ON public.workspaces
  FOR INSERT WITH CHECK (owner_id = auth.uid());

CREATE POLICY workspaces_update_admin ON public.workspaces
  FOR UPDATE USING (public.has_workspace_role(id, ARRAY['admin']))
  WITH CHECK (public.has_workspace_role(id, ARRAY['admin']));

CREATE POLICY workspaces_delete_owner ON public.workspaces
  FOR DELETE USING (owner_id = auth.uid());

-- Roles: Readable by internal team/admin; manageable only by workspace admins
CREATE POLICY roles_select_member ON public.roles
  FOR SELECT USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

CREATE POLICY roles_manage_admin ON public.roles
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']));

-- Workspace Members: Members can inspect directory in their workspace; only admins mutate memberships
CREATE POLICY workspace_members_select_tenant ON public.workspace_members
  FOR SELECT USING (public.is_workspace_member(workspace_id));

CREATE POLICY workspace_members_insert_admin ON public.workspace_members
  FOR INSERT WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']));

CREATE POLICY workspace_members_update_admin ON public.workspace_members
  FOR UPDATE USING (public.has_workspace_role(workspace_id, ARRAY['admin']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']));

CREATE POLICY workspace_members_delete_admin ON public.workspace_members
  FOR DELETE USING (public.has_workspace_role(workspace_id, ARRAY['admin']));

-- Clients: Team & Admins access workspace clients; Client users only see their own client record
CREATE POLICY clients_select_tenant ON public.clients
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR portal_user_id = auth.uid()
  );

CREATE POLICY clients_insert_team ON public.clients
  FOR INSERT WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

CREATE POLICY clients_update_team_or_portal ON public.clients
  FOR UPDATE USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR portal_user_id = auth.uid()
  )
  WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR portal_user_id = auth.uid()
  );

CREATE POLICY clients_delete_admin ON public.clients
  FOR DELETE USING (public.has_workspace_role(workspace_id, ARRAY['admin']));

-- Audit Logs: Strictly readable by workspace admins; insertable by active workspace members
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT USING (public.has_workspace_role(workspace_id, ARRAY['admin']));

CREATE POLICY audit_logs_insert_member ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_workspace_member(workspace_id));
