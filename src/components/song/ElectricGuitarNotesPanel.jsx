import { useMemo, useRef, useState } from "react";
import {
  X,
  Plus,
  Trash2,
  Edit3,
  Check,
  Guitar,
  Archive,
  ArchiveRestore,
  Music2,
  RotateCcw,
  Wand2,
  FileDown,
  SlidersHorizontal,
} from "lucide-react";
import FretboardDiagram from "../voicings/FretboardDiagram";
import { EntryBody, LickTabStrip, PlayLineButton, ToneNote } from "./EgEntryView";
import LeadLineFinder from "./LeadLineFinder";
import ShapeChooser from "../voicings/ShapeChooser";
import { shapeOptions } from "../../lib/voicings/switching";
import { mergeStores, readShapes } from "../../lib/voicings/songShapes";
import { fretKey } from "../../lib/voicings/worship";
import { formatFrets } from "../../lib/voicings/notes";
import { changeShape, likelyStyle, sectionChords, writtenChord } from "../../lib/egShapes";
import { useOwnShapes } from "../../lib/useOwnShapes";
import { transposeKey, transposeParsedContent } from "../../lib/transposition";
import {
  STRING_LABELS,
  displayEntry,
  draftFromEntry,
  entryType,
  notesToText,
  parseLickText,
  toStoredEntry,
} from "../../lib/egLicks";
import {
  TONE_TAGS,
  UNSECTIONED,
  canEditPart,
  partSections,
  partSemitones,
  removeEntry,
  restoreEntry,
  setSectionNote,
  songSectionNames,
  strandedEntries,
  upsertEntry,
} from "../../lib/egParts";
import { pickPart } from "../../lib/egTab";
import { SUGGEST_PLANS, suggestPart } from "../../lib/egSuggest";
import { useEgParts } from "../../lib/egHooks";
import { usePlayStyle } from "../../lib/usePlayStyle";
import { useLocalStorage } from "../../lib/hooks";
import { getSongMeter } from "../../lib/meter";
import { useAuth } from "../../lib/AuthContext";
import { useToast } from "../../lib/toast";
import { Button, Input } from "../ui";
import { useDialogA11y } from "../../lib/useDialogA11y";

// Entries are stored in the key they were written in and are never rewritten;
// partSemitones() is what moves them on screen (see lib/egLicks, lib/egParts).

const GRID_FRETS = 22; // fret rows 1..22; taller than viewport → scrolls
const SECTION_PRESETS = [
  "Intro",
  "Verse 1",
  "Verse 2",
  "Pre-Chorus",
  "Chorus",
  "Bridge",
  "Solo",
  "Outro",
];
// String row order in fretboard grid: high e on top, low E on bottom (standard tab notation)
const STRING_DISPLAY_ORDER = [5, 4, 3, 2, 1, 0];
const FRET_MARKER_SINGLE = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const FRET_MARKER_DOUBLE = new Set([12]);
const TOTAL_FRETS = 24; // 0 (open) + 1..23
const MIGRATION = "supabase/migrations/20261225000000_eg_parts.sql";

const emptyDraft = (type, section = "") =>
  type === "lick"
    ? { id: "new", type, notes: [], label: "", section, lickText: "" }
    : { id: "new", type, chord: "", frets: Array(6).fill(null), label: "", section };

/**
 * Electric guitar parts for a song: switch, add, edit, suggest, archive.
 * Anyone signed in can add their own part; see canEditPart for editing.
 */
export default function ElectricGuitarNotesPanel({
  song,
  semitones = 0,
  displayKey = null,
  onClose,
}) {
  const { userId, canEditSong } = useAuth();
  const toast = useToast();
  const eg = useEgParts(song);
  const [play] = usePlayStyle();
  const plans = [...SUGGEST_PLANS].sort(
    (a, b) => (b.id === play.style) - (a.id === play.style),
  );
  const { parts, allParts, status } = eg;
  const legacy = status === "legacy";
  const access = { userId, canEditSong: canEditSong(song) };

  const [myPart, setMyPart] = useLocalStorage("cv-eg-my-part", "EG 1");
  const [partId, setPartId] = useState(null);
  const part = parts.find((p) => p.id === partId) || pickPart(parts, myPart);
  const editable = canEditPart(part, access);
  const shift = part ? partSemitones(song, part, semitones) : 0;
  // Key the stored entries are written in (for spelling chords on the way back).
  const storedKey = song.original_key
    ? transposeKey(song.original_key, semitones - shift)
    : null;

  // New parts are written in the key the chart is stored in.
  const storedSongKey = song.original_key || null;

  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toneSection, setToneSection] = useState(null);
  const [shaping, setShaping] = useState(null); // { id, section } while choosing a shape
  const [undoShapes, setUndoShapes] = useState(null); // stored entries before the last change
  const [fitRest, setFitRest] = useState(null); // null: on for suggested parts
  const [suggesting, setSuggesting] = useState(false);
  const [finding, setFinding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [renaming, setRenaming] = useState(null);

  const songSections = useMemo(
    () => songSectionNames(song.parsed_content),
    [song.parsed_content],
  );
  const sectionChoices = songSections.length ? songSections : SECTION_PRESETS;
  const groups = useMemo(
    () => partSections(part, song.parsed_content),
    [part, song.parsed_content],
  );
  const [ownShapes] = useOwnShapes(song.id);
  const chordsIn = useMemo(
    () =>
      sectionChords(
        semitones
          ? transposeParsedContent(song.parsed_content || [], semitones, displayKey)
          : song.parsed_content,
      ),
    [song.parsed_content, semitones, displayKey],
  );
  const archived = allParts.filter((p) => p.archived_at);
  const stranded = useMemo(
    () => (status === "ready" ? strandedEntries(song, allParts) : []),
    [status, song, allParts],
  );

  // Resizable panel width (desktop). Persisted across sessions.
  const [panelW, setPanelW] = useLocalStorage("cv-eg-panel-w", 460);
  const width = Math.min(Math.max(Number(panelW) || 460, 380), 1000);
  const onResizeDown = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const move = (ev) => {
      const dx = startX - ev.clientX; // drag left → wider
      const maxW = Math.min(window.innerWidth - 32, 1000);
      setPanelW(Math.min(Math.max(startW + dx, 380), maxW));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Run a save; on failure say so and return false (callers keep the editor open).
  const attempt = async (fn, done) => {
    if (saving) return false;
    setSaving(true);
    try {
      await fn();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      console.error("Electric guitar save failed:", e);
      toast.error(`Not saved: ${e?.message || e}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const leaveDraft = () =>
    !draft || window.confirm("Discard the lick or chord you're editing?");
  const close = () => leaveDraft() && onClose();
  const dialogRef = useDialogA11y({ onClose: close });

  const selectPart = (p) => {
    if (p.id === part?.id || !leaveDraft()) return;
    setDraft(null);
    setToneSection(null);
    setPartId(p.id);
    setMyPart(p.name);
  };

  const addPart = (fields, message) =>
    attempt(async () => {
      const created = await eg.createPart(fields);
      setPartId(created.id);
      setMyPart(created.name);
      setSuggesting(false);
    }, message);

  const addSuggested = (plan) => {
    const built = plan.roles.map((role) =>
      suggestPart(song.parsed_content, role, {
        key: storedSongKey,
        bpm: song.bpm,
        meter: getSongMeter(song),
        // Shapes already chosen for this style go into the part too.
        ...readShapes(mergeStores(song.inline_voicings, ownShapes), role, 0),
      }),
    );
    if (!built.some((p) => p.entries.length)) {
      toast.error("No chords in this song to build a part from");
      return;
    }
    attempt(async () => {
      let first = null;
      for (const content of built) {
        const created = await eg.createPart({ ...content, source: "suggested" });
        first ??= created;
      }
      setPartId(first.id);
      setMyPart(first.name);
      setSuggesting(false);
    }, built.length > 1 ? "Two parts added" : "Part added");
  };

  const saveEntry = async (keepAdding = false) => {
    if (!draft || !part) return;
    const original = part.entries.find((e) => e.id === draft.id) || null;
    const entry = toStoredEntry(draft, original, shift, storedKey);
    if (!entry) return;
    // A chord written by hand stays put when its neighbours are re-fitted.
    if (entryType(entry) === "chord" && fretKey(entry.frets) !== fretKey(original?.frets)) entry.picked = true;
    const ok = await attempt(() =>
      eg.mutatePart(part.id, (p) => upsertEntry(p, entry)),
    );
    // Reopen a fresh draft of the same type and section, so a run of chords in
    // one part can be added back-to-back.
    if (ok) setDraft(keepAdding ? emptyDraft(entryType(draft), entry.section) : null);
  };

  // Everything the shape chooser needs for the entry being changed, as shown.
  const shapingView = () => {
    const group = shaping && groups.find((g) => g.section === shaping.section);
    if (!group) return null;
    const entries = group.entries
      .map((e) => displayEntry(e, shift, displayKey))
      .filter((e) => entryType(e) === "chord");
    const at = entries.findIndex((e) => e.id === shaping.id);
    if (at < 0) return null;
    const section = group.section === UNSECTIONED ? "" : group.section;
    const chords = chordsIn.get(section.toLowerCase()) || [];
    return {
      entries,
      section,
      chords,
      entry: entries[at],
      before: entries[at - 1] || null,
      after: entries[at + 1] || null,
      style: likelyStyle(entries, chords, displayKey, play.style),
    };
  };
  const view = shapingView();
  const fit = fitRest ?? part?.source === "suggested";

  const pickEntryShape = async (shape) => {
    const changed = changeShape(view.entries, view.entry.id, shape, {
      chords: view.chords,
      style: view.style,
      key: displayKey,
      section: view.section,
      fit,
    });
    const stored = new Map(part.entries.map((e) => [e.id, e]));
    const next = changed.map((e) =>
      toStoredEntry({ ...e, _displayKey: displayKey }, { ...stored.get(e.id), ...(e.picked && { picked: true }) }, shift, storedKey),
    );
    const before = changed.map((e) => stored.get(e.id));
    const ok = await attempt(() =>
      eg.mutatePart(part.id, (p) => ({
        entries: p.entries.map((e) => next.find((n) => n.id === e.id) || e),
      })),
    );
    if (ok)
      setUndoShapes({
        partId: part.id,
        entries: before,
        moved: changed.filter((e) => e.id !== view.entry.id && fretKey(e.frets) !== fretKey(view.entries.find((v) => v.id === e.id).frets)).map((e) => e.chord),
      });
  };

  const undoShape = async () => {
    const ok = await attempt(() =>
      eg.mutatePart(undoShapes.partId, (p) => ({
        entries: p.entries.map((e) => undoShapes.entries.find((n) => n.id === e.id) || e),
      })),
    );
    if (ok) setUndoShapes(null);
  };
  const openShapes = (id, section) => {
    if (!leaveDraft()) return;
    setDraft(null);
    setUndoShapes(null);
    setShaping({ id, section });
  };

  // The line arrives in the key on screen; toStoredEntry notes that key with it.
  const addLead = async ({ notes, times, heard, section }, where) => {
    const target = where === "part" ? part : null;
    const entry = toStoredEntry(
      { type: "lick", lickText: notesToText(notes), times, heard, section, label: "", lead: true },
      null,
      target ? shift : semitones,
    );
    if (!entry) return;
    const done = `Lead line added to ${section}`;
    if (target) {
      if (await attempt(() => eg.mutatePart(target.id, (p) => upsertEntry(p, entry)), done))
        setFinding(false);
    } else if (await addPart({ entries: [entry] }, done)) setFinding(false);
  };

  const exportPart = async () => {
    try {
      const { exportEgPartsPdf } = await import("../../lib/egPdf");
      exportEgPartsPdf(
        [{ song, part, semitones, displayKey }],
        `${song.title}-${part.name}`,
      );
    } catch (e) {
      console.error("Part export failed:", e);
      toast.error("Could not export this part");
    }
  };

  const editor = draft && (
    <EntryEditor
      key={draft.id}
      draft={draft}
      setDraft={setDraft}
      sections={sectionChoices}
      songKey={displayKey}
      style={play.style}
      prev={draft.id === "new" ? lastChordIn(groups, draft.section, shift, displayKey) : null}
      saving={saving}
      onSave={() => saveEntry()}
      onSaveAndAdd={() => saveEntry(true)}
      onCancel={() => setDraft(null)}
    />
  );

  return (
    <>
      <div
        className='fixed inset-0 z-[45] bg-black/40 no-print'
        onClick={close}
        aria-hidden='true'
      />
      <aside
        ref={dialogRef}
        role='dialog'
        aria-modal='true'
        aria-labelledby='eg-notes-panel-title'
        style={{ width, maxWidth: "100vw" }}
        className='fixed top-0 right-0 bottom-0 z-50 w-full sm:w-auto bg-[var(--color-bg)] border-l border-[var(--color-border)] shadow-2xl no-print flex flex-col'
      >
        {/* Resize handle (desktop), drag left edge to widen */}
        <div
          onPointerDown={onResizeDown}
          className='hidden sm:block absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-ew-resize z-20 group'
          title='Drag to resize'
        >
          <div className='absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent group-hover:bg-[var(--color-accent)] transition-colors' />
        </div>

        <header className='flex items-center justify-between gap-3 px-4 h-12 border-b border-[var(--color-border)] shrink-0'>
          <div className='flex items-center gap-2 min-w-0'>
            <Guitar size={16} className='text-[var(--color-ink-soft)] shrink-0' />
            <span
              id='eg-notes-panel-title'
              className='font-display text-base text-[var(--color-ink)] truncate'
            >
              Electric guitar parts
            </span>
          </div>
          <div className='flex items-center gap-1'>
            {part && (
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={exportPart}
                title='Export this part as PDF'
                aria-label='Export this part as PDF'
              >
                <FileDown size={14} />
              </Button>
            )}
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={close}
              aria-label='Close'
            >
              <X size={16} />
            </Button>
          </div>
        </header>

        {/* Part switcher */}
        <div className='flex flex-wrap items-center gap-1 px-3 py-2 border-b border-[var(--color-border)] shrink-0'>
          {parts.map((p) => (
            <Button
              key={p.id}
              variant={p.id === part?.id ? "primary" : "secondary"}
              size='sm'
              aria-pressed={p.id === part?.id}
              onClick={() => selectPart(p)}
            >
              {p.name}
            </Button>
          ))}
          {status === "ready" && userId && (
            <>
              <Button
                variant='ghost'
                size='sm'
                disabled={saving}
                onClick={() => leaveDraft() && (setDraft(null), addPart())}
              >
                <Plus size={13} /> Part
              </Button>
              <Button
                variant='ghost'
                size='sm'
                aria-expanded={suggesting}
                onClick={() => {
                  setSuggesting((v) => !v);
                  setFinding(false);
                }}
              >
                <Wand2 size={13} /> Suggest
              </Button>
              <Button
                variant='ghost'
                size='sm'
                aria-expanded={finding}
                onClick={() => {
                  setFinding((v) => !v);
                  setSuggesting(false);
                }}
              >
                <Music2 size={13} /> Lead line
              </Button>
            </>
          )}
        </div>

        <div className='flex-1 overflow-y-auto p-3 space-y-3'>
          {legacy && (
            <Notice>
              Multiple parts, tone notes and restoring removed licks need a
              database update: run <code>{MIGRATION}</code> in Supabase. It
              copies your licks and leaves the originals in place.
            </Notice>
          )}
          {status === "error" && (
            <Notice>
              Could not load parts: {eg.error}{" "}
              <button className='underline' onClick={eg.reload}>
                Try again
              </button>
            </Notice>
          )}
          {stranded.length > 0 && userId && (
            <Notice>
              {stranded.length} saved{" "}
              {stranded.length === 1 ? "entry" : "entries"} came from an older
              copy of the app and {stranded.length === 1 ? "isn't" : "aren't"}{" "}
              in any part yet.{" "}
              <button
                className='underline'
                disabled={saving}
                onClick={() =>
                  addPart(
                    { entries: stranded, source: "imported" },
                    "Added as a new part",
                  )
                }
              >
                Add as a new part
              </button>
            </Notice>
          )}

          {finding && (
            <LeadLineFinder
              songId={song.id}
              songKey={displayKey}
              sections={songSections}
              partName={editable ? part?.name : null}
              bpm={song.bpm}
              saving={saving}
              onAdd={addLead}
              onClose={() => setFinding(false)}
            />
          )}

          {suggesting && (
            <div className='p-2 border border-[var(--color-border)] rounded space-y-1'>
              <p className='text-xs text-[var(--color-ink-soft)]'>
                Worked out from this song's chords, sections and tempo. It
                won't match the recording, and your other parts stay as they
                are.
              </p>
              {plans.map((s) => (
                <button
                  key={s.id}
                  disabled={saving}
                  onClick={() => leaveDraft() && (setDraft(null), addSuggested(s))}
                  className='block w-full text-left px-2 py-1.5 rounded hover:bg-[var(--color-bg-warm)] disabled:opacity-50'
                >
                  <span className='text-sm text-[var(--color-ink)]'>
                    {s.label}
                    {s.id === play.style && (
                      <span className='text-[var(--color-ink-soft)]'> · your play style</span>
                    )}
                  </span>
                  <span className='block text-xs text-[var(--color-ink-muted)]'>{s.hint}</span>
                </button>
              ))}
            </div>
          )}

          {part && (
            <PartHeading
              key={part.id}
              part={part}
              editable={editable && !legacy}
              renaming={renaming}
              setRenaming={setRenaming}
              onRename={async (name) => {
                if (await attempt(() => eg.mutatePart(part.id, () => ({ name })))) {
                  setMyPart(name);
                  setRenaming(null);
                }
              }}
              onArchive={() =>
                leaveDraft() &&
                attempt(async () => {
                  await eg.mutatePart(part.id, () => ({
                    archived_at: new Date().toISOString(),
                  }));
                  setDraft(null);
                  setPartId(null);
                }, `${part.name} archived. Restore it below.`)
              }
            />
          )}

          {status === "loading" && (
            <p className='text-xs text-[var(--color-ink-muted)] text-center py-8'>
              Loading parts…
            </p>
          )}
          {!part && status === "ready" && (
            <p className='text-xs text-[var(--color-ink-muted)] text-center py-8'>
              No electric parts yet. Press Suggest for a starting point, or
              + Part to write your own.
            </p>
          )}
          {part && groups.length === 0 && !draft && (
            <p className='text-xs text-[var(--color-ink-muted)] text-center py-6'>
              {part.name} is empty.
              {editable ? " Add a chord shape or a lick." : ""}
            </p>
          )}

          {groups.map(({ section, entries, note }) => (
            <section key={section} className='space-y-1.5'>
              <div className='flex items-center justify-between gap-2 px-1'>
                <h3 className='text-[11px] font-bold uppercase tracking-wider text-[var(--color-accent-text)]'>
                  {section === UNSECTIONED ? "No section" : section}
                </h3>
                {editable && !legacy && section !== UNSECTIONED && (
                  <button
                    onClick={() =>
                      setToneSection((s) => (s === section ? null : section))
                    }
                    aria-expanded={toneSection === section}
                    className='flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  >
                    <SlidersHorizontal size={11} /> Tone
                  </button>
                )}
              </div>
              {toneSection === section ? (
                <ToneEditor
                  note={note}
                  saving={saving}
                  onCancel={() => setToneSection(null)}
                  onSave={async (next) => {
                    const ok = await attempt(() =>
                      eg.mutatePart(part.id, (p) => setSectionNote(p, section, next)),
                    );
                    if (ok) setToneSection(null);
                  }}
                />
              ) : (
                <ToneNote note={note} />
              )}
              {entries.map((entry) =>
                draft?.id === entry.id ? (
                  editor
                ) : (
                  <EntryCard
                    key={entry.id}
                    entry={displayEntry(entry, shift, displayKey)}
                    bpm={song.bpm}
                    onShape={
                      editable && entryType(entry) === "chord"
                        ? () => openShapes(entry.id, section)
                        : null
                    }
                    onEdit={
                      editable
                        ? () =>
                            leaveDraft() &&
                            setDraft(draftFromEntry(entry, shift, displayKey))
                        : null
                    }
                    // The old single list has nowhere to keep a removed lick,
                    // so removing waits for the database update.
                    onRemove={
                      editable && !legacy
                        ? () =>
                            attempt(
                              () => eg.mutatePart(part.id, (p) => removeEntry(p, entry.id)),
                              "Removed. Restore it at the bottom of the part.",
                            )
                        : null
                    }
                  />
                ),
              )}
            </section>
          ))}

          {draft?.id === "new" && editor}

          {editable && !legacy && !draft && (
            <AddTone
              sections={sectionChoices.filter(
                (s) => !groups.some((g) => g.section.toLowerCase() === s.toLowerCase()),
              )}
              saving={saving}
              onSave={(section, next) =>
                attempt(() =>
                  eg.mutatePart(part.id, (p) => setSectionNote(p, section, next)),
                )
              }
            />
          )}

          {part?.removed_entries?.length > 0 && (
            <Fold
              open={showRemoved}
              onToggle={() => setShowRemoved((v) => !v)}
              label={`Removed from ${part.name} (${part.removed_entries.length})`}
            >
              {part.removed_entries.map((entry) => (
                <div key={entry.id} className='opacity-80'>
                  <EntryCard
                    entry={displayEntry(entry, shift, displayKey)}
                    bpm={song.bpm}
                    onRestore={
                      editable
                        ? () =>
                            attempt(
                              () => eg.mutatePart(part.id, (p) => restoreEntry(p, entry.id)),
                              "Restored",
                            )
                        : null
                    }
                  />
                </div>
              ))}
            </Fold>
          )}

          {archived.length > 0 && (
            <Fold
              open={showArchived}
              onToggle={() => setShowArchived((v) => !v)}
              label={`Archived parts (${archived.length})`}
            >
              {archived.map((p) => (
                <div
                  key={p.id}
                  className='flex items-center justify-between gap-2 px-2 py-1 text-sm text-[var(--color-ink-soft)]'
                >
                  <span className='truncate'>
                    {p.name} · {p.entries.length}{" "}
                    {p.entries.length === 1 ? "entry" : "entries"}
                  </span>
                  {canEditPart(p, access) && (
                    <Button
                      variant='ghost'
                      size='sm'
                      disabled={saving}
                      onClick={() =>
                        attempt(async () => {
                          await eg.mutatePart(p.id, () => ({ archived_at: null }));
                          setPartId(p.id);
                        }, `${p.name} restored`)
                      }
                    >
                      <ArchiveRestore size={13} /> Restore
                    </Button>
                  )}
                </div>
              ))}
            </Fold>
          )}
        </div>

        <footer className='border-t border-[var(--color-border)] px-3 py-2 shrink-0 space-y-1'>
          {part && editable && draft?.id !== "new" && (
            <div className='flex gap-1'>
              {["chord", "lick"].map((type) => (
                <Button
                  key={type}
                  variant='primary'
                  size='sm'
                  onClick={() => leaveDraft() && setDraft(emptyDraft(type))}
                  className='flex-1'
                >
                  <Plus size={13} /> {type === "chord" ? "Chord" : "Lick / Run"}
                </Button>
              ))}
            </div>
          )}
          {part && !editable && (
            <p className='text-[11px] text-[var(--color-ink-muted)] text-center'>
              {userId
                ? "Someone else's part. Add your own with + Part."
                : "Sign in to add your own part."}
            </p>
          )}
          {semitones !== 0 && (
            <p className='text-[11px] text-[var(--color-ink-muted)] text-center'>
              Shown in {displayKey || "the transposed key"}. Saved licks aren't changed.
            </p>
          )}
        </footer>
      </aside>
      {view && (
        <ShapeChooser
          key={view.entry.id}
          chord={writtenChord(view.entry.chord, view.chords)}
          where={view.section}
          songKey={displayKey}
          style={view.style}
          current={{ name: view.entry.chord, frets: view.entry.frets }}
          before={neighbour(view.before, () => setShaping({ ...shaping, id: view.before.id }))}
          after={neighbour(view.after, () => setShaping({ ...shaping, id: view.after.id }))}
          note={undoShapes?.moved.length ? `Moved to stay close: ${undoShapes.moved.join(", ")}` : ""}
          onUndo={undoShapes ? undoShape : null}
          onPick={pickEntryShape}
          onClose={() => setShaping(null)}
        >
          {view.entries.length > 1 && (
            <label className='flex items-center gap-2 text-xs text-[var(--color-ink-soft)]'>
              <input
                type='checkbox'
                checked={fit}
                onChange={(e) => setFitRest(e.target.checked)}
                className='w-4 h-4 accent-[var(--color-ink)]'
              />
              Move the other chords in this section to stay close
            </label>
          )}
        </ShapeChooser>
      )}
    </>
  );
}

const neighbour = (entry, onGo) => entry && { name: entry.chord, frets: entry.frets, onGo };

/** Shape of the last chord in a section, so a new one can follow on from it. */
function lastChordIn(groups, section, shift, displayKey) {
  const group = groups.find((g) => g.section.toLowerCase() === (section || "").trim().toLowerCase());
  const last = group?.entries.filter((e) => entryType(e) === "chord").pop();
  return last ? displayEntry(last, shift, displayKey).frets : null;
}

function Notice({ children }) {
  return (
    <div className='text-xs text-[var(--color-ink-soft)] p-2 rounded border border-[var(--color-border)] bg-[var(--color-accent-soft)] break-words'>
      {children}
    </div>
  );
}

function Fold({ open, onToggle, label, children }) {
  return (
    <div className='border-t border-[var(--color-border)] pt-2 space-y-1.5'>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className='text-xs text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
      >
        {open ? "▾" : "▸"} {label}
      </button>
      {open && children}
    </div>
  );
}

function PartHeading({ part, editable, renaming, setRenaming, onRename, onArchive }) {
  return (
    <div className='space-y-1'>
      {part.source === "suggested" && (
        <p className='text-xs text-[var(--color-ink-soft)]'>
          Suggested from the chords, not the recorded part.
        </p>
      )}
      {editable &&
        (renaming != null ? (
          <form
            className='flex gap-1'
            onSubmit={(e) => {
              e.preventDefault();
              const name = renaming.trim().slice(0, 60);
              if (name) onRename(name);
            }}
          >
            <Input
              value={renaming}
              onChange={(e) => setRenaming(e.target.value)}
              aria-label='Part name'
              maxLength={60}
              className='h-7 text-xs'
              autoFocus
            />
            <Button variant='primary' size='sm' type='submit'>
              Save
            </Button>
            <Button variant='ghost' size='sm' type='button' onClick={() => setRenaming(null)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div className='flex gap-1'>
            <Button variant='ghost' size='sm' onClick={() => setRenaming(part.name)}>
              <Edit3 size={12} /> Rename
            </Button>
            <Button variant='ghost' size='sm' onClick={onArchive}>
              <Archive size={12} /> Archive
            </Button>
          </div>
        ))}
    </div>
  );
}

function ToneEditor({ note, saving, onSave, onCancel }) {
  const [tags, setTags] = useState(note?.tags || []);
  const [text, setText] = useState(note?.text || "");
  return (
    <div className='p-2 border border-[var(--color-accent)] rounded space-y-2'>
      <div className='flex flex-wrap gap-1'>
        {TONE_TAGS.map((t) => {
          const on = tags.includes(t);
          return (
            <button
              key={t}
              type='button'
              aria-pressed={on}
              onClick={() =>
                setTags(on ? tags.filter((x) => x !== t) : [...tags, t])
              }
              className={`text-xs px-2 py-1 rounded-full border ${
                on
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                  : "border-[var(--color-border)] text-[var(--color-ink-soft)]"
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>
      <Input
        placeholder='e.g. capo 2, dotted eighth, build into bar 3'
        aria-label='Tone note'
        value={text}
        onChange={(e) => setText(e.target.value)}
        className='h-7 text-xs'
      />
      <div className='flex justify-end gap-1'>
        <Button variant='ghost' size='sm' onClick={onCancel}>
          Cancel
        </Button>
        <Button variant='primary' size='sm' loading={saving} onClick={() => onSave({ tags, text })}>
          <Check size={12} /> Save
        </Button>
      </div>
    </div>
  );
}

// Tone note for a section that has no licks yet ("Verse 1: sit out").
function AddTone({ sections, saving, onSave }) {
  const [section, setSection] = useState("");
  if (!sections.length) return null;
  return (
    <div className='space-y-1.5'>
      <select
        value={section}
        onChange={(e) => setSection(e.target.value)}
        aria-label='Add a tone note to a section'
        className='h-7 px-2 text-xs border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
      >
        <option value=''>+ Tone note for a section…</option>
        {sections.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {section && (
        <ToneEditor
          key={section}
          saving={saving}
          onCancel={() => setSection("")}
          onSave={async (note) => {
            if (await onSave(section, note)) setSection("");
          }}
        />
      )}
    </div>
  );
}

// ─── Entry card display ───────────────────────────────────────────────────

function EntryCard({ entry, bpm = null, onShape = null, onEdit, onRemove, onRestore }) {
  const type = entryType(entry);
  return (
    <article className='p-2 border border-[var(--color-border)] rounded bg-[var(--color-bg-warm)]'>
      <div className='flex items-start justify-between gap-2 mb-1'>
        <div className='flex items-center gap-1.5 min-w-0'>
          <span className='text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-[var(--color-bg)] text-[var(--color-ink-soft)]'>
            {entry.lead ? "lead line" : type}
          </span>
          {type === "lick" && <PlayLineButton entry={entry} bpm={bpm} size='xs' />}
          {type === "chord" && (
            <span className='font-mono text-sm font-bold text-[var(--color-ink)] truncate'>
              {entry.chord}
            </span>
          )}
        </div>
        <div className='flex items-center gap-0.5 shrink-0'>
          {onRestore && (
            <button
              onClick={onRestore}
              className='flex items-center gap-1 text-xs px-1.5 py-0.5 rounded hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
            >
              <RotateCcw size={12} /> Restore
            </button>
          )}
          {onShape && (
            <button
              type='button'
              onClick={onShape}
              aria-label={`Change the shape for ${entry.chord}`}
              className='text-xs px-1.5 py-0.5 rounded hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            >
              Change shape
            </button>
          )}
          {onEdit && (
            <button
              onClick={onEdit}
              className='p-1 rounded hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
              title='Edit'
              aria-label='Edit'
            >
              <Edit3 size={12} />
            </button>
          )}
          {onRemove && (
            <button
              onClick={onRemove}
              className='p-1 rounded hover:bg-[var(--color-bg)] text-red-500'
              title='Remove (you can restore it)'
              aria-label='Remove'
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      <EntryBody entry={entry} />
    </article>
  );
}

// ─── Editor, branches on draft.type ──────────────────────────────────────

function EntryEditor({
  draft,
  setDraft,
  sections,
  songKey = null,
  style = null,
  prev = null,
  saving,
  onSave,
  onSaveAndAdd,
  onCancel,
}) {
  const type = entryType(draft);
  const isNew = draft.id === "new";
  const saveDisabled =
    type === "chord"
      ? !draft.chord?.trim()
      : parseLickText(draft.lickText || "").length === 0;
  return (
    <article className='p-2 border border-[var(--color-accent)] rounded bg-[var(--color-bg-warm)] space-y-2'>
      <div className='flex items-center gap-1'>
        <span className='text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--color-accent)] text-white'>
          {type === "lick" ? "Lick / Run" : "Chord"}
        </span>
      </div>

      {type === "chord" ? (
        <ChordEditor draft={draft} setDraft={setDraft} songKey={songKey} style={style} prev={prev} />
      ) : (
        <LickEditor draft={draft} setDraft={setDraft} />
      )}

      {type === "lick" && (
        <label className='flex items-center gap-2 text-xs text-[var(--color-ink-soft)]'>
          <input
            type='checkbox'
            checked={!!draft.lead}
            onChange={(e) => setDraft({ ...draft, lead: e.target.checked })}
            className='w-4 h-4 accent-[var(--color-ink)]'
          />
          Show on the chart, under its section
        </label>
      )}

      <div>
        <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide block mb-1'>
          Section
        </span>
        <input
          type='text'
          list='cv-section-presets'
          placeholder='e.g. Verse 1, Chorus'
          value={draft.section || ""}
          onChange={(e) => setDraft({ ...draft, section: e.target.value })}
          className='w-full h-7 px-2 text-xs border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)]'
        />
        <datalist id='cv-section-presets'>
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>

      <Input
        placeholder='Notes (optional), extra detail'
        value={draft.label || ""}
        onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        className='h-7 text-xs'
      />

      <div className='flex justify-end gap-1'>
        <Button variant='ghost' size='sm' onClick={onCancel}>
          Cancel
        </Button>
        {isNew && onSaveAndAdd && (
          <Button
            variant='ghost'
            size='sm'
            onClick={onSaveAndAdd}
            disabled={saveDisabled || saving}
            title='Save and start another'
          >
            <Plus size={12} /> Save &amp; add
          </Button>
        )}
        <Button
          variant='primary'
          size='sm'
          onClick={onSave}
          disabled={saveDisabled}
          loading={saving}
        >
          <Check size={12} /> Save
        </Button>
      </div>
    </article>
  );
}

// ─── Chord editor: click-grid + catalog picker ────────────────────────────

function ChordEditor({ draft, setDraft, songKey, style, prev }) {
  const suggestions = useMemo(() => {
    const ch = draft.chord?.trim();
    if (!ch) return [];
    const seen = new Set();
    const { best, groups } = shapeOptions(ch, { style, key: songKey, prev });
    return [...best, ...groups.flatMap((g) => g.items.slice(0, 4))]
      .filter((s) => !seen.has(fretKey(s.frets)) && seen.add(fretKey(s.frets)));
  }, [draft.chord, style, songKey, prev]);

  const setFret = (stringIdx, val) => {
    const next = [...draft.frets];
    next[stringIdx] = val;
    setDraft({ ...draft, frets: next });
  };

  return (
    <>
      <Input
        placeholder='Chord (e.g. Am7, F#m, D/F#)'
        value={draft.chord || ""}
        onChange={(e) => setDraft({ ...draft, chord: e.target.value })}
        className='h-8 text-sm'
        autoFocus
      />

      <VoicingGrid frets={draft.frets} onSetFret={setFret} />

      {suggestions.length > 0 && (
        <div>
          <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide block mb-1'>
            Or pick a shape
          </span>
          <div className='flex gap-1 overflow-x-auto pb-1'>
            {suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => setDraft({ ...draft, frets: s.frets.slice() })}
                className='shrink-0 border border-[var(--color-border)] rounded hover:border-[var(--color-accent)] p-1 bg-[var(--color-bg)]'
                aria-label={`Use ${s.name}, ${formatFrets(s.frets)}`}
              >
                <FretboardDiagram
                  frets={s.frets}
                  width={70}
                  responsive={false}
                />
                <span className='block text-[10px] text-[var(--color-ink-soft)]'>{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {draft.chord?.trim() && draft.frets.some((f) => f != null) && (
        <div className='flex justify-center pt-1 border-t border-[var(--color-border)]'>
          <FretboardDiagram
            frets={draft.frets}
            width={130}
            highlightRoot
            chordName={draft.chord.trim()}
          />
        </div>
      )}
    </>
  );
}

// ─── Click-grid voicing builder ───────────────────────────────────────────

function VoicingGrid({ frets, onSetFret }) {
  const cellH = 18;
  const labelW = 18;
  const cellBase =
    "border border-[var(--color-border)] rounded flex items-center justify-center cursor-pointer transition-colors text-[10px] font-mono select-none";
  const activeCell =
    "bg-[var(--color-ink)] text-white border-[var(--color-ink)]";
  const idleCell =
    "bg-[var(--color-bg)] hover:bg-[var(--color-bg-warm)] text-[var(--color-ink-soft)]";
  const markerFret = (f) =>
    FRET_MARKER_SINGLE.has(f) || FRET_MARKER_DOUBLE.has(f);

  const Cell = ({ stringIdx, value, label, isMarker }) => {
    const active = frets[stringIdx] === value;
    return (
      <button
        type='button'
        onClick={() => onSetFret(stringIdx, active ? null : value)}
        className={`${cellBase} ${active ? activeCell : idleCell} w-full relative`}
        style={{ height: cellH }}
      >
        {isMarker && !active && (
          <span
            className='absolute rounded-full bg-[var(--color-ink-soft)] opacity-15 pointer-events-none'
            style={{ width: 5, height: 5 }}
          />
        )}
        <span className={active ? "" : "opacity-60"}>{label}</span>
      </button>
    );
  };

  const RowLabel = ({ children, bold }) => (
    <div
      style={{ width: labelW, height: cellH }}
      className={`flex items-center justify-center text-[10px] font-mono text-[var(--color-ink-muted)] ${bold ? "font-bold text-[var(--color-ink-soft)]" : ""}`}
    >
      {children}
    </div>
  );

  const StringRow = ({ value, displayLabel, isMarker }) => (
    <>
      <RowLabel>{displayLabel}</RowLabel>
      {STRING_LABELS.map((_, i) => (
        <Cell
          key={`${value}-${i}`}
          stringIdx={i}
          value={value}
          label={
            frets[i] === value
              ? value == null
                ? "×"
                : value === 0
                  ? "O"
                  : value
              : value == null
                ? "×"
                : value === 0
                  ? "O"
                  : ""
          }
          isMarker={isMarker}
        />
      ))}
    </>
  );

  const colStyle = {
    gridTemplateColumns: `${labelW}px repeat(6, minmax(0, 1fr))`,
  };

  return (
    <div>
      <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide block mb-1'>
        Build voicing, click cell to set fret per string · scroll for higher
        frets
      </span>
      {/* Fixed header + mute/open rows (always visible) */}
      <div className='grid gap-0.5' style={colStyle}>
        {/* header: blank + string labels */}
        <RowLabel />
        {STRING_LABELS.map((label, i) => (
          <div
            key={`hdr-${i}`}
            className='text-center text-[10px] font-mono font-bold text-[var(--color-ink-soft)]'
            style={{ height: cellH, lineHeight: `${cellH}px` }}
          >
            {label}
          </div>
        ))}
        {/* mute row */}
        <StringRow value={null} displayLabel='×' />
        {/* open row */}
        <StringRow value={0} displayLabel='0' />
      </div>
      {/* Scrollable fret rows 1..GRID_FRETS */}
      <div
        className='overflow-y-auto mt-0.5'
        style={{ maxHeight: cellH * 12 + 22 }}
      >
        <div className='grid gap-0.5' style={colStyle}>
          {Array.from({ length: GRID_FRETS }, (_, fIdx) => {
            const f = fIdx + 1;
            return (
              <StringRow
                key={`fr-${f}`}
                value={f}
                displayLabel={f}
                isMarker={markerFret(f)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Lick editor & tab strip ──────────────────────────────────────────────

// Parse free-text lick: letters E/A/D/G/B/e set current string. Numbers add notes.
// "G 4 6 8 9 B 5 7" → string G frets 4,6,8,9 then string B frets 5,7.
// Pair form "G:4". Slide "5/7" (up) or "7\5" (down). Bend "5b2" or "5b" (full=2).
function LickEditor({ draft, setDraft }) {
  const notes = useMemo(
    () => parseLickText(draft.lickText || ""),
    [draft.lickText],
  );

  const updateNotes = (newNotes) => {
    setDraft({ ...draft, lickText: notesToText(newNotes) });
  };
  const addNote = (string, fret) => updateNotes([...notes, { string, fret }]);
  const addSlide = (string, fret, slideTo) =>
    updateNotes([...notes, { string, fret, slideTo }]);
  const addBend = (string, fret, bend) =>
    updateNotes([...notes, { string, fret, bend }]);
  const updateNote = (idx, patch) => {
    const next = notes.map((n, i) => {
      if (i !== idx) return n;
      const merged = { ...n, ...patch };
      if (merged.slideTo != null && merged.slideTo === merged.fret)
        delete merged.slideTo;
      return merged;
    });
    updateNotes(next);
  };
  const removeAt = (idx) => updateNotes(notes.filter((_, i) => i !== idx));
  const undoLast = () => updateNotes(notes.slice(0, -1));
  const clearLick = () => setDraft({ ...draft, lickText: "" });

  return (
    <>
      <FretboardClickGrid
        notes={notes}
        onAdd={addNote}
        onAddSlide={addSlide}
        onAddBend={addBend}
        onUpdateNote={updateNote}
        onRemoveAt={removeAt}
        onUndo={undoLast}
      />

      <div>
        <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide block mb-1'>
          Or type, letter sets string, numbers = frets. Slide: <code>5/7</code>{" "}
          or <code>7\5</code>. Bend: <code>5b</code> (full) or <code>5b1</code>{" "}
          (half)
        </span>
        <textarea
          value={draft.lickText || ""}
          onChange={(e) => setDraft({ ...draft, lickText: e.target.value })}
          placeholder='G 4 6 8 9 B 5 7 10'
          className='w-full h-14 px-2 py-1 text-sm font-mono border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)] resize-y'
        />
        {(draft.lickText || "").length > 0 && (
          <button
            type='button'
            onClick={clearLick}
            className='text-[10px] text-[var(--color-ink-muted)] hover:text-red-500 mt-1'
          >
            Clear all
          </button>
        )}
      </div>

      {notes.length > 0 && (
        <div className='pt-1 border-t border-[var(--color-border)]'>
          <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide block mb-1'>
            Preview ({notes.length} note{notes.length === 1 ? "" : "s"})
          </span>
          <LickTabStrip notes={notes} />
        </div>
      )}
    </>
  );
}

// ─── Scrollable fretboard click grid ──────────────────────────────────────
// Frets 0..23 across, 6 strings (high e top → low E bottom).
// Click cell = append note to sequence. Hover existing cell → × to remove last occurrence.
// Undo button removes most recent in sequence.

const HEADER_H = 20;
const DRAG_PX_THRESHOLD = 6;

function SlideHandle({
  noteIdx,
  n,
  cxOf,
  cyOf,
  cellW,
  labelW,
  gridRef,
  onUpdate,
}) {
  const draggingRef = useRef(false);
  const [hover, setHover] = useState(false);

  function clientToFret(clientX) {
    const r = gridRef.current?.getBoundingClientRect();
    if (!r) return null;
    const x = clientX - r.left - labelW;
    return Math.max(0, Math.min(TOTAL_FRETS - 1, Math.floor(x / cellW)));
  }

  return (
    <circle
      cx={cxOf(n.slideTo)}
      cy={cyOf(n.string)}
      r={hover ? 8 : 6}
      fill='var(--color-accent)'
      stroke='white'
      strokeWidth={1.5}
      style={{ cursor: "ew-resize", pointerEvents: "auto" }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        draggingRef.current = true;
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        const f = clientToFret(e.clientX);
        if (f != null && f !== n.slideTo) onUpdate(noteIdx, { slideTo: f });
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
    >
      <title>Drag to change slide endpoint</title>
    </circle>
  );
}

function FretboardClickGrid({
  notes,
  onAdd,
  onAddSlide,
  onAddBend,
  onUpdateNote,
  onRemoveAt,
  onUndo,
}) {
  const cellW = 36;
  const cellH = 28;
  const labelW = 22;
  const gridRef = useRef(null);
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null); // { start:{stringIdx,fret,rowIdx}, current:{...}, kind:'slide'|'bend'|null }

  const occurrencesAt = useMemo(() => {
    const m = new Map();
    notes.forEach((n, idx) => {
      const k = `${n.string}-${n.fret}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(idx);
    });
    return m;
  }, [notes]);

  const removeLastAt = (s, f) => {
    for (let i = notes.length - 1; i >= 0; i--) {
      if (notes[i].string === s && notes[i].fret === f) {
        onRemoveAt(i);
        return;
      }
    }
  };

  function cellFromPointer(clientX, clientY) {
    const el = gridRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = clientX - r.left - labelW;
    const y = clientY - r.top - HEADER_H;
    const fret = Math.floor(x / cellW);
    const rowIdx = Math.floor(y / cellH);
    if (fret < 0 || fret >= TOTAL_FRETS || rowIdx < 0 || rowIdx > 5)
      return null;
    return {
      stringIdx: STRING_DISPLAY_ORDER[rowIdx],
      fret,
      rowIdx,
      clientX,
      clientY,
    };
  }

  function classifyDrag(start, current) {
    const dxPx = current.clientX - start.clientX;
    const dyPx = current.clientY - start.clientY;
    if (
      Math.abs(dxPx) < DRAG_PX_THRESHOLD &&
      Math.abs(dyPx) < DRAG_PX_THRESHOLD
    )
      return { kind: null };
    const dFret = current.fret - start.fret;
    const dRow = current.rowIdx - start.rowIdx;
    // Bend: vertical-dominant upward drag on same start fret
    if (dyPx < -DRAG_PX_THRESHOLD && Math.abs(dyPx) > Math.abs(dxPx)) {
      const semi = Math.min(Math.max(-dRow, 1), 3);
      return { kind: "bend", semitones: semi };
    }
    // Slide: horizontal drag on same string
    if (dFret !== 0 && dRow === 0) {
      return {
        kind: "slide",
        from: start.fret,
        to: current.fret,
        stringIdx: start.stringIdx,
      };
    }
    return { kind: null };
  }

  function handlePointerDown(e) {
    if (e.button !== 0) return;
    if (e.target.closest("[data-no-drag]")) return;
    const cell = cellFromPointer(e.clientX, e.clientY);
    if (!cell) return;
    e.preventDefault();
    dragRef.current = { start: cell, current: cell };
    setDrag({ start: cell, current: cell, kind: null });
    try {
      gridRef.current.setPointerCapture(e.pointerId);
    } catch {}
  }

  function handlePointerMove(e) {
    if (!dragRef.current) return;
    const cell = cellFromPointer(e.clientX, e.clientY) || {
      stringIdx: dragRef.current.start.stringIdx,
      fret: dragRef.current.start.fret,
      rowIdx: dragRef.current.start.rowIdx,
      clientX: e.clientX,
      clientY: e.clientY,
    };
    dragRef.current.current = cell;
    setDrag({
      ...dragRef.current,
      kind: classifyDrag(dragRef.current.start, cell).kind,
    });
  }

  function handlePointerUp(e) {
    if (!dragRef.current) return;
    const { start, current } = dragRef.current;
    const cls = classifyDrag(start, current);
    if (cls.kind === "slide") {
      onAddSlide(cls.stringIdx, cls.from, cls.to);
    } else if (cls.kind === "bend") {
      onAddBend(start.stringIdx, start.fret, cls.semitones);
    } else {
      onAdd(start.stringIdx, start.fret);
    }
    dragRef.current = null;
    setDrag(null);
    try {
      gridRef.current.releasePointerCapture(e.pointerId);
    } catch {}
  }

  function handlePointerCancel() {
    dragRef.current = null;
    setDrag(null);
  }

  // Overlay positions
  const overlayW = TOTAL_FRETS * cellW;
  const overlayH = 6 * cellH;
  const cxOf = (fret) => fret * cellW + cellW / 2;
  const cyOf = (stringIdx) => {
    const row = STRING_DISPLAY_ORDER.indexOf(stringIdx);
    return row * cellH + cellH / 2;
  };

  return (
    <div className='space-y-1'>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-[10px] text-[var(--color-ink-muted)] uppercase tracking-wide leading-tight'>
          Click = note · drag horizontal = slide · drag up = bend · drag
          endpoint to adjust
        </span>
        <button
          type='button'
          onClick={onUndo}
          disabled={notes.length === 0}
          className='text-[10px] px-2 py-0.5 rounded border border-[var(--color-border)] hover:bg-[var(--color-bg-warm)] disabled:opacity-40 disabled:cursor-not-allowed shrink-0'
        >
          Undo last
        </button>
      </div>

      <div
        className='overflow-x-auto border border-[var(--color-border)] rounded bg-[var(--color-bg)]'
        style={{ maxWidth: "100%" }}
      >
        <div
          ref={gridRef}
          style={{
            width: "max-content",
            position: "relative",
            touchAction: "none",
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          {/* Fret number header row */}
          <div className='flex' style={{ height: HEADER_H }}>
            <div style={{ width: labelW }} />
            {Array.from({ length: TOTAL_FRETS }, (_, f) => {
              const isMarker =
                f === 0 ||
                FRET_MARKER_SINGLE.has(f) ||
                FRET_MARKER_DOUBLE.has(f);
              return (
                <div
                  key={f}
                  style={{ width: cellW, lineHeight: `${HEADER_H}px` }}
                  className='text-center text-[11px] font-mono text-[var(--color-ink-muted)]'
                >
                  {isMarker ? (f === 12 ? "12" : f) : ""}
                </div>
              );
            })}
          </div>

          {/* 6 string rows, high e to low E */}
          {STRING_DISPLAY_ORDER.map((stringIdx, rowIdx) => {
            const isFirstRow = rowIdx === 0;
            const isLastRow = rowIdx === 5;
            return (
              <div
                key={stringIdx}
                className='flex items-center'
                style={{ height: cellH }}
              >
                <div
                  style={{ width: labelW }}
                  className='text-center text-[12px] font-mono font-bold text-[var(--color-ink-soft)]'
                >
                  {STRING_LABELS[stringIdx]}
                </div>
                {Array.from({ length: TOTAL_FRETS }, (_, f) => {
                  const occIdxs = occurrencesAt.get(`${stringIdx}-${f}`) || [];
                  const occNotes = occIdxs.map((i) => notes[i]);
                  return (
                    <FretCell
                      key={f}
                      width={cellW}
                      height={cellH}
                      fret={f}
                      stringIdx={stringIdx}
                      isMiddleRow={rowIdx === 2 || rowIdx === 3}
                      occurrences={occIdxs}
                      occNotes={occNotes}
                      isTopBorder={isFirstRow}
                      isBottomBorder={isLastRow}
                      onRemove={() => removeLastAt(stringIdx, f)}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Decoration overlay: slides + bends */}
          <svg
            style={{
              position: "absolute",
              top: HEADER_H,
              left: labelW,
              width: overlayW,
              height: overlayH,
              pointerEvents: "none",
            }}
          >
            <defs>
              <marker
                id='cv-arrow'
                viewBox='0 0 10 10'
                refX='9'
                refY='5'
                markerWidth='6'
                markerHeight='6'
                orient='auto-start-reverse'
              >
                <path d='M0,0 L10,5 L0,10 z' fill='var(--color-accent)' />
              </marker>
            </defs>
            {notes.map((n, idx) => {
              const x1 = cxOf(n.fret);
              const y = cyOf(n.string);
              if (n.slideTo != null) {
                const x2 = cxOf(n.slideTo);
                return (
                  <g key={`sl-${idx}`}>
                    <line
                      x1={x1}
                      y1={y}
                      x2={x2}
                      y2={y}
                      stroke='var(--color-accent)'
                      strokeWidth={2}
                      strokeLinecap='round'
                      markerEnd='url(#cv-arrow)'
                      opacity={0.85}
                    />
                    <SlideHandle
                      noteIdx={idx}
                      n={n}
                      cxOf={cxOf}
                      cyOf={cyOf}
                      cellW={cellW}
                      labelW={labelW}
                      gridRef={gridRef}
                      onUpdate={onUpdateNote}
                    />
                  </g>
                );
              }
              if (n.bend != null) {
                const bx = x1;
                const by = y;
                const top = by - cellH * 0.7;
                const label =
                  n.bend === 1
                    ? "½"
                    : n.bend === 2
                      ? "full"
                      : n.bend === 3
                        ? "1½"
                        : `${n.bend}`;
                return (
                  <g key={`bn-${idx}`} opacity={0.9}>
                    <path
                      d={`M ${bx} ${by} Q ${bx + 10} ${(by + top) / 2} ${bx + 14} ${top}`}
                      fill='none'
                      stroke='var(--color-accent)'
                      strokeWidth={2}
                      strokeLinecap='round'
                      markerEnd='url(#cv-arrow)'
                    />
                    <text
                      x={bx + 16}
                      y={top + 3}
                      fontSize={9}
                      fontFamily='ui-monospace, monospace'
                      fontWeight='700'
                      fill='var(--color-accent)'
                    >
                      {label}
                    </text>
                  </g>
                );
              }
              return null;
            })}
            {/* Live drag preview */}
            {drag && drag.kind === "slide" && (
              <line
                x1={cxOf(drag.start.fret)}
                y1={cyOf(drag.start.stringIdx)}
                x2={cxOf(drag.current.fret)}
                y2={cyOf(drag.start.stringIdx)}
                stroke='var(--color-accent)'
                strokeWidth={2}
                strokeDasharray='3 2'
                opacity={0.6}
              />
            )}
            {drag && drag.kind === "bend" && (
              <line
                x1={cxOf(drag.start.fret)}
                y1={cyOf(drag.start.stringIdx)}
                x2={cxOf(drag.start.fret)}
                y2={cyOf(drag.start.stringIdx) - cellH * 0.7}
                stroke='var(--color-accent)'
                strokeWidth={2}
                strokeDasharray='3 2'
                opacity={0.6}
              />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}

function FretCell({
  width,
  height,
  fret,
  _stringIdx,
  isMiddleRow,
  occurrences,
  occNotes,
  isTopBorder,
  _isBottomBorder,
  onRemove,
}) {
  const [hover, setHover] = useState(false);
  const hasNote = occurrences.length > 0;
  const isOpenCol = fret === 0;
  const isNut = fret === 0;
  const isMarkerFret =
    !isOpenCol &&
    (FRET_MARKER_SINGLE.has(fret) || FRET_MARKER_DOUBLE.has(fret));

  // 1-based sequence numbers shown to user
  const seqLabels = occurrences.map((i) => i + 1);
  const seqText =
    seqLabels.length > 2
      ? `${seqLabels[0]}+${seqLabels.length - 1}`
      : seqLabels.join(",");
  const anySlide = occNotes?.some((n) => n?.slideTo != null);
  const anyBend = occNotes?.some((n) => n?.bend != null);

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width,
        height,
        borderRight: isNut
          ? "3px solid var(--color-ink)"
          : "1px solid var(--color-border)",
        borderTop: isTopBorder ? "1px solid var(--color-border)" : "none",
        borderBottom: "1px solid var(--color-border)",
        borderLeft: fret === 0 ? "1px solid var(--color-border)" : "none",
        background: hover && !hasNote ? "var(--color-bg-warm)" : "transparent",
      }}
      className='relative cursor-pointer select-none flex items-center justify-center'
    >
      {/* Fret marker dot, show in middle rows only, behind notes */}
      {isMarkerFret && isMiddleRow && !hasNote && (
        <span
          className='absolute rounded-full bg-[var(--color-ink-soft)] opacity-20 pointer-events-none'
          style={{ width: 6, height: 6 }}
        />
      )}

      {hasNote && (
        <span
          className={`text-white text-[11px] font-mono font-bold rounded-full px-1.5 leading-none flex items-center justify-center ${anyBend ? "ring-1 ring-amber-300" : ""}`}
          style={{
            minWidth: 20,
            height: 20,
            background: "var(--color-accent)",
          }}
          title={anySlide ? "slide" : anyBend ? "bend" : ""}
        >
          {seqText}
        </span>
      )}

      {hasNote && hover && (
        <button
          type='button'
          data-no-drag
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className='absolute -top-1.5 -right-1.5 bg-red-500 hover:bg-red-600 text-white rounded-full text-[11px] leading-none flex items-center justify-center shadow z-10'
          style={{ width: 16, height: 16 }}
          title='Remove last note at this fret'
        >
          ×
        </button>
      )}
    </div>
  );
}
