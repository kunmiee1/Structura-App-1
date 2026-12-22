-- App state document: the server stores STRUCTURA's operational data here so it
-- survives serverless restarts. Only the server (secret key) can read or write it.
create table if not exists public.app_state (
  id text primary key,
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;
-- No policies on purpose: anon/authenticated clients get no access.
revoke all on public.app_state from anon, authenticated;

-- Public bucket for images used in emails (logo, broadcast hero images).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'email-assets',
  'email-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
