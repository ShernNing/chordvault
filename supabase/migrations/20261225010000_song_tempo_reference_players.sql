-- Shared band tempo + reference recording per song, and who plays which electric
-- guitar part in a setlist.

alter table public.songs
  add column if not exists bpm integer check (bpm between 30 and 300);
alter table public.songs
  add column if not exists reference_url text check (reference_url ~* '^https?://');

create table if not exists public.setlist_players (
  id         uuid primary key default gen_random_uuid(),
  setlist_id uuid not null references public.setlists(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  part_name  text not null check (char_length(part_name) between 1 and 60),
  -- Set when a signed-in player taps "That's me"; their part then opens on stage.
  user_id    uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists setlist_players_setlist_idx on public.setlist_players (setlist_id);

-- Same openness as setlists themselves: any signed-in user (see ROLES.md).
alter table public.setlist_players enable row level security;
drop policy if exists "setlist players all" on public.setlist_players;
create policy "setlist players all" on public.setlist_players
  for all to authenticated using (true) with check (true);

revoke all on public.setlist_players from anon, authenticated;
grant select, insert, update, delete on public.setlist_players to authenticated;
grant all on public.setlist_players to service_role;
