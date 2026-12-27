# Going through a setlist with recordings

**Why:** a player wants to work through a whole set, hearing each song in the key the
setlist says, with the notes they play on screen, and get to the next song in one tap.

**Approach:** extend the Perform screen rather than add a second one. "Practice" on the
setlist opens the same screen with the recordings showing, and does not count songs as played.

## Rules

- **One key.** `slotDisplay` (`src/lib/setlistKey.js`) is the only place an entry's key is
  worked out. The chart, shapes, electric part and recording all take it from there. A
  capo moves the shapes only, never the sound.
- **The recording follows the setlist.** `useSongAudio(..., { follow: true })` ignores the
  move chosen on the song page. The recording's own key is still heard or corrected once
  and shared with the song page.
- **Trying a key** moves everything together for this visit. It reaches the setlist only
  through "Save to the setlist".
- **One player for the whole set**, so the next song can start without a new tap on an iPad.
  Changing song while one plays carries on; so does the end of a song if that is turned on.
- **Notes** is the play style shared with the song page. Sections can be restyled here,
  kept on this device. Single chords are changed on the song page.
- **Rearranged songs** show suggested shapes only: hand-picked ones are filed by line
  number, which no longer matches.

## Limits

- Recordings live on each device, as on the song page. A YouTube video can be shown when
  there is no recording, but YouTube cannot change its key.
