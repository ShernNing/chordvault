# Going through a setlist with recordings

**Why:** a player wants to work through a whole set, hearing each song in the key the
setlist says, with the notes they play on screen, and get to the next song in one tap.

**Approach:** extend the Perform screen rather than add a second one. "Practice" on the
setlist opens the same screen with the recordings showing, and does not count songs as played.

## Rules

- **One key by default.** `slotDisplay` (`src/lib/setlistKey.js`) is the only place an entry's key is
  worked out. The chart, shapes, electric part and recording all take it from there. A
  capo moves the shapes only, never the sound.
- **The recording follows the setlist.** `useSongAudio(..., { follow: true })` ignores the
  move chosen on the song page. The recording's own key is still heard or corrected once
  and shared with the song page.
- **Trying a key** moves everything together for this visit. It reaches the setlist only
  through "Save to the setlist".
- **A key for the recording alone** can be picked in the audio bar. It lasts for this visit,
  never touches the chart or the setlist, and is dropped when the chart's key changes.
- **Sections** are listed down the side (`SectionRail`), one per heading as drawn, so repeats
  in a rearranged song each get their own. Jumps are instant.
- **The electric panel's width** (tablet and up) is dragged with `PanelResizer` and kept on
  this device. The chart always keeps 320px.
- **Two columns** (`StageColumns`, `src/lib/stageColumns.js`) are read down the left, down the
  right, then on to the next full screen, so nobody scrolls back up past the whole song. A
  section stays whole if it fits in a column, else it carries on at the top of the next,
  between lines. Heights are measured, not estimated, since shapes make them vary a lot.
  Auto-scroll holds each screen for as long as it takes to read, then turns it; the pedal
  turns one screen a press. A new layout keeps the same line at the head of the screen.
  Offered where the chart is at least 600px wide; the choice is kept on this device.
- **One player for the whole set**, so the next song can start without a new tap on an iPad.
  Changing song while one plays carries on; so does the end of a song if that is turned on.
- **Notes** is the play style shared with the song page. Sections can be restyled here,
  kept on this device. Single chords are changed on the song page.
- **Rearranged songs** show suggested shapes only: hand-picked ones are filed by line
  number, which no longer matches.

## Limits

- Recordings live on each device, as on the song page. A YouTube video can be shown when
  there is no recording, but YouTube cannot change its key.
