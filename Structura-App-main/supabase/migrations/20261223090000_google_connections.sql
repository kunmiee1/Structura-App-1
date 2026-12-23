-- Google Calendar connections, one per organization (workspace).
-- OAuth tokens are encrypted by the server (AES-256-GCM, TOKEN_ENCRYPTION_KEY) before they
-- are stored here, and only the server (secret key) can read or write this table.
create table if not exists public.google_connections (
  workspace_id text primary key,
  google_email text not null,
  refresh_token_enc text not null,
  access_token_enc text,
  access_expires_at timestamptz,
  scope text not null default '',
  status text not null default 'connected' check (status in ('connected', 'needs_reauth')),
  connected_by text not null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists google_connections_status_idx on public.google_connections (status);

alter table public.google_connections enable row level security;
-- No policies on purpose: anon/authenticated clients get no access.
revoke all on public.google_connections from anon, authenticated;
