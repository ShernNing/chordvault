# TransposeMe Merge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put TransposeMe's useful parts into ChordVault: any recording in any key, a Transpose page, YouTube inside songs, and a cookie-free YouTube helper on the owner's Mac.

**Architecture:** The player inside `PracticePanel` becomes one hook and one component, shared by Practice and a new `/transpose` page. Playback goes through a small engine object, so the owner's sound test can pick the engine without touching the UI. A dependency-free Node helper on `127.0.0.1` runs `yt-dlp`; the site contacts it only on a click.

**Tech Stack:** React 18, Vite 8, Vitest 4 (Node environment, no DOM), IndexedDB, Web Audio, YouTube IFrame API, Node 22+, `yt-dlp`; `signalsmith-stretch@1.3.2` if chosen.

**Spec:** `docs/superpowers/specs/2026-12-26-transposeme-merge-design.md`

**Covers** design stages 0 to 2. Downloads and video (stage 3) and retiring TransposeMe (stage 4) get their own plans: stage 3 depends on Task 2's result, stage 4 on a week of real use.

## Global Constraints

- Work on `main`. Commit per task; push or deploy only after the owner says yes.
- Audio never leaves the device. No Render server, cookies, proxy or YouTube account.
- Key changes: -12 to +12 semitones, on recordings up to 1200 seconds. Longer ones still load, play, slow down and loop.
- Practice keeps matching the chart, speeds, loops, speeding up, saved loops and already saved audio. Recordings open in their own key.
- Helper: `127.0.0.1:47822` only, no npm dependencies, supported in Chrome on the Mac.
- The helper switch is visible to superusers only and off by default. The site never contacts the helper except on a click.
- CSP never contains `'unsafe-eval'` or, in `script-src`, `'unsafe-inline'` or `blob:`.
- No changes to PDF export files. `npm run lint`, `npm run test:run` and `npm run build` pass at every commit.
- Copy is short and plain, in ChordVault's existing style and components (`src/components/ui`).

## Review Focus

1. A song already has saved audio and the user keeps or fetches another: ask first, never silently replace. (Task 3)
2. Several fast key taps: only the last one is heard. (Task 4)
3. Device storage is full: the recording still plays, older recents make room, and the user is told. (Task 3)
4. A video that is private, removed or not allowed in other sites: say so and offer the link. (Task 7)
5. The page is closed mid-download: `yt-dlp` stops and its temp files go. (Task 8)

## Files

| File | Job |
|---|---|
| `src/lib/shift.js` | key and semitone rules |
| `src/lib/practice.js` | on-device storage, now with recents |
| `src/lib/recordingEngine.js` | play one recording at a key and speed |
| `src/lib/useRecordingPlayer.js` | transport state: seek, loop, speed-up |
| `src/components/song/RecordingPlayer.jsx` | the player's controls |
| `src/views/Transpose.jsx` | `/transpose` |
| `src/lib/youtube.js`, `src/components/song/YouTubePractice.jsx` | links, errors, embedded player |
| `helper/server.js`, `helper/install.sh`, `helper/README.md` | Mac helper |
| `src/lib/youtubeHelper.js`, `src/components/song/GetYouTubeAudio.jsx` | talking to the helper |

---

### Task 1: Close the open song library

**Files:** none changed; applies `supabase/migrations/20261108020000_songs_rls_enforce_roles.sql`. Waiting on the owner here does not hold up the other tasks.

- [ ] **Step 1: Owner secures the Google account.** Sign it out of all devices, change its password, make the `transposeme` repo private. Record the answer; don't inspect or test the cookies.
- [ ] **Step 2: List the live policies** with the audit query at the end of `ROLES.md`. Also run `supabase migration list` and compare: live history has drifted before.
- [ ] **Step 3: Get the owner's explicit yes,** saying that this changes the live database and that the old TransposeMe will no longer find songs.
- [ ] **Step 4: Apply that one file** in the SQL editor. Do not use `db push`. Then `supabase migration repair --status applied 20261108020000` if history lacks it.
- [ ] **Step 5: Verify.** The audit query returns exactly the four policies `ROLES.md` names. A signed-out `GET /rest/v1/songs?select=id&limit=1` returns `[]`. The owner confirms that the library loads signed in and that a share link opens signed out.

### Task 2: Sound test (throwaway, owner decides)

**Files:** Create in the session scratchpad, not the repo.

- [ ] **Step 1: Build one page** with a file picker and the shifts -3, +2, +5, playing the same recording three ways at the same position: **A** `shiftRecording` from `src/lib/pitchAudio.js`; **B** live `signalsmith-stretch@1.3.2`; **C** a finished WAV rendered with Signalsmith in an `OfflineAudioContext`. Label them 1, 2, 3 in shuffled order and reveal the names at the end. Show time to first sound and `isSecureContext`.
- [ ] **Step 2: Serve it over HTTPS on the local network** (`@vitejs/plugin-basic-ssl`), because AudioWorklet needs a secure page on the iPad. If the iPad reports `isSecureContext: false`, ask the owner before using a private Vercel preview.
- [ ] **Step 3: Owner listens** on the Mac and the iPad with 2 or 3 worship recordings, one of them 8 minutes long.
- [ ] **Step 4: Record in the spec** under "Changing key": the engine picked, whether C sounds good enough for downloads, and any shorter iPad limit. Commit `docs: record sound test result`.

**Gate:** Live wins only if it sounds at least as good to the owner and plays the 8-minute song on the iPad without dropouts. Otherwise skip Task 5.

### Task 3: Key rules and storage

**Files:**
- Create: `src/lib/shift.js`, `src/lib/shift.test.js`
- Modify: `src/lib/practice.js` (storage section)
- Test: `src/lib/practiceStorage.test.js`

**Interfaces:**
- Consumes: `keyMove(from, to)` from `leadLine.js`; `transposeKey(key, semitones)` from `transposition.js`; `Key` from `tonal`.
- Produces:
  - `MAX_SHIFT = 12`, `MAX_SHIFT_SECONDS = 1200`
  - `clampShift(n): number`; `canShift(seconds): boolean`; `relativeKey(key): string|null`
  - `shiftFor({ key, match, shift }, songKey): number`
  - `upgradeStores(db): void`
  - `keepAudio(songId, file, { load, save, confirm }): Promise<boolean>`
  - `loadRecent(): Promise<Recent[]>`, newest first; `saveRecent(item, store?): Promise<void>`; `removeRecent(id): Promise<void>`; `trimRecent(items, limit = 10): string[]` (ids to delete)
  - `Recent = { id, name, blob, key, semitones, at }`, `blob` always the original audio

- [ ] **Step 1: Write failing tests**

```js
// shift.test.js
expect([clampShift(13), clampShift(-20), clampShift(5)]).toEqual([12, -12, 5])
expect([canShift(1200), canShift(1201)]).toEqual([true, false])
expect([relativeKey('E'), relativeKey('Bb'), relativeKey('Em'), relativeKey(null)]).toEqual(['C#m', 'Gm', 'G', null])
// "like the chart" follows the chart; a fixed shift does not
expect(shiftFor({ key: 'E', match: true, shift: 5 }, 'G')).toBe(3)
expect(shiftFor({ key: 'E', match: true }, 'A')).toBe(5)
expect(shiftFor({ key: 'E', match: false, shift: -4 }, 'G')).toBe(-4)
expect(shiftFor({ key: null, match: true }, 'G')).toBe(0)
expect(shiftFor({ key: 'E', match: false }, 'G')).toBe(0) // saved before `shift` existed

// practiceStorage.test.js
it('keeps the audio store when upgrading', () => {
  const made = []
  upgradeStores({ objectStoreNames: { contains: (n) => n === 'audio' }, createObjectStore: (n) => made.push(n) })
  expect(made).toEqual(['recent'])
})
it('asks before replacing a song\'s audio', async () => {
  const save = vi.fn()
  const args = { load: async () => ({ name: 'old' }), save }
  expect(await keepAudio('s1', 'new', { ...args, confirm: async () => false })).toBe(false)
  expect(save).not.toHaveBeenCalled()
  expect(await keepAudio('s1', 'new', { ...args, confirm: async () => true })).toBe(true)
  expect(save).toHaveBeenCalledWith('s1', 'new')
})
it('does not ask when the song has no audio', async () => {
  const confirm = vi.fn()
  await keepAudio('s1', 'new', { load: async () => undefined, save: vi.fn(), confirm })
  expect(confirm).not.toHaveBeenCalled()
})
it('drops the oldest recents past the limit', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, at: i }))
  expect(trimRecent(items).sort()).toEqual(['r0', 'r1'])
})
it('makes room when storage is full, then gives up', async () => {
  const full = Object.assign(new Error(), { name: 'QuotaExceededError' })
  const store = { list: async () => [{ id: 'old', at: 1 }], put: vi.fn().mockRejectedValueOnce(full).mockResolvedValue(), remove: vi.fn() }
  await saveRecent({ id: 'new', at: 2 }, store)
  expect(store.remove).toHaveBeenCalledWith('old')
  await expect(saveRecent({ id: 'new', at: 2 }, { ...store, list: async () => [], put: async () => { throw full } })).rejects.toBe(full)
})
```

- [ ] **Step 2: Run** `npx vitest run src/lib/shift.test.js src/lib/practiceStorage.test.js`. Expected: FAIL, missing exports.
- [ ] **Step 3: Implement.** Open `chordvault-practice` at version 2 with `onupgradeneeded` calling `upgradeStores(db)`, which creates only the missing one of `audio` and `recent` (`recent` has `keyPath: 'id'`). `withStore` takes the store name; `loadPracticeAudio`, `savePracticeAudio` and `removePracticeAudio` keep their signatures. Tonal's `minorRelative` has no `m` (`'C#'`), so add it. `saveRecent` removes one oldest recent per failed try.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Prove the upgrade in Chrome** on the dev server: create the version 1 database with a blob in `audio` from the console, reload, and read the same blob back through `loadPracticeAudio`.
- [ ] **Step 6: Commit** `feat: key-shift rules and recent recordings storage`.

### Task 4: One shared player, used by Practice

**Files:**
- Create: `src/lib/recordingEngine.js`, `src/lib/recordingEngine.test.js`, `src/lib/useRecordingPlayer.js`, `src/components/song/RecordingPlayer.jsx`
- Modify: `src/components/song/PracticePanel.jsx`

**Interfaces:**
- Consumes: Task 3; `loopTarget`, `nextSpeed`, `clockText` from `practice.js`; `shiftRecording`, `pitchRatio` from `pitchAudio.js`.
- Produces:
  - `createRecordingEngine({ onChange, shift?, media? })` → `{ load(blob), setSemitones(n): Promise<boolean>, play(): Promise, pause(), seek(sec), setSpeed(rate), destroy(), time, length, playing }`. All times are song time. `setSemitones` resolves `false` when a newer call replaced it.
  - `useRecordingPlayer(blob, semitones)` → `{ playing, time, length, speed, loop, faster, round, shifting, error, toggle, seek, setSpeed, setLoop, setFaster }`
  - `<RecordingPlayer player loops onLoopsChange>`; `loops` left out hides named loops
  - `<SemitoneStepper value onChange disabled>` exported from the same file

- [ ] **Step 1: Write failing tests** with a fake `media` element and a fake `shift` whose promises the test resolves by hand:
  - `only the last of several fast key taps is loaded`: call `setSemitones(1)`, `(2)`, `(3)`, resolve in the order 3, 1, 2; results are `true, false, false` and `media.src` is the +3 file.
  - `keeps its place in the song when the key changes`: at song time 30, after `setSemitones(12)`, `media.currentTime` is 15, `time` is 30, `media.playbackRate` is 0.5 and `preservesPitch` is `true`.
  - `stays in the old key when a shift fails`: `shift` rejects; the promise rejects, `media.src` is unchanged and playback continues.
  - `going back to 0 uses the original file` without calling `shift`.
- [ ] **Step 2: Run** `npx vitest run src/lib/recordingEngine.test.js`. Expected: FAIL.
- [ ] **Step 3: Move the transport out of `PracticePanel`** into the engine, hook and component without changing behaviour, including: per-frame loop checks, a loop ending at the end of the file, the re-applied rate after a file swap, and revoked object URLs. The engine makes its own `new Audio()`.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Add the stepper to Practice.** `tune` gains `shift` (default 0) in the same `cv-practice-key-<songId>` entry. The stepper sets `{ match: false, shift }`, starting from the shift now heard. "Like the chart" sets `match: true`. When `!canShift(length)`, disable both and show "Changing key works up to 20 minutes." (or the iPad limit from Task 2).
- [ ] **Step 6: Check in the browser** on a dev-only page rendering `PracticePanel` with a fake song in G and a real file: load, match chart, change song key while playing, loop, speed up, save a loop, remove audio, reload. Delete the page afterwards.
- [ ] **Step 7: Run** lint, all tests and build, then commit `refactor: share one recording player and add a semitone stepper`.

### Task 5: Live engine (only if Live won Task 2)

**Files:**
- Modify: `src/lib/recordingEngine.js`, `src/lib/recordingEngine.test.js`, `package.json`, `vercel.json`, `src/lib/csp.test.js`
- Delete: `shiftRecording` and tests that only cover it. Keep `encodeWav`.

**Interfaces:** `createRecordingEngine` keeps its shape; `shift` and `media` give way to an injectable `createNode`.

- [ ] **Step 1: Change the tests** to a fake node: `setSemitones(3)` while playing schedules `{ semitones: 3 }` and never reloads audio; time stays continuous; `destroy()` stops the node and drops its buffers. In `csp.test.js`: `script-src` contains `'wasm-unsafe-eval'` and neither `'unsafe-eval'` nor `blob:`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `signalsmith-stretch` loaded on first play, setting `SignalsmithStretch.moduleUrl` to the module as a same-origin build asset (Vite `?url` import), so no blob script is needed. Resume the audio context inside the tap that starts playback, for iOS.
- [ ] **Step 4: Run all tests.** Then serve the production build with the `vercel.json` headers (a small scratchpad server that reads them from the file) and confirm that it plays in Chrome with no CSP errors.
- [ ] **Step 5: Owner checks on the iPad:** play, change key while playing, loop, lock and unlock the screen. Commit `feat: change key live while playing`.

### Task 6: Transpose page

**Files:**
- Create: `src/views/Transpose.jsx`, `src/components/song/KeyPicker.jsx`, `src/components/song/KeepWithSong.jsx`
- Modify: `src/App.jsx` (lazy route `/transpose`), `src/components/layout/AppShell.jsx` (`NAV_ITEMS`: `{ to: "/transpose", label: "Transpose", icon: AudioLines }`, last)
- Test: `src/lib/shift.test.js`

**Interfaces:**
- Consumes: Tasks 3 and 4; `decodeAudio`, `keysOfRecording`, `keyMove`; `useSongs`; `useAuth().isLoggedIn`.
- Produces: `keyChoices(): string[]` (12 major keys from C) and `keyLabel(key): string` in `shift.js`; `openRecording(file)` inside the view, reused by Task 9.

- [ ] **Step 1: Write failing tests:** `keyChoices()` has 12 different keys starting with `'C'`; `keyLabel('E')` is `'E (or C#m)'`; for every pair of choices, `shiftFor({ key: a, match: true }, b)` is between -5 and 6.
- [ ] **Step 2: Run, implement, run again.** Expected: FAIL, then PASS.
- [ ] **Step 3: Build the page** as sketched in the spec. "Listen to: Original | New key" switches between 0 and the chosen shift without losing it. No download button yet (stage 3). A file the browser can't decode shows "This browser can't read that file." and keeps the page usable.
- [ ] **Step 4: Recents.** Save on open; update `key` and `semitones` as they change; tapping one restores all three. If saving fails: "Loaded for now, but this device has no room to keep it."
- [ ] **Step 5: Keep with a song,** signed-in only: a `Modal` with song search, then `keepAudio`. When the song already has audio, ask "Replace the audio saved for <title>?". Afterwards set `cv-practice-key-<songId>` to `{ key, match: false, shift }` and link to the song.
- [ ] **Step 6: Check in the browser, signed out,** at phone, tablet and desktop widths, light, dark and stage: open a file, tap keys quickly, switch Original/New key, loop, reload, reopen from Recent. "Keep with a song" is absent.
- [ ] **Step 7: Run** lint, all tests and build, then commit `feat: Transpose page`.

### Task 7: YouTube inside songs

**Files:**
- Create: `src/lib/youtube.js`, `src/lib/youtube.test.js`, `src/components/song/YouTubePractice.jsx`
- Modify: `src/components/song/PracticePanel.jsx`, `vercel.json`, `src/lib/csp.test.js`

**Interfaces:**
- Produces: `youTubeId(url): string|null`; `youTubeErrorText(code): string`; `loadYouTubeApi(): Promise<YT>` (script added once, on first use); `<YouTubePractice videoId link>`.

- [ ] **Step 1: Write failing tests**

```js
const id = 'jNQXAC9IVRw'
for (const url of [
  `https://www.youtube.com/watch?v=${id}&list=RD123&t=30`, `https://youtu.be/${id}?si=abc`,
  `https://m.youtube.com/watch?v=${id}`, `https://music.youtube.com/watch?v=${id}`,
  `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`,
]) expect(youTubeId(url), url).toBe(id)
for (const url of [null, '', 'https://open.spotify.com/track/1', `https://notyoutube.com/watch?v=${id}`,
  'https://youtube.com/watch?v=short', 'https://youtube.com/@channel']) expect(youTubeId(url), String(url)).toBeNull()
expect(youTubeErrorText(100)).toBe('This video is private or was removed.')
expect(youTubeErrorText(101)).toBe("This video can't be played inside other sites.")
expect(youTubeErrorText(150)).toBe(youTubeErrorText(101))
expect(youTubeErrorText(5)).toBe("YouTube couldn't play this video here.")
```

  In `csp.test.js`: `script-src` contains `https://www.youtube.com`; `frame-src` is exactly `https://www.youtube-nocookie.com https://www.youtube.com`.
- [ ] **Step 2: Run, implement `youtube.js` and the headers, run again.** Expected: FAIL, then PASS.
- [ ] **Step 3: Build `YouTubePractice`** with host `https://www.youtube-nocookie.com`: speeds from `getAvailablePlaybackRates()`, A-B loop using `loopTarget`, and the line "To change its key, use saved audio." An error shows its text with a link to YouTube. Unmounting destroys the player.
- [ ] **Step 4: Add it to Practice.** Saved audio and a YouTube link: `Segmented` "Audio | Video", opening on Audio; only the chosen one is mounted. Only a link: the video. Offline: the plain link. Other links stay as today.
- [ ] **Step 5: Serve the production build with the `vercel.json` headers** (as a scratchpad server, not repo code) and confirm in Chrome: plays, slows, loops, no CSP errors, and nothing from YouTube loads until Practice opens.
- [ ] **Step 6: Commit** `feat: play YouTube references inside songs`.

### Task 8: Mac helper

**Files:**
- Create: `helper/server.js`, `helper/server.test.js`, `helper/install.sh`, `helper/README.md`
- Modify: `package.json` (`"helper": "node helper/server.js"`)

**Interfaces:**
- Produces: `createHelper({ run, origins }): http.Server`; `run(id, { signal }): Promise<{ path, title, dir }>`; `classifyYtError(stderr): { code, hint }`; `ytDlpArgs(id, dir): string[]`
- `GET /health` → `{ ok, helper, ytDlp }`. `GET /audio?v=<id>` → `audio/mp4` with `X-Title` (URI-encoded, listed in `Access-Control-Expose-Headers`). Errors → `{ code, hint }`.

| Case | Status | Code |
|---|---|---|
| `Origin` missing or unknown, or `Host` not `127.0.0.1:47822` / `localhost:47822` | 403 | `FORBIDDEN` |
| id not matching `/^[\w-]{11}$/` | 400 | `BAD_ID` |
| a download is already running | 429 | `BUSY` |
| over 20 minutes or a live stream | 422 | `TOO_LONG` |
| `yt-dlp` not installed | 500 | `NO_YTDLP` |
| other `yt-dlp` failure | 502 | `BOT_CHECK`, `UNAVAILABLE`, `RATE_LIMIT`, `FORMAT`, `TIMEOUT`, `UNKNOWN` |

- [ ] **Step 1: Write failing tests** against a real server on a free port with a fake `run`: every row above, `run` not being called for 403 and 400; a good request returning the bytes, the title "Yes & Amen – 奇异恩典" intact and the temp folder gone; `closing the request stops the download` (abort the client; `signal.aborted` becomes true and the folder is gone); `OPTIONS` from an allowed origin answering 204 with `Access-Control-Allow-Private-Network: true`. For `ytDlpArgs`: contains `--ignore-config`, `--no-playlist`, `bestaudio[ext=m4a]`, no `--cookies`, and the URL last. Port the `classifyYtError` cases from `transposeme/server/server_units.test.cjs`, and assert that no hint matches `/cookie|proxy|desktop/i`.
- [ ] **Step 2: Run** `npx vitest run helper`. Expected: FAIL.
- [ ] **Step 3: Implement.** Allowed origins: `https://chordvault-ten.vercel.app`, `http://localhost:5173`. Find `yt-dlp` in `/opt/homebrew/bin`, `/usr/local/bin`, then PATH. Give it a PATH with `/opt/homebrew/bin` and this Node's folder, since login items start with almost none, plus the working server's `--js-runtimes node --remote-components ejs:github`. Time out at 120 seconds. A filtered video exits 0 with no file: treat that as `TOO_LONG`. When the version date is over 30 days old, failure hints end with "Update it with: brew upgrade yt-dlp".
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Try it for real:** `npm run helper`, then `curl -H 'Origin: http://localhost:5173' 'http://127.0.0.1:47822/audio?v=jNQXAC9IVRw' -o <scratchpad>/t.m4a`. Expected: a playable file of about 19 seconds, and 403 without the header.
- [ ] **Step 6: Write `install.sh`** (a LaunchAgent, `com.chordvault.youtube-helper`, with `--uninstall`) and a one-page README. The owner runs the script; do not run it for them.
- [ ] **Step 7: Commit** `feat: YouTube helper for the owner's Mac`.

### Task 9: Get audio in the app

**Files:**
- Create: `src/lib/youtubeHelper.js`, `src/lib/youtubeHelper.test.js`, `src/components/song/GetYouTubeAudio.jsx`
- Modify: `src/views/Profile.jsx`, `src/views/Transpose.jsx`, `src/components/song/PracticePanel.jsx`, `vercel.json`, `src/lib/csp.test.js`

**Interfaces:**
- Consumes: Tasks 3, 6, 7 and 8.
- Produces: `HELPER_URL = 'http://127.0.0.1:47822'`; `useHelperEnabled(): [boolean, set]` (`cv-youtube-helper`); `fetchYouTubeAudio(id, { signal, fetch? }): Promise<File>` (named `<title>.m4a`); `<GetYouTubeAudio videoId onFile>`, with a link field when `videoId` is absent.

- [ ] **Step 1: Write failing tests** with a fake `fetch`: title decoded into the file name, with `/` replaced; a helper error rejects with its `hint`; a refused connection rejects with "The YouTube helper isn't running, or Chrome was not allowed to reach it. Start it with: npm run helper"; `connect-src` contains `http://127.0.0.1:47822`.
- [ ] **Step 2: Run, implement, run again.** Expected: FAIL, then PASS.
- [ ] **Step 3: Profile switch,** inside the `isSuperuser` part: "This computer has the YouTube helper", with one line saying what it is.
- [ ] **Step 4: Show `GetYouTubeAudio` only when the switch is on:** on `/transpose` it goes to `openRecording`; in Practice, for a YouTube reference, it goes through `keepAudio` and then the same path as choosing a file, so the key is worked out afresh. Show progress and Cancel.
- [ ] **Step 5: Check in Chrome on the Mac:** fetch from `/transpose`; decline and then allow Chrome's prompt; stop the helper and read the message. With the switch off, the Network panel shows no request to `127.0.0.1`.
- [ ] **Step 6: Commit** `feat: get YouTube audio through the Mac helper`.

### Task 10: Finish

- [ ] **Step 1:** Update `README.md` and `APP_DESCRIPTION.md` with the Transpose page, YouTube in songs and the helper.
- [ ] **Step 2:** Run lint, tests and build. Expected: clean, with all 493 earlier tests passing except any removed on purpose in Task 5.
- [ ] **Step 3:** Commit `docs: Transpose page and YouTube helper`, then ask the owner before pushing, since a push deploys.
- [ ] **Step 4: After deploy, the owner checks signed in:** audio saved before the update still plays in its song; Practice on the iPad; "Get audio" from the live site on the Mac.
