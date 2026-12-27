-- Supabase schema for the Contract Review app (feedback form + saved chat history).
-- Applied to the project as a migration; to set up another project, paste into
-- Dashboard -> SQL Editor -> New query -> Run. Safe to re-run.
--
-- The app has no login, so the browser uses the public anon/publishable key. Row Level Security is
-- the only protection: it limits that key to exactly what the app needs.

/* ---------- feedback: the browser may only ADD rows ---------- */

create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rating     smallint not null check (rating between 1 and 5),
  feedback   text not null check (char_length(feedback) between 1 and 1000),
  name       text check (name is null or char_length(name) <= 100),
  email      text check (email is null or (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'))
);

alter table public.feedback enable row level security;

drop policy if exists "Anyone can submit feedback" on public.feedback;
create policy "Anyone can submit feedback"
  on public.feedback for insert to anon
  with check (true);

revoke all on public.feedback from anon, authenticated;
grant insert on public.feedback to anon;
-- No select/update/delete policy or grant: read feedback in the dashboard, never in the browser.

/* ---------- chat_messages: the browser may add and read rows, never change or delete ---------- */

create table if not exists public.chat_messages (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  contract_name text not null check (char_length(contract_name) between 1 and 200),
  question      text not null check (char_length(question) between 1 and 5000),
  response      text not null check (char_length(response) <= 50000),
  citation      text[] check (citation is null or cardinality(citation) <= 100),
  reasoning     text check (reasoning is null or char_length(reasoning) <= 50000)
);

-- Which agent answered. Added in Lab 4.2.2; rows saved before that came from n8n.
alter table public.chat_messages
  add column if not exists agent text not null default 'n8n' check (agent in ('n8n', 'foundry'));

-- History lookups: all rows of one contract in chronological order.
create index if not exists chat_messages_contract_created_idx
  on public.chat_messages (contract_name, created_at);

alter table public.chat_messages enable row level security;

drop policy if exists "Anyone can save chat messages" on public.chat_messages;
create policy "Anyone can save chat messages"
  on public.chat_messages for insert to anon
  with check (true);

drop policy if exists "Anyone can read chat messages" on public.chat_messages;
create policy "Anyone can read chat messages"
  on public.chat_messages for select to anon
  using (true);

revoke all on public.chat_messages from anon, authenticated;
grant select, insert on public.chat_messages to anon;
-- No update/delete policy or grant.

/* ---------- history list: one row per contract, accurate counts, newest activity first ---------- */

-- security invoker: runs with the caller's rights, so the SELECT policy above still applies.
create or replace function public.chat_contract_summaries(max_contracts integer default 100)
returns table (contract_name text, question_count bigint, last_message_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.contract_name, count(*) as question_count, max(m.created_at) as last_message_at
  from public.chat_messages m
  group by m.contract_name
  order by max(m.created_at) desc
  limit least(greatest(max_contracts, 1), 200)
$$;

revoke all on function public.chat_contract_summaries(integer) from public;
grant execute on function public.chat_contract_summaries(integer) to anon;
