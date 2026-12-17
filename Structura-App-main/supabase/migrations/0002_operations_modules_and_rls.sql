-- STRUCTURA Migration 0002: Operational Modules & Tenant-Isolated RLS Policies
-- Depends on 0001_initial_multi_tenant_schema.sql

-- ---------------------------------------------------------------------------
-- 1. Client Onboarding Submissions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.onboarding_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  current_step INTEGER NOT NULL DEFAULT 1,
  responses JSONB NOT NULL DEFAULT '{}'::jsonb,
  uploaded_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'changes_requested', 'approved')),
  reviewer_notes TEXT DEFAULT '',
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. Projects, Tasks, Comments & Recurring Workflows
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'not_started', 'in_progress', 'in_review', 'completed', 'on_hold')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  deadline DATE,
  assignee_ids UUID[] NOT NULL DEFAULT '{}',
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'completed')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date DATE,
  client_visible BOOLEAN NOT NULL DEFAULT FALSE,
  comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.recurring_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly', 'custom')),
  interval_days INTEGER NOT NULL DEFAULT 7,
  priority TEXT NOT NULL DEFAULT 'medium',
  assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  next_run_at DATE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. SOP Documentation & Files
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Operations',
  tags TEXT[] NOT NULL DEFAULT '{}',
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  visibility TEXT NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'client')),
  author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Deliverable',
  client_visible BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 4. Messaging, Calendar & Notifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  channel_type TEXT NOT NULL CHECK (channel_type IN ('internal', 'client', 'project')),
  title TEXT NOT NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  read_by UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('meeting', 'client_booking', 'task_deadline', 'project_milestone')),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  location_or_link TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 5. CRM Pipeline, Pricing Plans, Subscriptions & Invoicing
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  contact_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  email TEXT NOT NULL,
  deal_value INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'new_lead' CHECK (stage IN ('new_lead', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost')),
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  follow_up_date DATE,
  notes TEXT DEFAULT '',
  converted_client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pricing_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  audience TEXT NOT NULL,
  monthly_price INTEGER NOT NULL,
  annual_price INTEGER NOT NULL,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  client_limit INTEGER NOT NULL DEFAULT 10,
  seat_limit INTEGER NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.pricing_plans(id),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'cancelled')),
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  current_period_end DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'overdue', 'cancelled')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT DEFAULT '',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 6. Enable RLS & Strict Tenant Isolation Policies
-- ---------------------------------------------------------------------------
ALTER TABLE public.onboarding_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

-- Onboarding: Team & Admins OR owning client
CREATE POLICY onboarding_tenant_select ON public.onboarding_submissions
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );
CREATE POLICY onboarding_tenant_mutate ON public.onboarding_submissions
  FOR ALL USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  )
  WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );

-- Projects: Team & Admins access all workspace projects; clients see only their projects
CREATE POLICY projects_tenant_select ON public.projects
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );
CREATE POLICY projects_team_mutate ON public.projects
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

-- Tasks: Team & Admins access all workspace tasks; clients only see client_visible tasks on their account
CREATE POLICY tasks_tenant_select ON public.tasks
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR (client_visible = TRUE AND public.is_client_record_owner(client_id))
  );
CREATE POLICY tasks_team_mutate ON public.tasks
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

-- Recurring tasks & Leads: Internal team & admins only (clients excluded)
CREATE POLICY recurring_internal_only ON public.recurring_tasks
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

CREATE POLICY leads_internal_only ON public.leads
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

-- SOPs: Team sees all; clients see only published SOPs marked visibility = 'client'
CREATE POLICY sops_tenant_select ON public.sops
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR (public.is_workspace_member(workspace_id) AND status = 'published' AND visibility = 'client')
  );
CREATE POLICY sops_team_mutate ON public.sops
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

-- Files: Team sees all; clients see only client_visible files tied to their client record
CREATE POLICY files_tenant_select ON public.files
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR (client_visible = TRUE AND public.is_client_record_owner(client_id))
  );
CREATE POLICY files_tenant_insert ON public.files
  FOR INSERT WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );
CREATE POLICY files_team_delete ON public.files
  FOR DELETE USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

-- Chat Isolation: Internal channels strictly isolated from client users
CREATE POLICY conversations_tenant_select ON public.conversations
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR (channel_type = 'client' AND public.is_client_record_owner(client_id))
  );
CREATE POLICY messages_tenant_select ON public.messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          public.has_workspace_role(c.workspace_id, ARRAY['admin', 'member'])
          OR (c.channel_type = 'client' AND public.is_client_record_owner(c.client_id))
        )
    )
  );
CREATE POLICY messages_tenant_insert ON public.messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (
          public.has_workspace_role(c.workspace_id, ARRAY['admin', 'member'])
          OR (c.channel_type = 'client' AND public.is_client_record_owner(c.client_id))
        )
    )
  );

-- Calendar & Notifications
CREATE POLICY calendar_tenant_select ON public.calendar_events
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );
CREATE POLICY calendar_team_mutate ON public.calendar_events
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'member']));

CREATE POLICY notifications_own_user ON public.notifications
  FOR ALL USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id))
  WITH CHECK (user_id = auth.uid() AND public.is_workspace_member(workspace_id));

-- Invoices & Subscriptions
CREATE POLICY invoices_tenant_select ON public.invoices
  FOR SELECT USING (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'member'])
    OR public.is_client_record_owner(client_id)
  );
CREATE POLICY invoices_admin_mutate ON public.invoices
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']));

CREATE POLICY subscriptions_admin_manage ON public.subscriptions
  FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['admin']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']));
