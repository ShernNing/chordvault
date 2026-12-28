import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence, ease } from "../lib/motion";
import {
  GripVertical,
  Plus,
  X,
  FileDown,
  FileText,
  MoreHorizontal,
  Search,
  Edit3,
  Check,
  ChevronUp,
  ChevronDown,
  Music2,
  Eye,
  PlayCircle,
  Headphones,
  Clock,
  Share2,
  Link2,
  Guitar,
  ListOrdered,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  useSetlist,
  useSongs,
  getSongSeconds,
  setSongSeconds,
  formatDuration,
} from "../lib/hooks";
import {
  transposeKey,
  getCapoDisplay,
  ALL_KEYS,
  semitonesFromKeyToKey,
} from "../lib/transposition";
import { createSetlistShare, shareUrl } from "../lib/shares";
import { exportSetlistToPDF, createPrintContainer } from "../lib/pdf";
import { exportSetlistToDocx } from "../lib/docxExport";
import { PrintPage } from "../components/song/SongRenderer";
import { packPages } from "../lib/pdfPacking";
import { measureSetlistItems } from "../lib/printMeasure";
import { numberSlots } from "../lib/setlistSegments";
import { slotSongPath } from "../lib/slotLink";
import { BackLink } from "../lib/BackLink";
import { useHistoryOverlay } from "../lib/useHistoryOverlay";
import { Menu, MenuGroup, MenuItem } from "../components/ui/Menu";
import ArrangementEditor from "../components/song/ArrangementEditor";
import { arrangeSlot, packPlan, planText, unpackPlan } from "../lib/arrangement";
import { isMissingSchema } from "../lib/egOps";
import SetlistFullEditor from "../components/setlist/SetlistFullEditor";
import SetlistPerformer from "../components/setlist/SetlistPerformer";
import SetlistEgPanel from "../components/setlist/SetlistEgPanel";
import { useToast } from "../lib/toast";
import {
  Button,
  Input,
  Badge,
  EmptyState,
  ErrorState,
  Skeleton,
  Select,
} from "../components/ui";

export default function SetlistView() {
  const { id } = useParams();

  const {
    setlist,
    loading,
    error,
    reload,
    addSong,
    addDivider,
    removeSong,
    updateSlot,
    reorder,
    rename,
  } = useSetlist(id);
  const { songs: allSongs } = useSongs();

  const [searchQuery, setSearchQuery] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  // "perform" | "practice" | "preview"
  const { overlay, openOverlay, closeOverlay } = useHistoryOverlay();
  const [egPanelOpen, setEgPanelOpen] = useState(false);
  const [durations, setDurations] = useState({});
  const [sharing, setSharing] = useState(false);
  const [arrangingId, setArrangingId] = useState(null); // slot whose order is being edited
  const [shareLink, setShareLink] = useState("");
  const [selected, setSelected] = useState(() => new Set()); // multi-select slot ids
  const [activeId, setActiveId] = useState(null); // slot currently being dragged
  const [addingSongIds, setAddingSongIds] = useState(() => new Set()); // add-panel in-flight guard
  const toast = useToast();

  const toggleSelect = (slotId) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(slotId) ? next.delete(slotId) : next.add(slotId);
      return next;
    });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // Everything below (stage, exports, sharing, lengths) sees each song in this
  // setlist's own running order.
  const slots = useMemo(
    () => (setlist?.songs || []).map(arrangeSlot),
    [setlist?.songs],
  );

  // Seed per-song duration estimates (localStorage) so the setlist total reacts live.
  useEffect(() => {
    const next = {};
    for (const s of slots)
      if (s.song) next[s.song_id] = getSongSeconds(s.song_id, s.song);
    setDurations(next);
  }, [slots]);

  // Drop selection entries for slots that no longer exist (e.g. removed songs).
  useEffect(() => {
    const ids = new Set((setlist?.songs || []).map((s) => s.id));
    setSelected((prev) => {
      const next = new Set([...prev].filter((sid) => ids.has(sid)));
      return next.size === prev.size ? prev : next;
    });
  }, [setlist?.songs]);

  if (!id) return <ErrorState message='Invalid setlist ID' />;
  if (loading)
    return (
      <div className='max-w-5xl mx-auto space-y-4'>
        <Skeleton className='h-8 w-48' />
        <Skeleton className='h-64' />
      </div>
    );
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!setlist) return <ErrorState message='Setlist not found' />;

  const slotIds = slots.map((s) => s.id);
  // Per-segment song numbers (restart at 1 after each divider) for the list.
  const segmentNumbers = new Map();
  for (const e of numberSlots(slots))
    if (e.kind === "song") segmentNumbers.set(e.slot.id, e.songNumber);

  const totalSeconds = slots.reduce(
    (sum, s) =>
      s.song ? sum + (durations[s.song_id] ?? getSongSeconds(s.song_id, s.song)) : sum,
    0,
  );

  const handleDurationChange = (songId, seconds) => {
    setSongSeconds(songId, seconds);
    setDurations((d) => ({ ...d, [songId]: seconds }));
  };

  const handleShareSetlist = async () => {
    setSharing(true);
    try {
      const token = await createSetlistShare(setlist, slots);
      const url = shareUrl(token);
      setShareLink(url);
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        /* clipboard blocked */
      }
      toast.success("Share link copied to clipboard");
    } catch (e) {
      toast.error(e.message || "Could not create share link");
    } finally {
      setSharing(false);
    }
  };

  // Whether the current drag carries a multi-selection group.
  const isGroupDrag =
    activeId != null && selected.has(activeId) && selected.size > 1;

  const handleDragStart = (event) => setActiveId(event.active.id);

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const ids = slots.map((s) => s.id);
    // Move the whole selection only if the grabbed row is part of a >1 group;
    // otherwise it's a plain single-row move.
    const movingSet =
      selected.has(active.id) && selected.size > 1
        ? selected
        : new Set([active.id]);
    const newOrder = reorderWithSelection(ids, movingSet, active.id, over.id);
    setSelected(new Set()); // commit clears the selection
    try {
      await reorder(newOrder);
    } catch (e) {
      toast.error(`Couldn't save the new order: ${e?.message || e}`);
    }
  };

  // Every setlist mutation reports failure instead of rejecting unhandled.
  const guarded = async (fn, failMsg) => {
    try {
      await fn();
      return true;
    } catch (e) {
      toast.error(`${failMsg}: ${e?.message || e}`);
      return false;
    }
  };

  const handleAddDivider = () =>
    guarded(() => addDivider("New segment", false), "Couldn't add segment");
  const handleRemoveSlot = (slotId) =>
    guarded(() => removeSong(slotId), "Couldn't remove");
  const handleUpdateSlot = (slotId, updates) =>
    guarded(() => updateSlot(slotId, updates), "Couldn't save change");

  const arranging = slots.find((s) => s.id === arrangingId && s.fullSong);
  const handleArrange = async (_content, plan) => {
    try {
      await updateSlot(arranging.id, {
        arrangement: packPlan(arranging.fullSong.parsed_content, plan),
      });
      setArrangingId(null);
      toast.success("Order saved for this setlist");
    } catch (e) {
      toast.error(
        isMissingSchema(e)
          ? "Arranging a setlist needs a database update: run 20261227000000_meter_and_setlist_arrangement.sql in Supabase."
          : `Couldn't save the order: ${e?.message || e}`,
      );
    }
  };

  // In-flight guard: a double click must not insert the same song twice.
  const handleAddSong = async (song) => {
    if (addingSongIds.has(song.id)) return;
    setAddingSongIds((prev) => new Set(prev).add(song.id));
    try {
      await addSong(song.id, song.original_key, 0);
    } catch (e) {
      toast.error(`Couldn't add song: ${e?.message || e}`);
    } finally {
      setAddingSongIds((prev) => {
        const next = new Set(prev);
        next.delete(song.id);
        return next;
      });
    }
  };

  const filteredSongs = allSongs.filter((song) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      song.title?.toLowerCase().includes(q) ||
      song.artist?.toLowerCase().includes(q)
    );
  });

  // Songs already in the set stay addable (same song, another key); the panel
  // shows the keys they are in so a repeat is never a surprise.
  const keysInSet = new Map();
  for (const slot of slots) {
    if (!slot.song) continue;
    const keys = keysInSet.get(slot.song_id) || [];
    keysInSet.set(slot.song_id, [
      ...keys,
      slot.chosen_key || slot.song.original_key || "no key",
    ]);
  }

  const handleExportPDF = async (slotsOverride) => {
    setExporting(true);
    const containers = [];
    const roots = [];
    try {
      const exportSlots = Array.isArray(slotsOverride) ? slotsOverride : slots;

      // Step 1: turn slots into ordered print entries. numberSlots keeps
      // segment dividers and restarts song numbering at 1 after each one.
      const entries = numberSlots(exportSlots).map((entry) => {
        if (entry.kind === "divider") {
          return {
            kind: "divider",
            label: entry.label,
            pageBreak: entry.pageBreak,
          };
        }
        const slot = entry.slot;
        const semitones =
          slot.chosen_key && slot.song.original_key
            ? semitonesFromKeyToKey(slot.song.original_key, slot.chosen_key)
            : 0;
        const displayKey = slot.chosen_key || slot.song.original_key;
        const capo = slot.capo || 0;
        const shapeSemitones = semitones - capo;
        const shapeKey =
          capo > 0 && displayKey ? transposeKey(displayKey, -capo) : displayKey;
        // The full editor exports pre-transposed content with capo reset to 0;
        // it passes its original label (incl. capo) through as _keyLabel.
        const keyLabel =
          slot._keyLabel ??
          `${displayKey || ""}${capo > 0 ? ` (capo ${capo})` : ""}`;
        return {
          kind: "song",
          props: {
            song: slot.song,
            semitones: shapeSemitones,
            targetKey: shapeKey,
            keyLabel,
            songNumber: entry.songNumber,
          },
        };
      });

      // Step 2: measure every entry in the print font context (layout, font
      // scale and exact height per song — see src/lib/printMeasure.jsx), then
      // pack whole songs onto A4 pages.
      const pages = packPages(measureSetlistItems(entries));

      // Step 3: render each page (an ordered stack of bands) into its own
      // print container, synchronously so layout is final before capture.
      for (const page of pages) {
        const container = createPrintContainer();
        const root = createRoot(container);
        flushSync(() => root.render(<PrintPage bands={page.bands} />));
        containers.push(container);
        roots.push(root);
      }

      await document.fonts?.ready;
      await exportSetlistToPDF(setlist.name, containers);
    } catch (e) {
      console.error("PDF export error:", e);
      toast.error("PDF export failed");
    } finally {
      // Always tear down the offscreen roots/containers, even on failure.
      roots.forEach((r) => {
        try {
          r.unmount();
        } catch {}
      });
      containers.forEach((c) => {
        try {
          document.body.removeChild(c);
        } catch {}
      });
      setExporting(false);
    }
  };

  const handleExportDocx = async (slotsOverride) => {
    setExportingDocx(true);
    try {
      const exportSlots = Array.isArray(slotsOverride) ? slotsOverride : slots;
      await exportSetlistToDocx(
        setlist.name,
        exportSlots,
        (slot) => {
          const semitones =
            slot.chosen_key && slot.song.original_key
              ? semitonesFromKeyToKey(slot.song.original_key, slot.chosen_key)
              : 0;
          const displayKey = slot.chosen_key || slot.song.original_key;
          const capo = slot.capo || 0;
          const shapeSemitones = semitones - capo;
          const shapeKey =
            capo > 0 && displayKey
              ? transposeKey(displayKey, -capo)
              : displayKey;
          // Full-editor exports carry their original label (incl. capo).
          const keyLabel =
            slot._keyLabel ??
            `${displayKey || ""}${capo > 0 ? ` (capo ${capo})` : ""}`;
          return {
            song: slot.song,
            semitones: shapeSemitones,
            targetKey: shapeKey,
            keyLabel,
          };
        },
      );
    } catch (e) {
      console.error("Docx export error:", e);
      toast.error("Word export failed");
    } finally {
      setExportingDocx(false);
    }
  };

  const handleStartRename = () => {
    setNewName(setlist.name);
    setRenaming(true);
  };

  const handleRename = async () => {
    if (newName.trim()) {
      const ok = await guarded(() => rename(newName.trim()), "Couldn't rename");
      if (!ok) return; // keep the editor open so the name isn't lost
    }
    setRenaming(false);
  };

  return (
    <div className='max-w-5xl mx-auto space-y-4'>
      {/* Breadcrumb */}
      <div className='flex items-center gap-2'>
        <BackLink
          fallback='/setlists'
          iconSize={12}
          className='flex items-center gap-1 text-xs text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] transition-colors'
        />
      </div>

      {/* Header */}
      <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-3'>
        <div className='flex items-center gap-2 min-w-[12rem] flex-1'>
          {renaming ? (
            <div className='flex items-center gap-2'>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleRename();
                  if (e.key === "Escape") setRenaming(false);
                }}
                className='text-xl font-display'
                autoFocus
              />
              <Button variant='primary' size='icon-sm' onClick={handleRename}>
                <Check size={13} />
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={() => setRenaming(false)}
              >
                <X size={13} />
              </Button>
            </div>
          ) : (
            <div className='flex items-center gap-2'>
              <h1 className='text-2xl font-semibold tracking-tight text-[var(--color-ink)] truncate'>
                {setlist.name}
              </h1>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={handleStartRename}
                title='Rename setlist'
              >
                <Edit3 size={13} />
              </Button>
            </div>
          )}
        </div>
        {/* What a team needs on a Sunday first; files and layout in More. */}
        <div className='flex items-center gap-2 flex-wrap'>
          <Button
            variant='primary'
            size='lg'
            className='px-4'
            onClick={() => openOverlay("perform")}
            disabled={slots.length === 0}
          >
            <PlayCircle size={16} /> Perform
          </Button>
          <Button
            variant='secondary'
            size='lg'
            className='px-4'
            onClick={() => openOverlay("practice")}
            disabled={slots.length === 0}
          >
            <Headphones size={16} /> Practice
          </Button>
          <Button
            variant='secondary'
            size='lg'
            className='px-4'
            aria-expanded={addPanelOpen}
            onClick={() => setAddPanelOpen((o) => !o)}
          >
            <Plus size={16} /> Add song
          </Button>
          <Button
            variant='secondary'
            size='lg'
            className='px-4'
            onClick={() => setEgPanelOpen((o) => !o)}
            disabled={slots.length === 0}
            aria-expanded={egPanelOpen}
          >
            <Guitar size={16} /> Electric
          </Button>
          <Menu
            label='More actions'
            trigger={(props) => (
              <Button
                variant='secondary'
                size='icon-lg'
                aria-label='More actions'
                loading={sharing || exporting || exportingDocx}
                {...props}
              >
                <MoreHorizontal size={17} />
              </Button>
            )}
          >
            <MenuGroup label='Plan'>
              <MenuItem icon={Plus} onSelect={handleAddDivider}>
                Add segment
              </MenuItem>
              <MenuItem icon={Eye} disabled={slots.length === 0} onSelect={() => openOverlay("preview")}>
                Edit full setlist
              </MenuItem>
            </MenuGroup>
            <MenuGroup label='Share'>
              <MenuItem icon={Share2} disabled={slots.length === 0} onSelect={handleShareSetlist}>
                Share a link
              </MenuItem>
              <MenuItem icon={FileDown} onSelect={handleExportPDF}>
                Save as PDF
              </MenuItem>
              <MenuItem icon={FileText} onSelect={handleExportDocx}>
                Save as Word
              </MenuItem>
            </MenuGroup>
          </Menu>
        </div>
      </div>

      {shareLink && (
        <div className='flex items-center gap-2 px-3 py-2 bg-[var(--color-accent-soft)] border border-[var(--color-border)] rounded-lg text-xs'>
          <Link2 size={13} className='text-[var(--color-accent-text)] shrink-0' />
          <span className='text-[var(--color-ink-soft)] shrink-0 hidden sm:inline'>
            Public link:
          </span>
          <input
            readOnly
            value={shareLink}
            onFocus={(e) => e.target.select()}
            className='flex-1 min-w-0 bg-transparent font-mono text-[var(--color-ink)] outline-none'
          />
          <Button
            variant='ghost'
            size='xs'
            onClick={() => {
              navigator.clipboard?.writeText(shareLink);
              toast.success("Copied");
            }}
          >
            Copy
          </Button>
        </div>
      )}

      {egPanelOpen && slots.length > 0 && (
        <SetlistEgPanel setlist={setlist} slots={slots} />
      )}

      <div className='grid grid-cols-1 lg:grid-cols-3 gap-4'>
        {/* ── Left: Setlist ─────────────────────────────────────────── */}
        <div className='lg:col-span-2 space-y-2'>
          <div className='flex items-center justify-between'>
            {selected.size > 0 ? (
              <span className='flex items-center gap-2 text-xs text-[var(--color-ink)]'>
                <span className='font-medium'>{selected.size} selected</span>
                <button
                  onClick={() => setSelected(new Set())}
                  className='text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] underline'
                >
                  Clear
                </button>
                <span className='text-[var(--color-ink-muted)] hidden sm:inline'>
                  · drag any one to move the group
                </span>
              </span>
            ) : (
              <span className='text-xs text-[var(--color-ink-muted)] uppercase tracking-wide'>
                {slots.length} {slots.length === 1 ? "song" : "songs"}
              </span>
            )}
            {slots.length > 0 && (
              <span
                className='flex items-center gap-1 text-xs text-[var(--color-ink-muted)] font-mono'
                title='Estimated total length'
              >
                <Clock size={11} /> ~{formatDuration(totalSeconds)}
              </span>
            )}
          </div>

          {slots.length === 0 ? (
            <EmptyState
              icon={Music2}
              title='No songs yet'
              description='Search and add songs from your library.'
              action={
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => setAddPanelOpen(true)}
                >
                  <Plus size={13} /> Add song
                </Button>
              }
            />
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={slotIds}
                strategy={verticalListSortingStrategy}
              >
                <div className='space-y-2'>
                  <AnimatePresence initial={false}>
                    {slots.map((slot, index) =>
                      slot.song_id == null ? (
                        <motion.div
                          key={slot.id}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={ease}
                          style={{ overflow: "hidden" }}
                        >
                          <SortableDivider
                            slot={slot}
                            onUpdateSlot={(updates) =>
                              handleUpdateSlot(slot.id, updates)
                            }
                            onRemove={() => handleRemoveSlot(slot.id)}
                          />
                        </motion.div>
                      ) : (
                      <motion.div
                        key={slot.id}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={ease}
                        style={{ overflow: "hidden" }}
                      >
                        <SortableSlot
                          slot={slot}
                          index={index}
                          number={segmentNumbers.get(slot.id)}
                          seconds={
                            durations[slot.song_id] ??
                            getSongSeconds(slot.song_id, slot.song)
                          }
                          selected={selected.has(slot.id)}
                          onToggleSelect={() => toggleSelect(slot.id)}
                          isGroupDrag={isGroupDrag}
                          groupCount={selected.size}
                          onDurationChange={(s) =>
                            handleDurationChange(slot.song_id, s)
                          }
                          onRemove={() => handleRemoveSlot(slot.id)}
                          onArrange={() => setArrangingId(slot.id)}
                          onUpdateSlot={(updates) =>
                            handleUpdateSlot(slot.id, updates)
                          }
                        />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* ── Right: Add Song Panel ─────────────────────────────────── */}
        {addPanelOpen && (
          <div className='border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-warm)] p-3 space-y-3 h-fit sticky top-20'>
            <div className='flex items-center justify-between'>
              <span className='text-xs font-semibold text-[var(--color-ink)] uppercase tracking-wide'>
                Add from library
              </span>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={() => setAddPanelOpen(false)}
              >
                <X size={13} />
              </Button>
            </div>
            <div className='relative'>
              <Search
                size={12}
                className='absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-muted)] pointer-events-none'
              />
              <input
                type='text'
                placeholder='Search songs…'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className='w-full h-8 pl-8 pr-3 text-xs bg-[var(--color-bg)] border border-[var(--color-border)] rounded text-[var(--color-ink)] placeholder-[var(--color-ink-muted)] hover:border-[var(--color-ink-muted)] focus:outline-none focus:border-[var(--color-ink)] transition-colors'
                autoFocus
              />
            </div>
            <div className='space-y-1 max-h-80 overflow-y-auto'>
              {filteredSongs.length === 0 ? (
                <p className='text-xs text-[var(--color-ink-muted)] text-center py-4'>
                  {searchQuery
                    ? "No matching songs"
                    : "No songs in your library yet"}
                </p>
              ) : (
                filteredSongs.map((song) => (
                  <button
                    key={song.id}
                    onClick={() => handleAddSong(song)}
                    disabled={addingSongIds.has(song.id)}
                    className='w-full text-left p-2.5 rounded border border-transparent hover:border-[var(--color-border)] hover:bg-[var(--color-bg)] transition-all group disabled:opacity-50'
                  >
                    <div className='flex items-center justify-between'>
                      <span className='text-xs font-medium text-[var(--color-ink)] truncate'>
                        {song.title}
                      </span>
                      <div className='flex items-center gap-1.5 shrink-0 ml-2'>
                        {song.original_key && (
                          <Badge variant='key'>{song.original_key}</Badge>
                        )}
                        <Plus
                          size={11}
                          className='text-[var(--color-ink-muted)] group-hover:text-[var(--color-accent-text)] transition-colors'
                        />
                      </div>
                    </div>
                    {song.artist && (
                      <span className='text-[10px] text-[var(--color-ink-muted)]'>
                        {song.artist}
                      </span>
                    )}
                    {keysInSet.has(song.id) && (
                      <span className='block text-[10px] text-[var(--color-accent-text)]'>
                        In this set: {keysInSet.get(song.id).join(", ")}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {arranging && (
        <ArrangementEditor
          key={arranging.id}
          forSetlist
          song={arranging.fullSong}
          initialPlan={unpackPlan(
            arranging.fullSong.parsed_content,
            arranging.arrangement,
          )}
          onApply={handleArrange}
          onClose={() => setArrangingId(null)}
        />
      )}

      {overlay === "preview" && (
        <SetlistFullEditor
          setlist={setlist}
          slots={slots}
          onClose={closeOverlay}
          onReorder={reorder}
          handleExportPDF={handleExportPDF}
          handleExportDocx={handleExportDocx}
          exporting={exporting}
          exportingDocx={exportingDocx}
        />
      )}

      {(overlay === "perform" || overlay === "practice") && (
        <SetlistPerformer
          setlist={setlist}
          slots={slots}
          practice={overlay === "practice"}
          onSaveKey={(slotId, chosen_key) => handleUpdateSlot(slotId, { chosen_key })}
          onClose={closeOverlay}
        />
      )}
    </div>
  );
}

// Reorder `ids` by lifting every id in `movingSet` (keeping their relative
// order) and re-inserting them as a contiguous block at the drop target.
// Falls back to a plain single-item move when the set has one id.
function reorderWithSelection(ids, movingSet, activeId, overId) {
  const moving = ids.filter((id) => movingSet.has(id));
  const staying = ids.filter((id) => !movingSet.has(id));
  const activeIndex = ids.indexOf(activeId);
  const overIndex = ids.indexOf(overId);
  const goingDown = activeIndex < overIndex;

  let insertIndex;
  if (movingSet.has(overId)) {
    // Dropped onto a row that's part of the group — keep the block where the
    // group already sits relative to the staying rows.
    insertIndex = staying.filter((id) => ids.indexOf(id) < overIndex).length;
  } else if (goingDown) {
    insertIndex = staying.filter((id) => ids.indexOf(id) <= overIndex).length;
  } else {
    insertIndex = staying.filter((id) => ids.indexOf(id) < overIndex).length;
  }

  const result = [...staying];
  result.splice(insertIndex, 0, ...moving);
  return result;
}

// ─── Sortable Slot ─────────────────────────────────────────────────────────

// A segment divider row: draggable, with an inline-editable label, a "new page"
// toggle (forces the segment onto a fresh PDF page) and a remove button.
function SortableDivider({ slot, onUpdateSlot, onRemove }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: slot.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };
  const [label, setLabel] = useState(slot.label || "");
  const pageBreak = !!slot.page_break;

  const commitLabel = () => {
    const next = label.trim();
    if (next !== (slot.label || "")) onUpdateSlot({ label: next });
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`
        relative flex items-center gap-2 p-2 rounded-lg border border-dashed
        bg-[var(--color-bg-warm)]
        ${isDragging ? "shadow-lg opacity-90 border-[var(--color-ink-muted)]" : "border-[var(--color-border)]"}
      `}
    >
      <button
        className='text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] cursor-grab active:cursor-grabbing touch-none shrink-0'
        {...attributes}
        {...listeners}
        title='Drag to reorder'
      >
        <GripVertical size={14} />
      </button>
      <span className='text-[10px] uppercase tracking-wide text-[var(--color-ink-muted)] shrink-0'>
        Segment
      </span>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={commitLabel}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        placeholder='Segment name'
        className='flex-1 min-w-0 h-7 px-2 text-xs font-semibold bg-[var(--color-bg)] border border-[var(--color-border)] rounded text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]'
      />
      <button
        onClick={() => onUpdateSlot({ page_break: !pageBreak })}
        title='Start this segment on a new page in the exported PDF'
        className={`shrink-0 text-[10px] px-2 h-7 rounded border transition-colors ${
          pageBreak
            ? "bg-[var(--color-accent)] text-white border-[var(--color-accent)]"
            : "border-[var(--color-border)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
        }`}
      >
        New page
      </button>
      <Button
        variant='ghost'
        size='icon-sm'
        onClick={onRemove}
        className='text-red-500 hover:text-red-600 shrink-0'
        title='Remove segment'
      >
        <X size={13} />
      </Button>
    </div>
  );
}

function SortableSlot({
  slot,
  index,
  number,
  seconds = 210,
  selected = false,
  onToggleSelect,
  isGroupDrag = false,
  groupCount = 0,
  onDurationChange,
  onRemove,
  onArrange,
  onUpdateSlot,
}) {
  const order = planText(slot);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: slot.id });

  // Selected rows that aren't the one under the pointer ride along with the
  // group — dim them so it reads as "these are coming too".
  const carriedAlong = isGroupDrag && selected && !isDragging;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: carriedAlong ? 0.4 : undefined,
  };

  const [localKey, setLocalKey] = useState(
    slot.chosen_key || slot.song?.original_key || "",
  );
  const [localCapo, setLocalCapo] = useState(slot.capo || 0);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // The key can also be saved from the practice screen.
  const savedKey = slot.chosen_key || slot.song?.original_key || "";
  useEffect(() => setLocalKey(savedKey), [savedKey]);

  const displayKey = localKey || slot.song?.original_key;
  // Minor songs move between minor keys. A key spelled another way (Gb for F#)
  // is still listed, so the picker always shows the slot's real key.
  const songKeys = slot.song?.original_key?.endsWith("m")
    ? ALL_KEYS.map((k) => `${k}m`)
    : ALL_KEYS;
  const keyOptions =
    displayKey && !songKeys.includes(displayKey)
      ? [displayKey, ...songKeys]
      : songKeys;
  const capoHint =
    displayKey && localCapo > 0 ? getCapoDisplay(displayKey, localCapo) : null;

  // Optimistic local value; roll back if the write fails (onUpdateSlot
  // resolves false after toasting the error).
  const handleKeyChange = async (key) => {
    const prev = localKey;
    setLocalKey(key);
    const ok = await onUpdateSlot({ chosen_key: key || null });
    if (ok === false) setLocalKey(prev);
  };

  const handleCapoChange = async (val) => {
    const c = Math.max(0, Math.min(12, Number(val) || 0));
    const prev = localCapo;
    setLocalCapo(c);
    const ok = await onUpdateSlot({ capo: c });
    if (ok === false) setLocalCapo(prev);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`
        relative flex items-start gap-3 p-3 border rounded-lg bg-[var(--color-bg)]
        transition-shadow group
        ${selected ? "border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]" : "border-[var(--color-border)]"}
        ${isDragging ? "shadow-lg opacity-90" : selected ? "" : "hover:border-[var(--color-ink-muted)]"}
      `}
    >
      {/* Count badge on the grabbed row when moving a multi-selection group */}
      {isDragging && isGroupDrag && (
        <span className='absolute -top-2 -left-2 z-10 flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-[var(--color-accent)] text-white text-[10px] font-semibold shadow'>
          {groupCount}
        </span>
      )}

      {/* Select + position + drag handle */}
      <div className='flex flex-col items-center gap-1 shrink-0 pt-0.5'>
        <input
          type='checkbox'
          checked={selected}
          onChange={onToggleSelect}
          onClick={(e) => e.stopPropagation()}
          className='h-3.5 w-3.5 accent-[var(--color-accent)] cursor-pointer'
          title='Select for group move'
        />
        <span className='text-[10px] font-mono text-[var(--color-ink-muted)] w-4 text-center'>
          {number ?? index + 1}
        </span>
        {/* Drag handle */}
        <button
          className='text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] cursor-grab active:cursor-grabbing touch-none'
          {...attributes}
          {...listeners}
          title='Drag to reorder'
        >
          <GripVertical size={14} />
        </button>
      </div>

      {/* Song info */}
      <div className='flex-1 min-w-0'>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0'>
            {slot.missing ? (
              // The song was deleted or can't be read: keep the slot visible
              // (it is skipped in exports) so it doesn't silently vanish.
              <span
                className='text-sm font-semibold text-red-500 truncate block'
                title='This song was deleted or is unavailable. It is left out of exports; remove it from the setlist.'
              >
                Missing song
              </span>
            ) : (
              <Link
                to={slotSongPath(slot.song_id, displayKey, localCapo)}
                className='text-sm font-semibold text-[var(--color-ink)] hover:underline truncate block'
              >
                {slot.song?.title || "Unknown song"}
              </Link>
            )}
            {slot.song?.artist && (
              <span className='text-[10px] text-[var(--color-ink-muted)]'>
                {slot.song.artist}
              </span>
            )}
          </div>
          {confirmRemove ? (
            <div className='flex items-center gap-1 shrink-0'>
              <span className='text-[10px] text-red-500'>Remove?</span>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={onRemove}
                className='text-red-500 hover:text-red-600'
                title='Confirm remove'
              >
                <Check size={12} />
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={() => setConfirmRemove(false)}
                className='text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                title='Cancel'
              >
                <X size={12} />
              </Button>
            </div>
          ) : (
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={() => setConfirmRemove(true)}
              className='text-[var(--color-ink-muted)] hover:text-red-500 shrink-0'
              title='Remove from setlist'
            >
              <X size={13} />
            </Button>
          )}
        </div>

        {/* Key + Capo controls */}
        <div className='flex items-center gap-3 mt-2 flex-wrap'>
          <div className='flex items-center gap-1.5'>
            <span className='text-[10px] text-[var(--color-ink-muted)]'>
              Key
            </span>
            <Select
              value={displayKey || ""}
              onChange={(e) => handleKeyChange(e.target.value)}
              className='h-6 text-[11px] w-16 py-0'
            >
              <option value=''>—</option>
              {keyOptions.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
            {slot.song?.original_key &&
              displayKey !== slot.song.original_key && (
                <span className='text-[9px] text-[var(--color-ink-muted)]'>
                  orig: {slot.song.original_key}
                </span>
              )}
          </div>

          <div className='flex items-center gap-1.5'>
            <span className='text-[10px] text-[var(--color-ink-muted)]'>
              Capo
            </span>
            <div className='flex items-center gap-0.5'>
              <Button
                variant='ghost'
                size='xs'
                onClick={() => handleCapoChange(localCapo - 1)}
                disabled={localCapo <= 0}
                className='w-5 h-5 p-0'
              >
                <ChevronDown size={10} />
              </Button>
              <span className='w-5 text-center font-mono text-[11px] text-[var(--color-ink)]'>
                {localCapo}
              </span>
              <Button
                variant='ghost'
                size='xs'
                onClick={() => handleCapoChange(localCapo + 1)}
                disabled={localCapo >= 12}
                className='w-5 h-5 p-0'
              >
                <ChevronUp size={10} />
              </Button>
            </div>
          </div>

          <div className='flex items-center gap-1.5'>
            <span className='text-[10px] text-[var(--color-ink-muted)] flex items-center gap-0.5'>
              <Clock size={9} /> Length
            </span>
            <div className='flex items-center gap-0.5'>
              <Button
                variant='ghost'
                size='xs'
                onClick={() => onDurationChange?.(Math.max(30, seconds - 30))}
                disabled={seconds <= 30}
                className='w-5 h-5 p-0'
              >
                <ChevronDown size={10} />
              </Button>
              <span className='w-9 text-center font-mono text-[11px] text-[var(--color-ink)] tabular-nums'>
                {formatDuration(seconds)}
              </span>
              <Button
                variant='ghost'
                size='xs'
                onClick={() => onDurationChange?.(Math.min(1800, seconds + 30))}
                disabled={seconds >= 1800}
                className='w-5 h-5 p-0'
              >
                <ChevronUp size={10} />
              </Button>
            </div>
          </div>

          {slot.song && (
            <Button variant='secondary' size='xs' onClick={onArrange}>
              <ListOrdered size={11} /> Arrange
            </Button>
          )}

          {capoHint && (
            <span className='text-[9px] text-[var(--color-ink-muted)] font-mono hidden sm:inline'>
              {capoHint}
            </span>
          )}
        </div>
        {order && (
          <p className='text-xs text-[var(--color-ink-soft)] mt-1.5 break-words'>{order}</p>
        )}
      </div>
    </div>
  );
}
