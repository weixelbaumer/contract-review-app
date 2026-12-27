-- Feedback table for the Contract Review app.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rating     smallint not null check (rating between 1 and 5),
  comment    text not null check (char_length(comment) between 1 and 1000),
  name       text check (name is null or char_length(name) <= 100),
  email      text check (email is null or char_length(email) <= 254)
);

-- Row Level Security: the browser key may only ADD feedback, never read, change or delete it.
alter table public.feedback enable row level security;

drop policy if exists "Anyone can submit feedback" on public.feedback;
create policy "Anyone can submit feedback"
  on public.feedback
  for insert
  to anon
  with check (true);

grant insert on public.feedback to anon;
-- No select/update/delete policy and no such grants for anon: read feedback in the dashboard
-- (Table Editor) or with the service key on a server, never in the browser.
