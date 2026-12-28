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
  in a rearranged song each get their own. Jumps glide for half a second at most
  (`src/lib/glide.js`), and any touch, wheel or key stops them; they are instant while
  auto-scrolling. The list can be resized or folded away, kept on this device.
  The song page has the same list; there the page itself scrolls, so it sticks below the top bar.
- **The electric panel's width** (tablet and up) is dragged with `PanelResizer` and kept on
  this device. The chart always keeps 320px.
- **Columns** (`StageColumns`, `src/lib/stageColumns.js`), two or three, go a section at a
  time: its lines run down the first, then down the next, and the next section starts below,
  so reading only ever moves down. A section too long for the screen is cut, between lines,
  into screenfuls with the rest kept out of sight. Heights are measured, not estimated, since
  shapes make them vary a lot. The pedal goes to the first section not wholly shown;
  auto-scroll holds still until then too. A new layout keeps the same line at the top of the
  screen. Two are offered from 600px of chart, three where each still gets 256px, or more
  with bigger text (`columnsThatFit`); the choice is kept on this device. The song page's
  columns follow the same order, with long sections cut every few lines (`FlowColumns`).
- **Where reading goes** from the foot of a column to the top of the next is a faint line in
  the gap (`ColumnTurns`).
- **One column** is centered as a block, as wide as its longest line. Lines are never centered
  themselves: chords have to stay above their words.
- **One player for the whole set**, so the next song can start without a new tap on an iPad.
  Changing song while one plays carries on; so does the end of a song if that is turned on.
- **Notes** is the play style shared with the song page. Sections can be restyled here,
  kept on this device. Single chords are changed on the song page.
- **Rearranged songs** show suggested shapes only: hand-picked ones are filed by line
  number, which no longer matches.

## Limits

- Recordings live on each device, as on the song page. A YouTube video can be shown when
  there is no recording, but YouTube cannot change its key.
