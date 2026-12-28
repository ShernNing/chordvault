import React, { useState, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  Edit3,
  Save,
  X,
  FileDown,
  FileText,
  MoreHorizontal,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Search,
  Type,
  KeyRound,
  ListMusic,
  ListOrdered,
  Guitar,
  PlayCircle,
  Share2,
  Link2,
  Mic,
  Music4,
  Headphones,
} from "lucide-react";
import FavoriteStar from "../components/song/FavoriteStar";
import {
  useSong,
  useLocalStorage,
  useDisplaySettings,
  useSetlists,
  useSongFavorites,
  FONT_OPTIONS,
  deleteSongRecord,
  addSongToSetlist,
} from "../lib/hooks";
import { serializeParsedContent } from "../lib/serializeContent";
import { slotTranspose } from "../lib/slotLink";
import { BackLink } from "../lib/BackLink";
import {
  transposeKey,
  getCapoShapeKey,
  transposeParsedContent,
} from "../lib/transposition";
import {
  extractChords,
  extractChordsWithSections,
  detectKey,
  ingest,
  tokenizeChordLine,
} from "../lib/ingestion";
import { cycleNashville } from "../lib/nashville";
import { shiftEntry } from "../lib/egLicks";
import { useChartLeads, useEgParts, useSongBpm, useSongMeter } from "../lib/egHooks";
import { usePlayStyle } from "../lib/usePlayStyle";
import { chartNotes } from "../lib/playStyles";
import { shiftStore } from "../lib/voicings/inlineVoicings";
import { exportSongToPDF, createPrintContainer } from "../lib/pdf";
import { exportSongToDocx } from "../lib/docxExport";
import { useToast } from "../lib/toast";
import { useAuth } from "../lib/AuthContext";
import { lookupArtist } from "../lib/musicbrainz";
import {
  Button,
  Input,
  Textarea,
  TagInput,
  Badge,
  Modal,
  ErrorState,
  SongViewSkeleton,
  Select,
} from "../components/ui";
import { Menu, MenuGroup, MenuItem } from "../components/ui/Menu";
import { createSongShare, shareUrl } from "../lib/shares";
import SongRenderer, {
  PrintableSongSheet,
} from "../components/song/SongRenderer";
import TransposeControls from "../components/song/TransposeControls";
import BestColumns from "../components/song/BestColumns";
import ColumnPicker from "../components/song/ColumnPicker";
import { askedColumns, flowColumnsThatFit } from "../lib/stageColumns";
import PerformBar from "../components/song/PerformBar";
import ChordPlayer from "../components/song/ChordPlayer";
import VocalRangeHelper from "../components/song/VocalRangeHelper";
import SongShapeChooser from "../components/voicings/SongShapeChooser";
import { useSongShapes } from "../lib/useSongShapes";
import { styleIn } from "../lib/voicings/worship";
import SongVoicingsPanel from "../components/voicings/SongVoicingsPanel";
import ElectricGuitarNotesPanel from "../components/song/ElectricGuitarNotesPanel";
import EgStagePanel from "../components/song/EgStagePanel";
import SectionRail from "../components/song/SectionRail";
import { chartSections } from "../lib/sectionNav";
import PlayStyleGuide from "../components/song/PlayStyleGuide";
import PracticePanel from "../components/song/PracticePanel";
import { beatsIn } from "../lib/meter";
import ArrangementEditor from "../components/song/ArrangementEditor";

export default function SongView() {
  const { id } = useParams();
  const navigate = useNavigate();

  const { song, loading, error, reload, update } = useSong(id);
  const { fontSize, setFontSize, fontFamily, setFontFamily } =
    useDisplaySettings();
  const { setlists } = useSetlists();
  const toast = useToast();
  const { canEditSong, canDeleteSong } = useAuth();
  const favorites = useSongFavorites();

  // Edit / "Save key" / Delete: superuser does any; a leader does only songs they
  // created. Members can do neither. Mirrors the songs RLS policies (see ROLES.md)
  //, the UI just hides what the database would reject anyway.
  const canEdit = canEditSong(song);
  const canDelete = canDeleteSong(song);

  // Per-song transpose state stored in localStorage
  const [savedTranspose, setSavedTranspose] = useLocalStorage(
    `cv-transpose-${id}`,
    { semitones: 0, capo: 0 },
  );
  // Opened from a setlist: start in that entry's key and capo. Changes made here
  // last for this visit only; the saved state above and the setlist stay as is.
  const [searchParams] = useSearchParams();
  const fromSetlist = slotTranspose(searchParams, song?.original_key);
  const [visitTranspose, setVisitTranspose] = useState(null);
  const transpose = fromSetlist
    ? (visitTranspose ?? fromSetlist)
    : savedTranspose;
  const setTranspose = fromSetlist ? setVisitTranspose : setSavedTranspose;
  const [twoColumn, setTwoColumn] = useLocalStorage(`cv-2col-${id}`, "auto");
  const [columnsNow, setColumnsNow] = useState({ room: 1, shown: 1 });
  const [nashville, setNashville] = useLocalStorage("cv-nashville", false);
  const [play, setPlay] = usePlayStyle();
  const [bpm, setBpm] = useSongBpm(song, canEdit, (e) =>
    toast.error(`Tempo not shared: ${e?.message || e}`),
  );
  const [meter, setMeter] = useSongMeter(song, canEdit, (e) =>
    toast.error(`Time signature not shared: ${e?.message || e}`),
  );
  const eg = useEgParts(song);
  const soundingKey = song?.original_key
    ? transposeKey(song.original_key, transpose.semitones)
    : null;
  const leads = useChartLeads(song, eg.parts, {
    semitones: transpose.semitones,
    displayKey: soundingKey,
    capo: transpose.capo,
    bpm: song?.bpm,
  });
  const [stageEg, setStageEg] = useLocalStorage("cv-eg-stage", false);
  const [showPractice, setShowPractice] = useState(false);
  const [showPerform, setShowPerform] = useState(false);
  const [showChordPlayer, setShowChordPlayer] = useState(false);
  const [showRangePanel, setShowRangePanel] = useState(false);
  const [shareLink, setShareLink] = useState("");
  const [sharingLink, setSharingLink] = useState(false);

  // Sounding chords (post-transpose) + section ranges for the play-along player.
  const { chords: songChords, sections: songSections } = useMemo(() => {
    if (!song?.parsed_content) return { chords: [], sections: [] };
    const dk = song.original_key
      ? transposeKey(song.original_key, transpose.semitones)
      : null;
    const content =
      transpose.semitones !== 0
        ? transposeParsedContent(song.parsed_content, transpose.semitones, dk)
        : song.parsed_content;
    return extractChordsWithSections(content);
  }, [song?.parsed_content, song?.original_key, transpose.semitones]);

  const [isEditing, setIsEditing] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [addToSetlistOpen, setAddToSetlistOpen] = useState(false);
  const [chosenSetlistId, setChosenSetlistId] = useState("");
  const [addingToSetlist, setAddingToSetlist] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [confirmSaveKey, setConfirmSaveKey] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showFontPanel, setShowFontPanel] = useState(false);
  const [shapeSlot, setShapeSlot] = useState(null);
  const [showVoicingsPanel, setShowVoicingsPanel] = useState(false);
  const [showElectricPanel, setShowElectricPanel] = useState(false);
  const [showArrangement, setShowArrangement] = useState(false);
  const [arrangeBackup, setArrangeBackup] = useState(() => {
    try {
      return !!localStorage.getItem(`cv-arr-backup-${id}`);
    } catch {
      return false;
    }
  });

  const printRef = useRef(null);

  // The chart shows the shapes a hand plays, so below the capo.
  const shapeKey = getCapoShapeKey(soundingKey, transpose.capo);
  const shapeSemitones = transpose.semitones - transpose.capo;
  const shapesShown = play.on && play.shapes;
  const shapes = useSongShapes({
    song,
    semitones: shapeSemitones,
    targetKey: shapeKey,
    style: play.style,
    enabled: shapesShown || showVoicingsPanel || !!shapeSlot,
    onSave: canEdit ? (next) => handleSaveVoicings(next) : null,
  });
  const sectionNotes = useMemo(
    () =>
      play.on && play.notes === "chart"
        ? chartNotes(song?.parsed_content, styleIn(shapes.plan, play.style))
        : null,
    [play, song?.parsed_content, shapes.plan],
  );
  const chooserShapes = {
    ...shapes,
    // Choosing a shape with shapes hidden would seem to do nothing: show them.
    pick: (...args) => {
      shapes.pick(...args);
      if (!shapesShown) setPlay({ on: true, shapes: true });
    },
  };

  if (!id) return <ErrorState message='Invalid song ID' />;
  if (loading) return <SongViewSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!song) return <ErrorState message='Song not found' />;

  const displayKey = soundingKey;

  // While performing, the docked panel carries the play style instead.
  const guideBeside =
    play.on && play.notes === "side" && !(showPerform && stageEg);
  const hasSections = chartSections(song.parsed_content).length > 1;

  const handleTransposeChange = (semitones, capo) => {
    setTranspose({ semitones, capo });
  };

  const handleSaveKey = async () => {
    if (!displayKey || !transpose.semitones) return;
    setSavingKey(true);
    try {
      // Transpose parsed_content to new key so stored chords match new original_key
      const transposed = transposeParsedContent(
        song.parsed_content,
        transpose.semitones,
        displayKey,
      );
      // Write the transposed parsed_content as-is (keeps "!" cues and manual
      // line-type fixes) plus a raw_content that re-parses to the same lines,
      // so a later Edit → Save doesn't undo it.
      const updates = {
        original_key: displayKey,
        parsed_content: transposed,
        raw_content: serializeParsedContent(transposed),
      };
      // Hand-picked shapes are filed by transposition; refile them so the ones
      // picked at "+2" are still there now that "+2" is the song's key.
      if (song.inline_voicings && Object.keys(song.inline_voicings).length)
        updates.inline_voicings = shiftStore(
          song.inline_voicings,
          transpose.semitones,
        );
      if (eg.status === "ready" || typeof song.eg_shift === "number") {
        // Electric parts are never rewritten: count the move and they follow.
        updates.eg_shift = (song.eg_shift || 0) + transpose.semitones;
      } else if (song.electric_guitar_notes?.length) {
        // Database not updated yet: the single old list has to move with the key.
        updates.electric_guitar_notes = song.electric_guitar_notes.map((e) =>
          shiftEntry(e, transpose.semitones, displayKey),
        );
      }
      await update(updates);
      setTranspose({ semitones: 0, capo: transpose.capo });
      // The saved shift was counted from the old key, so it goes too.
      if (fromSetlist) setSavedTranspose((t) => ({ ...t, semitones: 0 }));
      setConfirmSaveKey(false);
      toast.success(`Saved ${displayKey} as the song's key`);
    } catch (e) {
      toast.error(e.message || "Could not save key");
    } finally {
      setSavingKey(false);
    }
  };

  const handleLineTypeOverride = async (index, newType) => {
    const line = song.parsed_content[index];
    if (!line) return;
    let updatedLine;
    if (line.type === "chord_line" && newType === "lyric_line") {
      const text = line.tokens
        ? line.tokens
            .map((t) => " ".repeat(t.leadingSpaces || 0) + t.text)
            .join("")
        : line.raw || "";
      updatedLine = { type: "lyric_line", text, uncertain: false };
    } else if (line.type === "lyric_line" && newType === "chord_line") {
      const tokens = tokenizeChordLine(line.text || "");
      updatedLine = {
        type: "chord_line",
        tokens,
        raw: line.text || "",
        uncertain: false,
      };
    } else {
      updatedLine = { ...line, type: newType, uncertain: false };
    }
    const newContent = song.parsed_content.map((l, i) =>
      i === index ? updatedLine : l,
    );
    // update() derives a matching raw_content from parsed_content.
    try {
      await update({ parsed_content: newContent });
    } catch (e) {
      toast.error(e.message || "Could not save line type");
    }
  };

  const handleAcceptAllWarnings = async () => {
    const newContent = song.parsed_content.map((l) =>
      l.uncertain ? { ...l, uncertain: false } : l,
    );
    try {
      await update({ parsed_content: newContent });
    } catch (e) {
      toast.error(e.message || "Could not save");
    }
  };

  const handleRedetectKey = async () => {
    const result = detectKey(extractChords(song.parsed_content));
    if (!result?.key) {
      toast.error("Couldn't detect a key from the chords");
      return;
    }
    if (result.key === song.original_key) {
      toast.success(`Key is already ${result.key}`);
      return;
    }
    if (
      !window.confirm(
        `Change this song's key from ${song.original_key || "(none)"} to ${result.key}?`,
      )
    )
      return;
    try {
      await update({ original_key: result.key });
      toast.success(`Key set to ${result.key}`);
    } catch (e) {
      toast.error(e.message || "Could not update key");
    }
  };

  const handleSaveVoicings = async (nextStore) => {
    try {
      await update({ inline_voicings: nextStore });
      toast.success("Shapes saved for everyone");
    } catch (e) {
      const msg = String(e?.message || e);
      toast.error(
        `Save failed: ${msg}` +
          (msg.includes("inline_voicings")
            ? `\n\nAdd the column in Supabase:\n\nALTER TABLE songs ADD COLUMN inline_voicings jsonb DEFAULT '{}'::jsonb;`
            : ""),
      );
      throw e;
    }
  };

  const handleApplyArrangement = async (newContent) => {
    // Snapshot current content so the rewrite is revertible.
    try {
      localStorage.setItem(
        `cv-arr-backup-${id}`,
        JSON.stringify(song.parsed_content),
      );
    } catch { /* quota — proceed without backup */ }
    try {
      await update({ parsed_content: newContent });
    } catch (e) {
      toast.error(`Could not apply arrangement: ${e?.message || e}`);
      return;
    }
    setArrangeBackup(true);
    setShowArrangement(false);
    toast.success("Arrangement applied");
  };

  const handleRevertArrangement = async () => {
    try {
      const raw = localStorage.getItem(`cv-arr-backup-${id}`);
      if (!raw) return;
      await update({ parsed_content: JSON.parse(raw) });
      localStorage.removeItem(`cv-arr-backup-${id}`);
      setArrangeBackup(false);
      setShowArrangement(false);
      toast.success("Reverted to previous arrangement");
    } catch (e) {
      toast.error(`Revert failed: ${e?.message || e}`);
    }
  };

  const hasUncertain = song.parsed_content?.some((l) => l.uncertain);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(song.raw_content || "");
      toast.success("Chord sheet copied");
    } catch {
      toast.error("Your browser blocked copying");
    }
  };

  const handleShare = async () => {
    setSharingLink(true);
    try {
      const token = await createSongShare(song);
      const url = shareUrl(token);
      setShareLink(url);
      if (navigator.share) {
        try {
          await navigator.share({ title: song.title, url });
        } catch {
          /* cancelled */
        }
      } else {
        try {
          await navigator.clipboard.writeText(url);
          toast.success("Share link copied");
        } catch {
          /* clipboard blocked: the link is shown on the page */
        }
      }
    } catch (e) {
      toast.error(e.message || "Could not create share link");
    } finally {
      setSharingLink(false);
    }
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      const keyLabel = displayKey
        ? `${displayKey}${transpose.capo > 0 ? ` (capo ${transpose.capo})` : ""}`
        : null;
      await exportSongToDocx(song, shapeSemitones, shapeKey, keyLabel);
    } catch (e) {
      console.error("Docx export failed:", e);
      toast.error("DOCX export failed");
    } finally {
      setExportingDocx(false);
    }
  };

  const handleExportPDF = async () => {
    setExporting(true);
    let container = null;
    let root = null;
    try {
      container = createPrintContainer();
      // Render a PrintableSongSheet into the container
      root = createRoot(container);
      root.render(
        <PrintableSongSheet
          song={song}
          semitones={shapeSemitones}
          targetKey={shapeKey}
          keyLabel={
            displayKey
              ? `${displayKey}${transpose.capo > 0 ? ` (capo ${transpose.capo})` : ""}`
              : null
          }
        />,
      );
      // Wait for render
      await new Promise((r) => setTimeout(r, 300));
      await exportSongToPDF(
        song.title,
        displayKey || song.original_key,
        container,
      );
    } catch (e) {
      console.error("PDF export failed:", e);
      toast.error("PDF export failed");
    } finally {
      // Always tear down the offscreen render, even when export throws.
      try {
        root?.unmount();
      } catch { /* already unmounted */ }
      container?.remove();
      setExporting(false);
    }
  };

  const handleAddToSetlist = async () => {
    if (!chosenSetlistId || addingToSetlist) return;
    setAddingToSetlist(true);
    try {
      const slot = await addSongToSetlist(
        chosenSetlistId,
        song.id,
        displayKey || null, // the key on screen, so a transposed view carries over
        transpose.capo,
      );
      const dest =
        setlists.find((s) => s.id === chosenSetlistId)?.name || "setlist";
      setAddToSetlistOpen(false);
      setChosenSetlistId("");
      toast.success(
        `Added to ${dest}${slot.repeat ? " again" : ""}${displayKey ? ` in ${displayKey}` : ""}`,
      );
    } catch (e) {
      toast.error(e.message || "Could not add to setlist");
    } finally {
      setAddingToSetlist(false);
    }
  };

  return (
    <div
      className={`${guideBeside ? "max-w-6xl" : hasSections ? "max-w-5xl" : "max-w-4xl"} mx-auto space-y-4 ${
        // Keep the chart clear of the docked electric part.
        showPerform && stageEg ? "pb-[40vh] sm:pb-0 sm:pr-[380px]" : ""
      }`}
      // The end of the song can be scrolled clear of the practice player.
      style={{ marginBottom: "var(--practice-bar-h, 0px)" }}
    >
      <div className='no-print flex items-center justify-between gap-4'>
        <BackLink
          fallback='/'
          className='inline-flex items-center gap-1.5 text-sm text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] transition-colors'
        />
        {/* Taller than the link: the margin keeps it from making the row so. */}
        <div className='-my-2'>
          <ColumnPicker
            value={askedColumns(twoColumn)}
            onChange={setTwoColumn}
            {...columnsNow}
          />
        </div>
      </div>

      {/* ── Song Header ───────────────────────────────────────────── */}
      <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-3'>
        <div className='min-w-[12rem] flex-1'>
          <div className='flex items-center gap-2'>
            <h1 className='text-2xl font-semibold tracking-tight text-[var(--color-ink)] leading-tight text-balance'>
              {song.title}
            </h1>
            {favorites.enabled && song && (
              <FavoriteStar
                active={favorites.has(song.id)}
                onToggle={() => favorites.toggle(song.id)}
                className='self-center'
              />
            )}
          </div>
          {song.artist && (
            <p className='text-sm text-[var(--color-ink-soft)] mt-0.5'>
              {song.artist}
            </p>
          )}
          {song.tags?.length > 0 && (
            <div className='flex items-center gap-1.5 mt-1.5 flex-wrap'>
              {song.tags.map((tag) => (
                <Badge key={tag} variant='default'>
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Main actions; everything else is in More. Filled means it's on. */}
        <div className='flex flex-wrap items-center gap-2 no-print'>
          <Button
            variant={showPerform ? "primary" : "secondary"}
            size='lg'
            className='px-4'
            aria-pressed={showPerform}
            onClick={() => setShowPerform((p) => !p)}
          >
            <PlayCircle size={16} /> Perform
          </Button>
          <Button
            variant='secondary'
            size='lg'
            className='px-4'
            onClick={() => setShowElectricPanel(true)}
          >
            <Guitar size={16} /> Electric
          </Button>
          <Button
            variant={showPractice ? "primary" : "secondary"}
            size='lg'
            className='px-4'
            aria-pressed={showPractice}
            onClick={() => setShowPractice((p) => !p)}
          >
            <Headphones size={16} /> Practice
          </Button>
          <Button
            variant='secondary'
            size='lg'
            className='px-4'
            onClick={() => setAddToSetlistOpen(true)}
          >
            <ListMusic size={16} /> Add to setlist
          </Button>
          <Menu
            label='More actions'
            trigger={(props) => (
              <Button
                variant='secondary'
                size='icon-lg'
                aria-label='More actions'
                loading={sharingLink || exporting || exportingDocx}
                {...props}
              >
                <MoreHorizontal size={17} />
              </Button>
            )}
          >
            <MenuGroup label='Rehearse'>
              <MenuItem icon={Type} onSelect={() => setShowFontPanel((p) => !p)}>
                Text size and font
              </MenuItem>
              <MenuItem icon={Mic} onSelect={() => setShowRangePanel(true)}>
                Find my singing key
              </MenuItem>
              <MenuItem icon={Music4} onSelect={() => setShowChordPlayer(true)}>
                Play the chords
              </MenuItem>
              <MenuItem icon={Guitar} onSelect={() => setShowVoicingsPanel(true)}>
                Shapes by section
              </MenuItem>
            </MenuGroup>
            <MenuGroup label='Share'>
              <MenuItem icon={Share2} onSelect={handleShare}>
                Share a link
              </MenuItem>
              <MenuItem icon={FileDown} onSelect={handleExportPDF}>
                Save as PDF
              </MenuItem>
              <MenuItem icon={FileText} onSelect={handleExportDocx}>
                Save as Word
              </MenuItem>
              <MenuItem icon={Copy} onSelect={handleCopy}>
                Copy chord sheet
              </MenuItem>
            </MenuGroup>
            <MenuGroup label='Song'>
              {canEdit && (
                <>
                  <MenuItem icon={Edit3} onSelect={() => setIsEditing(true)}>
                    Edit song
                  </MenuItem>
                  <MenuItem icon={ListOrdered} onSelect={() => setShowArrangement(true)}>
                    Rearrange sections
                  </MenuItem>
                  <MenuItem icon={KeyRound} onSelect={handleRedetectKey}>
                    Detect key again
                  </MenuItem>
                </>
              )}
              <MenuItem icon={RefreshCw} onSelect={reload}>
                Refresh
              </MenuItem>
            </MenuGroup>
            {canDelete && (
              <MenuGroup label='Delete'>
                <MenuItem icon={Trash2} danger onSelect={() => setDeleteModal(true)}>
                  Delete song
                </MenuItem>
              </MenuGroup>
            )}
          </Menu>
        </div>
      </div>

      {/* ── Transpose Controls ────────────────────────────────────── */}
      <div className='no-print'>
        <TransposeControls
          originalKey={song.original_key}
          semitones={transpose.semitones}
          capo={transpose.capo}
          onChange={handleTransposeChange}
          nashville={nashville}
          onToggleNashville={() => setNashville(cycleNashville)}
          play={play}
          onPlay={setPlay}
          onOpenVoicings={() => setShowVoicingsPanel(true)}
          hasLeads={!!leads}
        />
      </div>

      {/* ── Share link banner ─────────────────────────────────────── */}
      {shareLink && (
        <div className='no-print flex items-center gap-2 px-3 py-2 bg-[var(--color-accent-soft)] border border-[var(--color-border)] rounded-lg text-xs'>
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

      {/* ── Vocal Range Panel ─────────────────────────────────────── */}
      {showRangePanel && (
        <div className='no-print'>
          <VocalRangeHelper
            songId={id}
            originalKey={song.original_key}
            currentCapo={transpose.capo}
            onApply={(semitones, capo) => {
              setTranspose({ semitones, capo });
              setShowRangePanel(false);
            }}
          />
        </div>
      )}

      {/* ── Save Key Banner ───────────────────────────────────────── */}
      {/* Save key rewrites the song → same as editing (superuser, or leader on
          their own song). Everyone can still transpose freely for viewing;
          only persisting it is gated. */}
      {/* Not offered for the setlist's own key: that is meant for one set. */}
      {canEdit &&
        transpose.semitones !== 0 &&
        transpose.semitones !== fromSetlist?.semitones &&
        song.original_key && (
        <div className='no-print flex items-center justify-between gap-3 px-3 py-2 bg-[var(--color-accent-soft)] border border-[var(--color-border)] rounded-lg'>
          <span className='text-xs text-[var(--color-ink-soft)]'>
            Save <strong className='font-mono'>{displayKey}</strong> as this
            song's key?
          </span>
          <Button
            variant='secondary'
            size='sm'
            loading={savingKey}
            onClick={() => setConfirmSaveKey(true)}
          >
            <KeyRound size={12} /> Save key
          </Button>
        </div>
      )}

      {/* ── Font & Size Panel ─────────────────────────────────────── */}
      {showFontPanel && (
        <div className='no-print flex flex-wrap items-center gap-4 px-3 py-2.5 bg-[var(--color-bg-warm)] border border-[var(--color-border)] rounded-lg'>
          <div className='flex items-center gap-2'>
            <span className='text-sm text-[var(--color-ink-soft)]'>Font</span>
            <Select
              className='w-44 h-7 text-xs'
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>
          <div className='flex items-center gap-2'>
            <span className='text-sm text-[var(--color-ink-soft)]'>Size</span>
            <div className='flex items-center gap-1'>
              <Button
                variant='secondary'
                size='icon-sm'
                onClick={() => setFontSize((s) => Math.max(10, s - 1))}
                disabled={fontSize <= 10}
              >
                <span className='text-xs leading-none'>−</span>
              </Button>
              <span className='w-10 text-center font-mono text-xs'>
                {fontSize}px
              </span>
              <Button
                variant='secondary'
                size='icon-sm'
                onClick={() => setFontSize((s) => Math.min(20, s + 1))}
                disabled={fontSize >= 20}
              >
                <span className='text-xs leading-none'>+</span>
              </Button>
            </div>
          </div>
          <Button variant='ghost' size='sm' className='ml-auto' onClick={() => setShowFontPanel(false)}>
            Done
          </Button>
        </div>
      )}

      {/* ── Uncertain Lines Banner ───────────────────────────────── */}
      {canEdit && hasUncertain && (
        <div className='no-print flex items-center justify-between gap-3 px-3 py-2 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg'>
          <span className='text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5'>
            <AlertTriangle size={12} />
            Not sure if some lines are chords or lyrics. Fix them on the chart,
            or accept them all.
          </span>
          <Button
            variant='secondary'
            size='sm'
            onClick={handleAcceptAllWarnings}
          >
            Accept all
          </Button>
        </div>
      )}

      {/* ── Chord Sheet ───────────────────────────────────────────── */}
      <div className={guideBeside ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6 lg:items-start" : ""}>
      {guideBeside && (
        <aside
          aria-label='Play style notes'
          className='no-print mb-4 lg:mb-0 lg:order-2 lg:sticky lg:top-20 max-h-[45vh] lg:max-h-[calc(100vh-6rem)] overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-4'
        >
          <PlayStyleGuide
            song={song}
            styleId={play.style}
            plan={shapes.plan}
            semitones={shapeSemitones}
            targetKey={shapeKey}
            bpm={song.bpm}
            onClose={() => setPlay({ notes: "off" })}
          />
        </aside>
      )}
      <ChordSheetPage
        song={song}
        semitones={shapeSemitones}
        targetKey={shapeKey}
        askedFor={askedColumns(twoColumn)}
        onColumns={setColumnsNow}
        printRef={printRef}
        onLineTypeOverride={canEdit ? handleLineTypeOverride : null}
        onChordClick={(chord, slot) => setShapeSlot(slot)}
        nashville={nashville}
        voicings={shapesShown}
        shapes={shapes}
        sectionNotes={sectionNotes}
        sectionLeads={play.leads ? leads : null}
        compactList={showPerform && stageEg}
        canSpread={!guideBeside && !(showPerform && stageEg)}
      />
      </div>

      {showArrangement && (
        <ArrangementEditor
          song={song}
          onApply={handleApplyArrangement}
          canRevert={arrangeBackup}
          onRevert={handleRevertArrangement}
          onClose={() => setShowArrangement(false)}
        />
      )}

      {showPerform && (
        <PerformBar
          bpm={bpm}
          onBpmChange={setBpm}
          meter={meter}
          onMeterChange={setMeter}
          song={song}
          egOpen={stageEg}
          onToggleEg={() => setStageEg((v) => !v)}
          onClose={() => setShowPerform(false)}
        />
      )}

      {showPerform && stageEg && (
        <div
          className='no-print fixed right-0 z-20 w-full sm:w-[380px] h-[40vh] sm:h-auto sm:top-14 border border-[var(--color-border)] bg-[var(--color-bg)] shadow-lg'
          style={{
            bottom: "calc(var(--perform-bar-h, 4rem) + var(--practice-bar-h, 0px))",
            maxHeight: "calc(100dvh - 3.5rem - var(--perform-bar-h, 4rem) - var(--practice-bar-h, 0px))",
          }}
        >
          <EgStagePanel
            song={song}
            semitones={transpose.semitones}
            displayKey={displayKey}
            bpm={song.bpm}
            onClose={() => setStageEg(false)}
          />
        </div>
      )}

      {showPractice && (
        <PracticePanel
          song={song}
          songKey={displayKey}
          onSaveReference={
            canEdit ? (reference_url) => update({ reference_url }) : null
          }
          onClose={() => setShowPractice(false)}
        />
      )}

      {showChordPlayer && (
        <ChordPlayer
          chords={songChords}
          sections={songSections}
          bpm={bpm}
          beatsPerBar={beatsIn(meter)}
          raised={showPerform}
          onClose={() => setShowChordPlayer(false)}
        />
      )}

      {showVoicingsPanel && (
        <SongVoicingsPanel
          song={song}
          shapes={shapes}
          onStyleChange={(style) => setPlay({ style })}
          onChange={setShapeSlot}
          onClose={() => setShowVoicingsPanel(false)}
        />
      )}
      {shapeSlot && (
        <SongShapeChooser
          shapes={chooserShapes}
          slot={shapeSlot}
          onSlot={setShapeSlot}
          onClose={() => setShapeSlot(null)}
        />
      )}
      {showElectricPanel && (
        <ElectricGuitarNotesPanel
          song={song}
          semitones={transpose.semitones}
          displayKey={displayKey}
          onClose={() => setShowElectricPanel(false)}
        />
      )}

      {/* ── Add to Setlist Modal ──────────────────────────────────── */}
      <Modal
        isOpen={addToSetlistOpen}
        onClose={() => {
          setAddToSetlistOpen(false);
          setChosenSetlistId("");
        }}
        title='Add to setlist'
      >
        {setlists.length === 0 ? (
          <>
            <p className='text-sm text-[var(--color-ink-soft)] mb-4'>
              No setlists yet. Create one first.
            </p>
            <div className='flex gap-2 justify-end'>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => {
                  setAddToSetlistOpen(false);
                  setChosenSetlistId("");
                }}
              >
                Cancel
              </Button>
              <Button
                variant='primary'
                size='sm'
                onClick={() => {
                  setAddToSetlistOpen(false);
                  navigate("/setlists");
                }}
              >
                <ListMusic size={13} /> Go to Setlists
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className='text-sm text-[var(--color-ink-soft)] mb-4'>
              Add <strong>"{song.title}"</strong>
              {displayKey && (
                <>
                  {" "}
                  in <strong className='font-mono'>{displayKey}</strong>
                </>
              )}{" "}
              to:
            </p>
            <Select
              value={chosenSetlistId}
              onChange={(e) => setChosenSetlistId(e.target.value)}
              className='w-full'
            >
              <option value=''>Choose a setlist…</option>
              {setlists.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <div className='flex gap-2 justify-end mt-5'>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => {
                  setAddToSetlistOpen(false);
                  setChosenSetlistId("");
                }}
              >
                Cancel
              </Button>
              <Button
                variant='primary'
                size='sm'
                loading={addingToSetlist}
                disabled={!chosenSetlistId}
                onClick={handleAddToSetlist}
              >
                <ListMusic size={13} /> Add to setlist
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ── Edit Modal ────────────────────────────────────────────── */}
      {isEditing && (
        <EditSongModal
          song={song}
          onSave={async (updates) => {
            await update(updates);
            setIsEditing(false);
          }}
          onClose={() => setIsEditing(false)}
        />
      )}

      {/* ── Delete Modal ──────────────────────────────────────────── */}
      <Modal
        isOpen={deleteModal}
        onClose={() => setDeleteModal(false)}
        title='Delete song'
      >
        <p className='text-sm text-[var(--color-ink-soft)] mb-5'>
          Are you sure you want to delete <strong>"{song.title}"</strong>? This
          will also remove it from all setlists
          {eg.allParts.some((p) => p.entries.length > 0) &&
            " and delete its electric guitar parts, including ones other people added"}
          . This cannot be undone.
        </p>
        <div className='flex gap-2 justify-end'>
          <Button
            variant='secondary'
            size='sm'
            onClick={() => setDeleteModal(false)}
          >
            Cancel
          </Button>
          <Button
            variant='danger'
            size='sm'
            loading={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await deleteSongRecord(song.id);
                toast.success(`Deleted "${song.title}"`);
                navigate("/");
              } catch (e) {
                toast.error(e.message || "Delete failed");
                setDeleting(false);
                setDeleteModal(false);
              }
            }}
          >
            <Trash2 size={13} /> Delete
          </Button>
        </div>
      </Modal>

      {/* ── Save Key confirmation ─────────────────────────────────── */}
      <Modal
        isOpen={confirmSaveKey}
        onClose={() => setConfirmSaveKey(false)}
        title='Save key'
      >
        <p className='text-sm text-[var(--color-ink-soft)] mb-5'>
          Save <strong className='font-mono'>{displayKey}</strong> as this
          song's key? This rewrites the stored chords for everyone, it replaces
          the original key and can't be undone (you can transpose back and save
          again). Electric guitar parts follow the new key.
        </p>
        <div className='flex gap-2 justify-end'>
          <Button
            variant='secondary'
            size='sm'
            onClick={() => setConfirmSaveKey(false)}
          >
            Cancel
          </Button>
          <Button
            variant='primary'
            size='sm'
            loading={savingKey}
            onClick={handleSaveKey}
          >
            <KeyRound size={13} /> Save key
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ─── Edit Modal ────────────────────────────────────────────────────────────

function EditSongModal({ song, onSave, onClose }) {
  const [title, setTitle] = useState(song.title || "");
  const [artist, setArtist] = useState(song.artist || "");
  const [tags, setTags] = useState(song.tags || []);
  const [rawContent, setRawContent] = useState(song.raw_content || "");
  const [originalKey, setOriginalKey] = useState(song.original_key || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [lookingUpArtist, setLookingUpArtist] = useState(false);
  const [artistLookupMsg, setArtistLookupMsg] = useState("");

  // Live preview of re-parsed content (memoised: parsing every render is slow
  // on long sheets).
  const liveResult = useMemo(
    () => (rawContent.trim() ? ingest(rawContent, title) : null),
    [rawContent, title],
  );

  const isDirty =
    title !== (song.title || "") ||
    artist !== (song.artist || "") ||
    rawContent !== (song.raw_content || "") ||
    originalKey !== (song.original_key || "") ||
    JSON.stringify(tags) !== JSON.stringify(song.tags || []);

  // Backdrop click must not silently throw away edits.
  const handleBackdropClick = () => {
    if (saving) return;
    if (isDirty && !window.confirm("Discard your unsaved changes?")) return;
    onClose();
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setError("Title is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updates = {
        title: title.trim(),
        artist: artist.trim(),
        tags,
        original_key: originalKey || null,
      };
      // Only re-parse when the sheet text actually changed, so saving a
      // metadata-only edit keeps line-type fixes made on the rendered sheet.
      if (rawContent !== (song.raw_content || "")) updates.raw_content = rawContent;
      await onSave(updates);
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <div className='fixed inset-0 z-50 flex items-start justify-center p-4 pt-8 overflow-y-auto'>
      <div
        className='absolute inset-0 bg-black/40 backdrop-blur-sm'
        onClick={handleBackdropClick}
      />
      <div className='relative z-10 bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg shadow-2xl w-full max-w-5xl animate-slide-up'>
        {/* Header */}
        <div className='flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]'>
          <h2 className='text-sm font-semibold text-[var(--color-ink)]'>
            Edit Song
          </h2>
          <div className='flex items-center gap-2'>
            {error && <span className='text-xs text-red-500'>{error}</span>}
            <Button variant='secondary' size='sm' onClick={onClose}>
              <X size={13} /> Cancel
            </Button>
            <Button
              variant='primary'
              size='sm'
              onClick={handleSave}
              loading={saving}
            >
              <Save size={13} /> Save
            </Button>
          </div>
        </div>

        <div className='p-5 space-y-4'>
          {/* Metadata row */}
          <div className='grid grid-cols-2 sm:grid-cols-4 gap-3'>
            <Input
              label='Title *'
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className='sm:col-span-2'
              containerClassName='sm:col-span-2'
            />
            <div className='flex flex-col gap-1'>
              <label className='text-xs font-medium text-[var(--color-ink-soft)] uppercase tracking-wide'>
                Artist
              </label>
              <div className='flex gap-1.5'>
                <input
                  className='flex-1 h-8 px-2.5 text-sm bg-[var(--color-bg)] border border-[var(--color-border)] rounded text-[var(--color-ink)] placeholder-[var(--color-ink-muted)] hover:border-[var(--color-ink-muted)] focus:outline-none focus:border-[var(--color-ink)] transition-colors'
                  value={artist}
                  onChange={(e) => {
                    setArtist(e.target.value);
                    setArtistLookupMsg("");
                  }}
                />
                <Button
                  variant='secondary'
                  size='icon-sm'
                  title='Look up artist'
                  loading={lookingUpArtist}
                  disabled={!title.trim()}
                  onClick={async () => {
                    setLookingUpArtist(true);
                    setArtistLookupMsg("");
                    try {
                      const found = await lookupArtist(title);
                      if (found) {
                        setArtist(found);
                        setArtistLookupMsg("Found");
                      } else setArtistLookupMsg("Not found");
                    } catch {
                      setArtistLookupMsg("Error");
                    } finally {
                      setLookingUpArtist(false);
                    }
                  }}
                >
                  <Search size={13} />
                </Button>
              </div>
              {artistLookupMsg && (
                <p className='text-[10px] text-[var(--color-ink-muted)]'>
                  {artistLookupMsg}
                </p>
              )}
            </div>
            <Input
              label='Key (override)'
              value={originalKey}
              onChange={(e) => setOriginalKey(e.target.value)}
              placeholder='e.g. G'
            />
          </div>

          <div className='flex flex-col gap-1'>
            <label className='text-xs font-medium text-[var(--color-ink-soft)] uppercase tracking-wide'>
              Tags
            </label>
            <TagInput tags={tags} onChange={setTags} />
          </div>

          {/* Editor + Preview */}
          <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
            <Textarea
              label='Chord sheet'
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              className='h-[400px]'
              spellCheck={false}
              hint='Tip: start a line with "!" to add a performance cue, e.g. ! capo 2 here'
            />
            <div className='flex flex-col gap-2'>
              <label className='text-xs font-medium text-[var(--color-ink-soft)] uppercase tracking-wide'>
                Preview
              </label>
              <div className='border border-[var(--color-border)] rounded p-4 h-[400px] overflow-y-auto bg-[var(--color-bg)]'>
                {liveResult ? (
                  <SongRenderer parsedContent={liveResult.parsed_content} />
                ) : (
                  <p className='text-xs text-[var(--color-ink-muted)] italic'>
                    Edit the chord sheet to see changes.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── ChordSheetPage ────────────────────────────────────────────────────────
// The chord sheet, in as many columns as asked for. "auto": see BestColumns.
// askedFor: 'auto' | 1 to 4. onColumns({ room, shown }) says how many would fit and how
// many there are.

// The page header, and a bar at the bottom of the screen.
const PAGE_BARS = 140;

// `wide`: spread past the page's usual width, still centered. Two columns only are when
// "auto" finds the lines too long for them otherwise.
const LAYOUTS = [
  { count: 1 },
  { count: 2 },
  { count: 2, wide: "lg:mx-[calc(50%-min(50vw-1rem,48rem))]" },
  { count: 3, wide: "lg:mx-[calc(50%-min(50vw-1rem,48rem))]" },
  { count: 4, wide: "lg:mx-[calc(50%-min(50vw-1rem,60rem))]" },
];

function ChordSheetPage({
  song,
  semitones,
  targetKey,
  askedFor,
  onColumns,
  printRef,
  onLineTypeOverride,
  onChordClick,
  nashville = false,
  voicings = false,
  shapes = null,
  sectionNotes = null,
  sectionLeads = null,
  compactList = false,
  canSpread = true,
}) {
  const chartRef = React.useRef(null);
  const widestRef = React.useRef(null);
  // LAYOUTS there is room for, and how wide the chart is in each.
  const [fit, setFit] = React.useState({ layouts: [], view: 0 });
  const [best, setBest] = React.useState(0);
  const room = Math.max(1, ...fit.layouts.map((l) => l.count));
  const { count: columns, wide } =
    askedFor === "auto"
      ? (fit.layouts[best] ?? LAYOUTS[0])
      : LAYOUTS.find((l) => l.count === askedFor);

  React.useLayoutEffect(() => {
    const sheet = chartRef.current;
    const page = widestRef.current;
    const row = page.nextElementSibling;
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(sheet);
      const inner = sheet.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      const around = row.offsetWidth - inner; // the section list and padding
      const layouts = LAYOUTS.map((l, i) => ({ ...l, width: page.children[i].offsetWidth - around })).filter(
        ({ count, width }) => flowColumnsThatFit(width) >= count,
      );
      const view = document.documentElement.clientHeight - PAGE_BARS;
      const next = { layouts, view };
      setFit((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    [...page.children, row, sheet].forEach((el) => observer.observe(el));
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  React.useLayoutEffect(() => onColumns({ room, shown: Math.min(columns, room) }), [onColumns, room, columns]);

  const spread = (by) => (canSpread && by) || "";

  return (
    <div className='min-w-0'>
    <div ref={widestRef} aria-hidden='true'>
      {LAYOUTS.map((l, i) => (
        <div key={i} className={spread(l.wide)} />
      ))}
    </div>
    {/* On phones the list goes out to the edge of the screen, to leave the chart its width. */}
    <div className={`flex gap-1 sm:gap-3 -ml-4 sm:ml-0 ${spread(wide)}`}>
    <SectionRail
      key={song.id}
      content={song.parsed_content}
      chartRef={chartRef}
      columns={columns}
      compact={compactList}
    />
    <div
      ref={printRef}
      className='relative flex-1 min-w-0 border border-[var(--color-border)] rounded-lg bg-[var(--color-bg)] overflow-hidden'
    >
      {askedFor === "auto" && room > 1 && (
        <BestColumns
          layouts={fit.layouts}
          view={fit.view}
          onBest={setBest}
          tappable={!!onChordClick}
          parsedContent={song.parsed_content}
          semitones={semitones}
          targetKey={targetKey}
          nashville={nashville}
          voicings={voicings}
          shapes={shapes}
          sectionNotes={sectionNotes}
          sectionLeads={sectionLeads}
        />
      )}
      <div ref={chartRef} className='p-4 sm:p-8'>
        {/* One column sits in the middle as a block: its lines still start together. */}
        <div className={columns > 1 ? "" : "w-fit max-w-full mx-auto"}>
        <SongRenderer
          parsedContent={song.parsed_content}
          semitones={semitones}
          targetKey={targetKey}
          columns={columns}
          onLineTypeOverride={onLineTypeOverride}
          onChordClick={onChordClick}
          nashville={nashville}
          voicings={voicings}
          shapes={shapes}
          sectionNotes={sectionNotes}
          sectionLeads={sectionLeads}
        />
        </div>
      </div>
    </div>
    </div>
    </div>
  );
}
