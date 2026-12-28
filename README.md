# ChordVault

A responsive, PWA-enabled chord sheet manager for musicians. Built with React + Vite. Data lives in Supabase (Postgres) with a localStorage cache so previously-viewed songs stay readable offline. Runs on free tiers end to end.

---

## Stack

| Layer         | Technology                 |
| ------------- | -------------------------- |
| Framework     | React 18 + Vite            |
| Styling       | Tailwind CSS               |
| Backend / DB  | Supabase (Postgres + Auth) |
| Offline cache | localStorage               |
| Music engine  | tonal                      |
| PDF export    | jsPDF + html2canvas        |
| DOCX export   | docx + mammoth             |
| Drag and drop | @dnd-kit                   |
| PWA           | vite-plugin-pwa + Workbox  |
| Hosting       | Vercel (free)              |

---

## Quick Start

### Prerequisites

- Node.js 18+
- npm 9+

### Install & run locally

```bash
git clone <your-repo>
cd chordvault
npm install
npm run dev
```

Create a `.env` with your Supabase project credentials:

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

Open `http://localhost:5173`

### Build for production

```bash
npm run build
```

Output goes to `dist/`. Deploy this folder.

---

## Deploy to Vercel

### Option A, Vercel CLI (fastest)

```bash
npm install -g vercel
vercel
```

Follow the prompts. Framework is auto-detected as Vite.

### Option B, Vercel Dashboard

1. Push your repo to GitHub
2. Go to [vercel.com](https://vercel.com) → New Project
3. Import your repo
4. Framework: **Vite**
5. Build command: `npm run build`
6. Output directory: `dist`
7. Click Deploy

That's it. Free tier is more than enough.

---

## Development

```bash
npm run lint       # ESLint, zero warnings allowed
npm run test:run   # Vitest unit tests
npm run build      # production build
```

GitHub Actions (`.github/workflows/ci.yml`) runs all three on every push to
`main` and every pull request. Print/PDF layout changes must also pass the
`/print-lab.html` harness (see `CLAUDE.md`).

### Database

- `docs/database-schema.md`: the full schema (the base tables predate
  `supabase/migrations/`).
- `ROLES.md`: the role model and its RLS policies.
- `SHARING.md`: how public share links work.
- `supabase/migrations/`: apply with `supabase db push --remote`. Check
  `supabase migration list --remote` first: anything applied by hand in the
  SQL editor must be marked with `supabase migration repair --status applied <version>`.
- Edge functions (`supabase/functions/`): deploy with
  `supabase functions deploy embed-song search-songs`.
- Finding a song by singing uses the browser's own voice typing matched against
  lyrics already in the library (`src/lib/findSong.js`): no key, no cost. It
  can't name a song the library doesn't have. Firefox has no voice typing, so
  the words are typed there.
- Play styles (Best mix, Ambient, Ringing, Full chords, Open fifths, High
  fifths, Low rhythm): shapes come from
  `src/lib/voicings/worship.js`, how to play them from `src/lib/playStyles.js`.
  The chart, the side guide, the stage view and suggested EG parts all read
  those two files, so change a style there and it changes everywhere.
- Deploy the app before applying `20261225000000_eg_parts.sql`. Older copies of
  the app keep writing to `songs.electric_guitar_notes`; the panel offers to
  import anything added there afterwards.

---

## PWA Icons

`public/pwa-192.png`, `public/pwa-512.png` (also used as the maskable icon) and
`public/apple-touch-icon.png` (180×180) are rendered from a full-bleed version
of `public/favicon.svg`, with the glyph kept inside the 80% maskable safe zone.

---

## Data Storage

Songs and setlists live in a **Supabase** (Postgres) project, so they sync across every device signed into the same account. This means:

- **Data syncs across devices**, add a song on your phone, it shows up on your laptop
- **localStorage holds a read cache**, previously-viewed songs/setlists stay readable offline; writes need a connection
- **Auth is handled by Supabase**, see `src/lib/AuthContext.jsx`

### Required environment variables

Set these locally (`.env`) and in your Vercel project settings:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

The Workbox service worker caches Supabase REST GETs (NetworkFirst, 5s timeout) so offline reads fall back to the last-fetched data, see `vite.config.js`.

---

## Features

### Song Library

- Paste any chord sheet (standard chord-above-lyric or inline `[G]chord` format)
- Auto-detects key with confidence score
- Real-time parse preview while pasting
- Tags for organisation
- Search by title, artist, or tag, plus semantic "find songs like…" search
  (gte-small embeddings via the `embed-song` / `search-songs` edge functions)
- Favourites (per user, starred from the card or song view)
- Sort by title, artist, recently added, recently played
- Import from `.docx`, `.pdf`, or a photo of a chord sheet (on-device OCR via tesseract.js)
- Find a song by singing, saying or typing a line, matched against the lyrics in
  the library. New Song can look a title up on MusicBrainz
- Electric guitar parts: several per song, tone notes per section,
  suggestions for one or two guitars worked out from the chords and sections, and lead lines found in a recording
  (processed on the device), moved to the song's key and shown on the chart. Removed licks and archived parts can be restored
- Practice: a YouTube reference plays inside the song (speed and loop), and a local audio file can be slowed down,
  looped (speeding up each round) and heard in the chart's key or moved a semitone at a time
- Arrangement editor: reorder, repeat and cut sections (changes the song for everyone)
- Read-only public share links for a song or setlist (see `SHARING.md`)
- Roles: member / leader / superuser (see `ROLES.md`)

### Chord Rendering

- Monospace chord alignment (Courier New)
- Section headers: `[Chorus]`, `[Verse]`, etc.
- Two or three columns for longer songs: each section fills them all, the next one starts below it, and a
  faint line shows where reading goes from one column to the next. One column sits in the middle
- A list of the song's sections beside the chart glides to any of them. Drag its edge to resize it, or fold it away
- Uncertain line detection with manual override

### Transposition

- ±12 semitones with single-click ±1 buttons
- Jump directly to target key via dropdown
- Enharmonic spelling follows musical convention (key of E uses sharps, key of Bb uses flats)
- Transpose state persisted per song in localStorage

### Transpose page (`/transpose`)

- Hear any recording in another key, signed in or not: pick a key or step ±12 semitones, compare with the
  original, slow down and loop. Works out the recording's key by itself
- Changing key works on recordings up to 20 minutes; longer ones still play, slow down and loop
- Everything stays on the device. The last 10 recordings are kept there, and any can be kept with a song
- Optional: get a YouTube video's sound through a small helper on your own Mac or Windows computer (see `helper/README.md`).
  A superuser turns it on for that computer in Profile
- Volume slider and mute, remembered on the device, wherever a recording plays. iPhones and iPads
  only allow their own volume buttons, so it isn't shown there
- Save file downloads the open recording in its original key, to move it to a phone or tablet
- Every YouTube link whose sound was fetched is listed on that computer, to open again

### Capo

- Capo 0–12 with display: "Play D with capo 2 → sounds like E"
- Per-song capo state persisted in localStorage

### Stage Mode

- Pure black background (`#000000`)
- Gold chords (`#FFD700`), white lyrics
- Toggle via the ⚡ button in the header

### Setlists

- Create named setlists
- Drag-and-drop reorder
- Per-slot key and capo override (applies only within the setlist)
- Add the same song more than once, each time with its own key, capo and arrangement
- Per-slot arrangement: reorder, repeat or cut sections for one setlist without changing the song
- Segment dividers (e.g. "Communion"), optionally forcing a new PDF page
- Perform mode: full-screen, auto-scroll, metronome in 4/4, 3/4 or 6/8, and a page-turner pedal that scrolls the chart, then changes song at the end
- Practice mode: the same screen with each song's saved recording, always moved to
  the setlist's key. Next carries on playing. Try another key and save it to the
  setlist, give the recording a key of its own, or pick a play style to show in the chart
- In Practice and Perform, a list of the song's sections down the side jumps to any of
  them, and the electric part beside the chart can be dragged wider
- Two or three columns in Practice and Perform (tablet and up, as many as fit): each section fills them all
  with the next one below, and the pedal and auto-scroll only ever move down
- Electric parts beside the chart in Perform, players assigned to parts, and a
  PDF of one part for the whole set
- Export to PDF: songs are packed onto A4 pages (half-width columns where they
  fit) and are never split across pages; also DOCX export

### PDF Export

- Single song: from song view → 📥 button
- Full setlist: from setlist view → Export PDF button
- A4 format, 2-column layout, print-clean (no UI chrome)

### PWA / Offline

- Install to home screen on iOS/Android/desktop
- Works offline after first load (PDF export and `.docx` import load on first
  use, since they aren't needed on stage)
- Offline banner when no connection detected

---

## Chord Format Support

### Standard (chord above lyric)

```
[Verse 1]
G              Em
Amazing grace how sweet the sound
C              G
That saved a wretch like me
```

### Inline chord format

```
Amazing [G]grace how [Em]sweet the sound
That [C]saved a [G]wretch like me
```

Both are parsed and stored in the same format (chord line above lyric line).

---

## File Structure

```
src/
├── lib/
│   ├── supabase.js     , Supabase client
│   ├── supabaseOps.js  , Song/setlist CRUD against Supabase
│   ├── AuthContext.jsx , Auth provider + session
│   ├── ingestion.js    , Parse pipeline (classify, tokenize, key detect)
│   ├── transposition.js, Chord/key transpose engine
│   ├── nashville.js    , Nashville number system
│   ├── hooks.js        , React hooks (useSongs, useSetlist, useTheme…)
│   ├── pdf.js / docxExport.js, PDF + DOCX export
│   └── voicings/       , Voicing engine (worship.js), catalog, fretboard, audio
├── components/
│   ├── ui/            , Primitives (Button, Input, Badge, Modal…)
│   ├── song/          , SongRenderer, TransposeControls, SongCard
│   ├── voicings/      , Fretboard diagrams, voicing grid/editor, practice
│   ├── setlist/       , SetlistFullEditor
│   ├── auth/          , AuthModal
│   └── layout/        , AppShell (nav, header, footer)
├── views/
│   ├── Dashboard.jsx  , Song library grid
│   ├── NewSong.jsx    , Ingestion + live preview
│   ├── SongView.jsx   , Full song with controls
│   ├── Setlists.jsx   , Setlist list
│   ├── SetlistView.jsx, Setlist editor with DnD
│   ├── ImportView.jsx , Bulk import
│   └── ChordVoicings.jsx, Guitar shapes: progressions, library, flashcards
├── App.jsx            , Router (lazy-loaded views)
├── main.jsx           , Entry point
└── index.css          , CSS variables + chord sheet styles
```
