# TransposeMe into ChordVault: design

Date: 2026-12-26
Status: approved 2026-12-26

## Why

TransposeMe and ChordVault are two apps, two deploys and a Render server for one
job: preparing worship songs. The owner wants one app that is easy to look after,
and wants to stop replacing YouTube cookies.

What was found on 2026-12-26:

- The Render server cannot fetch YouTube, cookies included (`BOT_CHECK`). The
  owner's Mac can, with no cookies.
- ChordVault's Practice panel already matches a recording to the chart's key,
  detects keys, slows down and loops, all on the device.
- TransposeMe re-processes a file for each key change on the page's main thread
  (about 13 s for a 4-minute song, estimated from a 20 s sample).

## Decided by the owner

- TransposeMe moves into ChordVault.
- Changing a YouTube song's key only has to work on the owner's Mac.
- So: a helper on the Mac, plus YouTube's own player inside songs for every device.

Everything else here is a proposal.

## Goals

1. One app and one deploy. No Render server, no cookies, no proxy.
2. Any recording in any key, -12 to +12 semitones, with or without a song in the
   library.
3. Audio files never leave the device.
4. Everything Practice does today keeps working: matching the chart, speeds, loops,
   speeding up, saved loops and audio already saved on people's devices.

## Not goals

- Changing a YouTube song's key on iPads or phones.
- Chord sheet scraping, a second PDF/DOCX export, the desktop app, visual effects.
- Moving old TransposeMe history across. It lives in the browser under the old
  address, so ChordVault cannot read it. The owner downloads anything worth keeping
  before the old site goes.
- Playing through a setlist, a count-in and shared loops. Worth doing, but each gets
  its own short design after this lands.

It has failed if the team sees buttons that don't work for them, or if the owner is
still doing regular upkeep to keep YouTube alive.

## Approaches considered

| | Works on | Upkeep | Result |
|---|---|---|---|
| **A. Mac helper + B. YouTube player in songs** | Key change on the Mac; watching, speed and loops everywhere | Occasional `yt-dlp` update | **Picked** |
| C. Server behind a paid residential proxy | Everywhere | Monthly cost, can still be blocked | Not needed: the Mac is enough |
| Keep Render and refresh cookies | Nowhere today | Constant | Broken now |

Downloading from YouTube is against its terms of service. The helper is for the
owner's own practice use; it is not offered to the team, and the audio is not
uploaded or shared by the app.

## What people see

### Transpose page (`/transpose`)

A new item in the main navigation, open signed in or out.

```
 Transpose
 [ Choose a file ]   [ Paste a YouTube link          ] [Get audio]   <- helper devices only

 Way Maker.m4a
 > ----------o------------------------  1:24 / 4:58

 Recording is in  [ E  (or C#m) v ]
 Play in   C  C#  D  Eb  [E]  F  F#  G  Ab  A  Bb  B      - 0 semitones +
 Listen to  ( Original | New key )
 Speed  50 60 70 80 90 [100]        Loop start   Loop end

 [ Keep with a song... ]   [ Download ]
 Recent:  Goodness of God (+2)   Way Maker (0)
```

- Picking a key moves the shortest way. The stepper reaches the full 12 either way.
- Key detection cannot tell a major key from its relative minor when no song is
  attached, so both names are shown and the choice can be corrected.
- "Keep with a song" saves the audio to that song's Practice on this device.
  Signed-in only.
- Recent keeps the last 10 recordings on this device, original audio only, plus the
  chosen key. Oldest goes first; each can be removed.

### Practice panel (inside a song)

- Same player. As today, a recording opens in its own key, "like the chart" is one
  tap, and that choice is remembered per song. "Like the chart" follows the chart
  when its key changes; the new semitone stepper is a fixed move from the recording.
- When the reference link is a YouTube video, the video plays inside the song with
  the speeds YouTube offers and an A-B loop. Its key cannot change, and the panel
  says so in one line. Named loops and gradual speed-up stay with saved audio, so
  loops people have already saved keep their meaning.
- A song with both shows "Audio | Video", opening on Audio. Only one plays at a time.
- On helper devices there is also "Get audio", which saves the sound to this song's
  Practice, ready to change key.
- Other reference links stay as links, as today.

### YouTube helper switch

In Profile, shown to superusers only: "This computer has the YouTube helper", off by
default and remembered per device. "Get audio" appears only when it is on. ChordVault contacts the helper
only on a click, so nobody else ever sees Chrome's local-network permission prompt.

## How it works

### One player

The transport now inside `PracticePanel.jsx` (key, speed, seek, loop, speed-up)
becomes a hook plus a presentational component used by Practice and `/transpose`.
Practice keeps its song-specific parts. `LeadLineFinder` keeps reading Practice audio
as it does now.

### Changing key: sound test first

The first build step is a throwaway comparison page with the owner's own worship
recordings at -3, +2 and +5, on the Mac and on an iPad:

- **Today's way** (`pitchAudio.js`): render once per key, then let the browser
  correct the tempo.
- **Live** (`signalsmith-stretch`, MIT): shifts while playing, with speed and loops
  built in.

Live wins if it sounds at least as good to the owner and plays an 8-minute song on
the iPad without dropouts. Otherwise today's way stays. Only one engine ships for
playback. Rubber Band is dropped either way: it is GPL and slower here.

The test also includes a finished file made with Signalsmith, because downloads need
it even if today's way wins playback. If the owner dislikes how that file sounds,
key-changed downloads wait and the choice comes back to the owner.

Changing key is limited to recordings up to 20 minutes, or less on iPads if the test
shows they need it. Longer recordings still load, play, slow down and loop, as today.

### Mac helper (`helper/` in the ChordVault repo)

A single Node file with no npm dependencies, listening on `127.0.0.1:47822` only.

| Request | Answer |
|---|---|
| `GET /health` | helper and `yt-dlp` versions |
| `GET /audio?v=<video id>` | the m4a audio, with the title in a header |

- Takes an 11-character video id, never a URL, and passes `yt-dlp` arguments as a
  list, never through a shell.
- Answers only ChordVault's own addresses (`Origin`) and checks `Host`, so other
  websites cannot use it.
- One download at a time, 20-minute video limit, temp files removed after sending.
- No cookies and no YouTube account. The server's typed errors
  (`classifyYtError`) are reused with their tests, but the advice in them is rewritten:
  it currently talks about cookies, proxies and the desktop app.
- Prefers the Homebrew `yt-dlp`: this Mac has two, and the older one is first on
  PATH. If fetching fails and `yt-dlp` is over 30 days old, the message gives the
  command `brew upgrade yt-dlp`.
- `npm run helper` starts it. An optional install script makes it start at login;
  the owner runs that, the app never does.

Supported in Chrome on the Mac. Safari is not promised.

### Storage

`chordvault-practice` (IndexedDB) goes to version 2: the `audio` store is untouched
and a `recent` store is added. Audio already saved on people's devices must survive
the upgrade.

### Site security policy (`vercel.json`)

Add only what is needed: the helper's address in `connect-src`; YouTube's player in
`frame-src` and `script-src`, with the script loaded only when a player opens; and,
with the first feature that uses Signalsmith (playback or downloads),
`'wasm-unsafe-eval'` with the audio module served from our own site.
Never `'unsafe-eval'`. `csp.test.js` gains checks for these.

### Downloads and video

`mediabunny` (MPL-2.0) writes real M4A, and for video files copies the picture and
replaces the sound. It replaces FFmpeg. Where a browser cannot write M4A, the file is
an honestly named WAV. Rendering uses Signalsmith offline, whichever engine wins for
playback, since today's way cannot produce a finished file. Libraries load on first
use only.

## Order of work

0. **Safety.** Owner: sign the exposed Google account out everywhere, change its
   password, make the `transposeme` repo private. Then, with the owner's go-ahead,
   apply `20261108020000_songs_rls_enforce_roles.sql` and confirm that signed-out
   visitors see no songs. This stops the old TransposeMe's library lookup.
1. **Sound test**, owner picks the engine.
2. **The merge:** shared player, `/transpose`, YouTube player in songs, helper.
3. **Downloads and video files.**
4. **Retire TransposeMe,** after the owner has used the new page for a real week:
   send the old address to `/transpose`, then remove the Render service, footer link
   and "Pre-filled from TransposeMe" path. The owner switches off the services.

Stages 2 and 3 can each ship by themselves.

## Checking it

- Unit tests: key and semitone maths, relative-key naming, YouTube link to video id
  (watch, youtu.be, shorts, live, music, m.), recent-list limit, the storage upgrade
  with old audio present, helper `Origin`/`Host`/id checks, error messages.
- `/transpose` works signed out, so it is checked in a real browser, including under
  the production security policy.
- Songs need sign-in (once stage 0 is applied), so the owner checks Practice.
- Lint, tests and build stay green. PDF export code is not touched.

## Left to the builder

File names, component boundaries, exact wording, and the layout of the player on
narrow screens, in ChordVault's existing style.
