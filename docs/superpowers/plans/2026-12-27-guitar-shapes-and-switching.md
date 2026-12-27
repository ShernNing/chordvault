# Guitar shapes and switching: implementation plan

> **For agentic workers:** use superpowers:executing-plans.

**Goal:** thirdless and other useful shapes everywhere, with section and chord switching that keeps chords connected.
**Architecture:** pure builders and checks in `src/lib/voicings`; `worship.js` solves a section around fixed picks;
one hook owns the choices for a song; the chart, panels and stage view render them.
**Spec:** `docs/superpowers/specs/2026-12-27-guitar-shapes-and-switching-design.md`

## Global constraints

- Work on `main`, commit locally, never push without the user's yes. PDF export invariants in `CLAUDE.md` hold.
- Reach at most 105 mm (wide shapes 80 mm), at most 4 fingers, frets 1 to 15.
- Filled button = on, outlined = off. No em dashes in interface text.

## Review focus

- A saved pick whose slot now holds another chord is ignored, not shown.
- Saved picks from older versions and `plan` survive "Save key" (`shiftStore`).
- Songs with no section headings still get controls.
- The same section written twice changes together.
- Favourites saved under the old numbered ids still show.

## Tasks

- [ ] **1 Shapes.** Create `playability.js` (`reachMm(frets)`, `fingersNeeded(frets)`, `isPlayable(frets, maxMm=105)`) and
  `families.js` (`openFifths(chord, tonic)`, `wideTriads`, `octaves`, `lowTriads`, `lowFifths`, each `[{ frets, colour }]`).
  Add style `open` to `worship.js`, `playStyles.js`, `egSuggest.js`. Tests: `families.test.js`.
- [ ] **2 Page.** Rebuild `catalog.js` for 12 major, 12 minor and 12 diminished roots, grouped by family. Create `shapeCheck.js`
  (`checkShape`, `checkAll`), used by `scripts/verify-voicings.mjs` and `shapeCheck.test.js`. Favourites match without the counter.
- [ ] **3 Flow.** `voiceSong`/`voiceContent` take `plan` and `picks`; add `sectionSets` and `shapeOptions`. Create `songShapes.js`
  (`readShapes`, `writeShapes`, `mergeStores`, `pickShape`, `setSection`, `movedChords`). Tests: `songShapes.test.js`.
- [ ] **4 Chart.** Create `useSongShapes.js`, `ShapeChooser.jsx`, `SectionShapes.jsx`. Wire `SongRenderer`, `SongView`,
  `SongVoicingsPanel`. Remove `VoicingDrawer.jsx`.
- [ ] **5 Electric and stage.** `PlayStyleGuide` and `suggestPart` read the saved choices; Electric entries get the chooser.
- [ ] **6 Verify.** Lint, tests, build, print lab, and the real song page at 375, 820 and 1280 px in light, dark and stage.
