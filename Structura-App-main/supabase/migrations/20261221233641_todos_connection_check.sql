-- Connection check: a tiny table the app can read to prove it reaches Supabase.
-- Safe to drop later with a follow-up migration.

create table if not exists public.todos (
  id bigint generated always as identity primary key,
  title text not null,
  created_at timestamptz not null default now()
);

alter table public.todos enable row level security;

-- Anyone (signed in or not) may read; nobody may write through the API.
drop policy if exists "todos are readable by anyone" on public.todos;
create policy "todos are readable by anyone"
  on public.todos
  for select
  to anon, authenticated
  using (true);

insert into public.todos (title) values ('Structura is connected to Supabase');
