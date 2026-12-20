-- Встав це в Supabase → SQL Editor → New query і натисни Run.
create table if not exists public.entries (
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  key       text not null,
  data      jsonb,
  deleted   boolean not null default false,
  client_ts bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index if not exists entries_user_updated on public.entries (user_id, updated_at);

alter table public.entries enable row level security;
drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.entries_touch() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists entries_touch on public.entries;
create trigger entries_touch before insert or update on public.entries
  for each row execute function public.entries_touch();

-- доступ для тих, хто увійшов у програму (у нових проєктах Supabase потрібен окремо)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
