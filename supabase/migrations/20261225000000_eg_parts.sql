-- Electric guitar parts: many named parts (EG 1, EG 2, ...) per song.
--
-- NON-DESTRUCTIVE: existing licks/voicings in songs.electric_guitar_notes are
-- COPIED into an "EG 1" part. The old column is left exactly as it is, as a
-- backup. Safe to run more than once.
--
-- Key changes: entries are stored in the key they were written in and are never
-- rewritten. songs.eg_shift counts the semitones "Save key" has moved the song
-- by; a part remembers the count at creation (base_shift). The difference is
-- added at display time.

alter table public.songs
  add column if not exists electric_guitar_notes jsonb default '[]'::jsonb;
alter table public.songs
  add column if not exists eg_shift integer not null default 0;

create table if not exists public.song_eg_parts (
  id              uuid primary key default gen_random_uuid(),
  song_id         uuid not null references public.songs(id) on delete cascade,
  name            text not null default 'EG 1' check (char_length(name) between 1 and 60),
  position        integer not null default 0,
  entries         jsonb not null default '[]'::jsonb check (jsonb_typeof(entries) = 'array'),
  removed_entries jsonb not null default '[]'::jsonb check (jsonb_typeof(removed_entries) = 'array'),
  section_notes   jsonb not null default '{}'::jsonb check (jsonb_typeof(section_notes) = 'object'),
  base_shift      integer not null default 0,
  source          text not null default 'manual' check (source in ('manual', 'suggested', 'imported')),
  version         integer not null default 1,
  archived_at     timestamptz,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists song_eg_parts_song_idx on public.song_eg_parts (song_id, position);

-- ── Guard: an update may never lose an entry ────────────────────────────────
-- Every lick/voicing id already saved must still be in entries or in
-- removed_entries (the restorable bin) after the update.
create or replace function public.guard_eg_part_entries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(old.entries || old.removed_entries) as o(e)
    where o.e ->> 'id' is not null
      and not exists (
        select 1
        from jsonb_array_elements(new.entries || new.removed_entries) as n(e)
        where n.e ->> 'id' = o.e ->> 'id'
      )
  ) then
    raise exception 'song_eg_parts: update would lose saved licks' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists guard_eg_part_entries on public.song_eg_parts;
create trigger guard_eg_part_entries
  before update on public.song_eg_parts
  for each row execute function public.guard_eg_part_entries();

-- ── Access ──────────────────────────────────────────────────────────────────
-- Read: every signed-in user. Add: anyone signed in, as themselves (so members
-- can save their own parts). Edit: the part's author, the song's leader, or a
-- superuser. There is deliberately NO delete policy or grant: the app archives.
alter table public.song_eg_parts enable row level security;

drop policy if exists "eg parts read" on public.song_eg_parts;
create policy "eg parts read" on public.song_eg_parts
  for select to authenticated using (true);

drop policy if exists "eg parts add own" on public.song_eg_parts;
create policy "eg parts add own" on public.song_eg_parts
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "eg parts edit" on public.song_eg_parts;
create policy "eg parts edit" on public.song_eg_parts
  for update to authenticated
  using (
    created_by = auth.uid()
    or public.is_superuser()
    or (public.can_add_songs() and exists (
      select 1 from public.songs s where s.id = song_id and s.created_by = auth.uid()))
  )
  with check (
    created_by = auth.uid()
    or public.is_superuser()
    or (public.can_add_songs() and exists (
      select 1 from public.songs s where s.id = song_id and s.created_by = auth.uid()))
  );

revoke all on public.song_eg_parts from anon, authenticated;
grant select, insert, update on public.song_eg_parts to authenticated;
grant all on public.song_eg_parts to service_role;

-- ── Copy existing licks (deterministic id, so re-running never duplicates) ──
insert into public.song_eg_parts (id, song_id, name, position, entries, base_shift, source, created_by)
select md5('eg-legacy:' || s.id::text)::uuid, s.id, 'EG 1', 0,
       s.electric_guitar_notes, s.eg_shift, 'imported', s.created_by
from public.songs s
where jsonb_typeof(s.electric_guitar_notes) = 'array'
  and jsonb_array_length(s.electric_guitar_notes) > 0
on conflict (id) do nothing;
