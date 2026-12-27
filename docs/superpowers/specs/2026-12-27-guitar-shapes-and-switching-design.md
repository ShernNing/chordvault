# Guitar shapes and easy switching: design

**Status:** approved by the user on 2026-12-27.

## Why

The user, a worship guitarist, found that `x x 5 7 8 x` (G, D, G) never appears for G. Songs reject it because
the engine requires a 3rd in every full shape. On the Guitar shapes page it is 31st of 32 and named "G5". They
want this style everywhere, every shape rechecked, other useful shapes added, and an easy way to switch shapes
in a song while the chords still flow. They called this the quintessential point of the app.

## Shapes

- **Open fifths** (new play style `open`): root-5th-octave and 5th-root-5th on A-D-G, D-G-B and G-B-e.
  Stands in for major, minor, 7th, 6th and slash chords, and is named "G5 for G". The caption says there is no
  3rd (and no 7th when one is written). Written sus and add9 chords keep their colour note. On the 1 and 4 of
  the key, root-5th-9th is also allowed. Never used for diminished, augmented or altered-5th chords: those fall
  back to full shapes.
- **High fifths** (play style `high`): open fifths on G-B-e only (`x x x 7 8 10`, `x x x 7 10 10`). Beside a
  hand-picked shape on other strings, the chords around it may leave the top strings to stay close.
- **Best mix** (play style `best`): Ringing, full and open fifth shapes on the top and middle strings, scored
  together. Verses lean to close shapes, choruses to wide ones on the middle strings, bridges may go up. A set
  is scored round the whole loop, so the way back to the first chord counts. Every shape holds its chord's root,
  and two chords in a row never share a shape. Stretch and finger count add cost.
- **Wide shapes:** triads spread over more than an octave with one string skipped (`x x 5 7 x 7`). At most 80 mm.
- **Octaves:** `x x 5 x 8 x` and the same on A-G and G-e.
- **Low triads:** A-D-G triads (`x 5 5 4 x x`).
- **Low rhythm** gains 5th-root-5th shapes, so the hand can stay on the same strings.
- Wide, octave and low triad shapes are offered in the chooser and on the page. They are never picked automatically.
- "Full chords" still chooses shapes with the 3rd by itself.

## Playability

A shape passes when its frets span at most 105 mm on a 648 mm scale, it needs at most four fingers (a barre is
one), pitches rise across the strings and there are no open strings. One checker covers the page and the song engine.

## Switching

- **Section:** a strip under each section heading: play style for that section, and arrows through complete sets
  ("Set 2 of 4, frets 5 to 12"). Changing it replaces hand picks in that section. Undo brings them back.
- **Chord:** tapping a shape opens a chooser with the chords before and after, smoothest first, then by family.
  It applies to every same chord in the section, or only that one.
- **Re-fit:** hand-picked shapes are fixed. The rest of the section is solved around them and leans toward staying
  put. The chooser says which chords moved, with Undo.
- The chart, "Shapes by section", the stage view and suggested electric parts use the same choices.
- **Saving:** editors save to the song (`songs.inline_voicings`, no database change: section choices go under a
  `plan` key). Everyone else's choices are kept on their device.

## Keep

Existing saved picks and favourites. PDF export invariants. The automatic picks of Ambient, Ringing and Full chords,
apart from dropping Ambient stretches over 105 mm.

## Approaches considered

1. Allow missing 3rds in every style: smallest change, but "Full chords" would stop being the chords as written.
2. A separate style plus a chooser across all families, with fixed picks and re-fitting (chosen).
3. Hand-written chord charts per key: full control, but drifts and cannot follow a song.
