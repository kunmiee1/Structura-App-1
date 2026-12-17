-- STRUCTURA Migration 0003: Auth Sync Trigger, Public Pricing & Contact RLS, and Plan Seeds
-- Safe to run idempotently after 0001 and 0002

-- Ensure auth.users automatically provisions public.profiles
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Enable RLS on public-facing tables with explicit policies
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pricing_plans_public_select ON public.pricing_plans;
CREATE POLICY pricing_plans_public_select ON public.pricing_plans
  FOR SELECT USING (is_active = TRUE);

DROP POLICY IF EXISTS contact_inquiries_public_insert ON public.contact_inquiries;
CREATE POLICY contact_inquiries_public_insert ON public.contact_inquiries
  FOR INSERT WITH CHECK (TRUE);

-- Idempotent seed of canonical STRUCTURA pricing tiers
INSERT INTO public.pricing_plans (name, audience, monthly_price, annual_price, features, client_limit, seat_limit, is_active)
SELECT 'Starter', 'Solo consultants & boutique studios', 49, 39,
  '["Up to 10 active client workspaces", "4-step client onboarding portal", "Projects, tasks & recurring checklists", "Client messaging & invoicing"]'::jsonb,
  10, 3, TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.pricing_plans WHERE name = 'Starter');

INSERT INTO public.pricing_plans (name, audience, monthly_price, annual_price, features, client_limit, seat_limit, is_active)
SELECT 'Growth', 'Scaling agencies & advisory practices', 149, 119,
  '["Up to 50 active clients", "Multi-stage CRM sales pipeline", "SOP knowledge base & file vault", "Custom RBAC roles & analytics export"]'::jsonb,
  50, 15, TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.pricing_plans WHERE name = 'Growth');

INSERT INTO public.pricing_plans (name, audience, monthly_price, annual_price, features, client_limit, seat_limit, is_active)
SELECT 'Scale', 'Multi-office consultancies & operations teams', 349, 279,
  '["Unlimited active clients", "Unlimited internal team seats", "Immutable audit log compliance", "Dedicated onboarding & SLA support"]'::jsonb,
  500, 100, TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.pricing_plans WHERE name = 'Scale');
