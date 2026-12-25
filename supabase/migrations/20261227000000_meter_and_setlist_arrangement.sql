-- Time signature per song, and a running order per song per setlist.
-- Adds two empty columns; nothing existing is changed or removed.

-- null = not set, treated as 4/4.
alter table public.songs
  add column if not exists meter text check (meter in ('4/4', '3/4', '6/8'));

-- [{ "section": "Verse 1", "nth": 0, "repeat": 1 }, ...] or null = as written.
-- Names sections of the song instead of copying its chart, so later edits to the
-- song still show up in the setlist.
alter table public.setlist_songs
  add column if not exists arrangement jsonb check (jsonb_typeof(arrangement) = 'array');

-- Let the API see the new columns straight away.
notify pgrst, 'reload schema';
