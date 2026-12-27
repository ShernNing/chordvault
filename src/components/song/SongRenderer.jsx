import React, { useState } from "react";
import { AlertTriangle, Save, Undo2 } from "lucide-react";
import { transposeParsedContent } from "../../lib/transposition";
import { annotateNashville, normalizeNashville } from "../../lib/nashville";
import { normalizeSectionHeader, cleanSongTitle } from "../../lib/ingestion";
import StageColumns from "./StageColumns";
import InlineVoicingRow from "./InlineVoicingRow";
import SectionShapes from "../voicings/SectionShapes";
import { ChartLeads } from "./EgEntryView";
import {
  PRINT_SONG_GAP,
  PRINT_COL_GAP,
  PRINT_TWO_COL_LINE_THRESHOLD,
} from "../../lib/printMetrics";

// ─── Column layout helpers ───────────────────────────────────────────────────
// JS-based section splitting so sections never break across columns.
// Fill left column first; only start right column when left overflows.

const SCREEN_COLUMN_HEIGHT = 856; // 920px container − 2×32px padding
const PRINT_COLUMN_HEIGHT = 1000; // ~A4 content area minus song header

function _estimateGroupHeight(group) {
  if (group.type === "pair") return 35; // chord(14) + lyric(17) + gap(4)
  switch (group.line?.type) {
    case "section_header":
      return 38; // text(14) + margin-top(16) + margin-bottom(8)
    case "chord_line":
      return 18;
    case "lyric_line":
      return 17;
    case "annotation":
      return 20;
    case "blank":
      return 16;
    default:
      return 17;
  }
}

function _groupIntoSections(groups) {
  const sections = [];
  let cur = { header: null, groups: [] };
  for (const g of groups) {
    if (g.type === "single" && g.line?.type === "section_header") {
      sections.push(cur);
      cur = { header: g, groups: [] };
    } else {
      cur.groups.push(g);
    }
  }
  sections.push(cur);
  return sections.filter((s) => s.header !== null || s.groups.length > 0);
}

// The pieces a stage column may break between: a heading stays with the line after
// it, and blank lines with the one before. `section` counts headings, from 0.
function _stageUnits(sections) {
  let section = -1;
  return sections.flatMap(({ header, groups }) => {
    if (header) section += 1;
    const units = [{ section, start: true, groups: header ? [header] : [] }];
    let open = true; // still waiting for the first line
    for (const g of groups) {
      if (open || g.line?.type === "blank") units[units.length - 1].groups.push(g);
      else units.push({ section, start: false, groups: [g] });
      if (g.line?.type !== "blank") open = false;
    }
    return units;
  });
}

function _estimateSectionHeight(section, isFirst) {
  // First section has no margin-top on its header
  let h = section.header ? (isFirst ? 22 : 38) : 0;
  for (const g of section.groups) h += _estimateGroupHeight(g);
  return h;
}

function _splitSections(sections, colHeight) {
  const left = [],
    right = [];
  let leftH = 0,
    useRight = false;
  for (let i = 0; i < sections.length; i++) {
    const h = _estimateSectionHeight(sections[i], i === 0);
    if (useRight || (leftH > 0 && leftH + h > colHeight)) {
      useRight = true;
      right.push(sections[i]);
    } else {
      left.push(sections[i]);
      leftH += h;
    }
  }
  return { left, right };
}

function _estimatePrintLineHeight(line) {
  switch (line.type) {
    case "chord_line":
      return 20; // 16px × 1.2 lineHeight = 19.2 → 20
    case "lyric_line":
      return 22; // 19.2 + 2px margin-bottom = 21.2 → 22
    case "annotation":
      return 20; // 13px × 1.2 + 4px margins
    case "blank":
      return 8;
    default:
      return 22;
  }
}

// Strip blank lines between chord→lyric pairs and after section headers.
// Also collapses consecutive blanks to 1 and removes trailing blanks.
function _stripIntraPairBlanks(lines) {
  // Collapse consecutive blanks to 1
  const collapsed = [];
  let lastBlank = false;
  for (const l of lines) {
    if (l.type === "blank") {
      if (!lastBlank) collapsed.push(l);
      lastBlank = true;
    } else {
      collapsed.push(l);
      lastBlank = false;
    }
  }
  // Strip intra-pair and post-header blanks
  const stripped = collapsed.filter((line, i) => {
    if (line.type !== "blank") return true;
    const prev = collapsed[i - 1];
    const next = collapsed[i + 1];
    if (prev?.type === "chord_line" && next?.type === "lyric_line")
      return false;
    if (prev?.type === "lyric_line" && next?.type === "chord_line")
      return false;
    if (prev?.type === "section_header") return false;
    return true;
  });
  // Remove trailing blanks
  while (stripped.length > 0 && stripped[stripped.length - 1].type === "blank")
    stripped.pop();
  return stripped;
}

function _groupPrintSections(lines) {
  const sections = [];
  let cur = { header: null, lines: [] };
  for (const l of lines) {
    if (l.type === "section_header") {
      sections.push(cur);
      cur = { header: l, lines: [] };
    } else {
      cur.lines.push(l);
    }
  }
  sections.push(cur);
  return sections.filter((s) => s.header !== null || s.lines.length > 0);
}

function _estimatePrintSectionHeight(section, isFirst) {
  // first header: 16px × 1.2 + 2px margin-bottom = 21.2 → 22
  // non-first header: 19.2 + 8px margin-top + 2px margin-bottom = 29.2 → 30
  let h = section.header ? (isFirst ? 22 : 30) : 0;
  for (const l of section.lines) h += _estimatePrintLineHeight(l);
  return h;
}

function _splitPrintSections(sections) {
  const left = [],
    right = [];
  let leftH = 0,
    useRight = false;
  for (let i = 0; i < sections.length; i++) {
    const h = _estimatePrintSectionHeight(sections[i], i === 0);
    if (useRight || (leftH > 0 && leftH + h > PRINT_COLUMN_HEIGHT)) {
      useRight = true;
      right.push(sections[i]);
    } else {
      left.push(sections[i]);
      leftH += h;
    }
  }
  return { left, right };
}

// Estimate total print height of a song at half-page column width.
// Title: 19px × 1.2 lineHeight + 8px margin-bottom = 30.8 → 31px
// eslint-disable-next-line react-refresh/only-export-components -- shared print-height helper, intentionally co-located
export function estimateSongPrintHeight(parsedContent) {
  const content = _stripIntraPairBlanks(parsedContent || []);
  const sections = _groupPrintSections(content);
  const bodyH = sections.reduce(
    (h, s, i) => h + _estimatePrintSectionHeight(s, i === 0),
    0,
  );
  return 31 + bodyH;
}

// ─── SongRenderer ────────────────────────────────────────────────────────────

// A scale-degree numeral with its quality/extension shrunk to a superscript, so
// 'G2' shows as a 1 with a small raised 2, never the ambiguous "12".
function NashNum({ parts }) {
  if (!parts) return null;
  return (
    <>
      {parts.degree}
      {parts.quality && <span className='chord-ext'>{parts.quality}</span>}
    </>
  );
}

// True when the line carries Nashville numbers stacked above chords ('both' mode).
function hasNashvilleStack(line, mode) {
  return mode === "both" && !!line?.tokens?.some((t) => t.nashville != null);
}

// A chord token's visible content, by Nashville display mode:
//   'numbers' → the number replaces the chord name inline
//   'both'    → the number floats above the chord name (see .chord-stack), so the
//               chord text keeps its monospace width and stays aligned to the lyric
function tokenInner(t, mode) {
  if (t.nashville == null || mode === "off") return t.text;
  if (mode === "numbers") return <NashNum parts={t.nashville} />;
  return (
    <span className='chord-stack'>
      <span className='chord-nash'>
        <NashNum parts={t.nashville} />
      </span>
      {t.text}
    </span>
  );
}

// Render chord-line text. When `onChordClick` is supplied, each chord token is
// rendered as a clickable button, used to open the voicings drawer. Clicks
// always carry the real chord name (t.text), even in Nashville modes.
function renderChordTextInline(line, onChordClick, mode = "off", lineIndex = null) {
  if (!line) return "";
  const hasNash =
    mode !== "off" && !!line.tokens?.some((t) => t.nashville != null);
  // Fast path: plain string only when there's nothing interactive or numbered.
  if (!line.tokens || (!onChordClick && !hasNash)) {
    return line.tokens
      ? line.tokens
          .map((t) => " ".repeat(t.leadingSpaces || 0) + t.text)
          .join("")
      : line.raw || "";
  }
  return line.tokens.map((t, i) => (
    <React.Fragment key={i}>
      {" ".repeat(t.leadingSpaces || 0)}
      {onChordClick ? (
        <button
          type='button'
          className='chord-token-btn'
          onClick={() => onChordClick(t.text, `${lineIndex}:${i}`)}
        >
          {tokenInner(t, mode)}
        </button>
      ) : (
        <span className='chord-token'>{tokenInner(t, mode)}</span>
      )}
    </React.Fragment>
  ));
}

export default function SongRenderer({
  parsedContent,
  semitones = 0,
  targetKey = null,
  twoColumn = false,
  printMode = false,
  onLineTypeOverride = null,
  onChordClick = null,
  fontSize = 14,
  nashville = false,
  voicings = false,
  shapes = null,
  sectionNotes = null,
  sectionLeads = null,
  // On stage: two columns, a screenful of this many px at a time (see StageColumns).
  stageView = null,
  onStageLayout = null,
}) {
  const [overrides, setOverrides] = useState({});
  // Screen only. `shapes` comes from useSongShapes and is keyed by the same
  // "lineIndex:tokenIndex" slots as the content drawn here.
  const showVoicings = voicings && !!shapes && !printMode;

  const transposed =
    semitones !== 0
      ? transposeParsedContent(parsedContent, semitones, targetKey)
      : parsedContent;
  const nashMode = normalizeNashville(nashville);
  const content =
    nashMode !== "off" && targetKey
      ? annotateNashville(transposed, targetKey, nashMode)
      : transposed;

  if (!content || content.length === 0) {
    return (
      <div className='chord-sheet text-[var(--color-ink-muted)] text-xs italic py-4'>
        No content to display.
      </div>
    );
  }

  const handleOverride = (index, newType) => {
    setOverrides((prev) => ({ ...prev, [index]: newType }));
    onLineTypeOverride?.(index, newType);
  };

  const voicingRow = (line, lineIndex) =>
    showVoicings ? (
      <InlineVoicingRow
        line={line}
        lineIndex={lineIndex}
        lookup={shapes.lookup}
        onStep={shapes.step}
        onOpen={onChordClick ? (slot) => onChordClick(shapes.lookup(slot)?.chord, slot) : null}
      />
    ) : null;

  // Style and set for the section headed on this line (null: before any heading).
  const sectionShapes = (lineIndex) => {
    const section = showVoicings
      ? shapes.voiced.find((s) => s.line === lineIndex)
      : null;
    return section ? <SectionShapes section={section} shapes={shapes} /> : null;
  };

  // Pair adjacent chord+lyric lines into a single block
  const groups = [];
  let i = 0;
  while (i < content.length) {
    const line = content[i];
    const effectiveType = overrides[i] || line.type;

    // Skip blank lines immediately after a section header or between chord/lyric pairs
    if (effectiveType === "blank") {
      const prev = groups[groups.length - 1];
      if (prev?.type === "single" && prev.line.type === "section_header") {
        i++;
        continue;
      }
      // Skip blank between pairs (lyric → chord): peek at next non-blank
      if (prev?.type === "pair") {
        let j = i + 1;
        while (
          j < content.length &&
          (overrides[j] || content[j].type) === "blank"
        )
          j++;
        if (
          j < content.length &&
          (overrides[j] || content[j].type) === "chord_line"
        ) {
          i++;
          continue;
        }
      }
    }

    if (effectiveType === "chord_line") {
      // Skip past any blank lines to find a lyric partner
      let j = i + 1;
      while (
        j < content.length &&
        (overrides[j] || content[j].type) === "blank"
      )
        j++;
      if (
        j < content.length &&
        (overrides[j] || content[j].type) === "lyric_line"
      ) {
        const lyricType = overrides[j] || content[j].type;
        groups.push({
          type: "pair",
          chord: { ...line, type: effectiveType },
          lyric: { ...content[j], type: lyricType },
          chordIndex: i,
          lyricIndex: j,
        });
        i = j + 1;
        continue;
      }
    }
    groups.push({
      type: "single",
      line: { ...line, type: effectiveType },
      index: i,
    });
    i++;
  }

  const getKey = (g) =>
    g.type === "pair" ? `p${g.chordIndex}` : `s${g.index}`;

  const renderGroup = (group) => {
    if (group.type === "pair") {
      const { chord, lyric, chordIndex } = group;
      const chordContent = renderChordTextInline(
        chord,
        !printMode ? onChordClick : null,
        nashMode,
        chordIndex,
      );
      return (
        <div
          key={getKey(group)}
          className={`chord-lyric-pair ${chord.uncertain ? "uncertain-line" : ""}`}
        >
          <span
            className={`chord-line ${hasNashvilleStack(chord, nashMode) ? "with-nash" : ""}`}
          >
            {chordContent}
          </span>
          {voicingRow(chord, chordIndex)}
          <span className='lyric-line'>{lyric.text}</span>
          {chord.uncertain && !printMode && onLineTypeOverride && (
            <UncertainOverlay
              label='Chord line?'
              onConfirm={() => handleOverride(chordIndex, "chord_line")}
              onReject={() => handleOverride(chordIndex, "lyric_line")}
            />
          )}
        </div>
      );
    }
    return (
      <RenderLine
        key={getKey(group)}
        line={group.line}
        index={group.index}
        printMode={printMode}
        onOverride={onLineTypeOverride ? handleOverride : null}
        onChordClick={!printMode ? onChordClick : null}
        nashMode={nashMode}
        voicingRow={voicingRow}
        sectionShapes={sectionShapes}
        note={sectionNotes?.get(group.index) ?? null}
        leads={!printMode ? (sectionLeads?.get(group.index) ?? null) : null}
      />
    );
  };

  const barButton =
    "flex items-center gap-1 h-7 px-2.5 rounded border border-[var(--color-border)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:border-[var(--color-ink-muted)] disabled:opacity-40";
  const voicingSaveBar =
    showVoicings && (shapes.customised || shapes.dirty || shapes.undo || shapes.canReset) ? (
      <div className='no-print flex flex-wrap items-center gap-2 mb-3 px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-bg-warm)] text-xs'>
        <span className='text-[var(--color-ink-soft)]' role='status'>
          {shapes.customised ? "Your shapes" : "Suggested shapes"}
          {shapes.dirty ? (
            <span className='text-[var(--color-accent-text)]'> · not saved for the team yet</span>
          ) : shapes.customised ? (
            <span> · saved{shapes.shared ? "" : " on this device"}</span>
          ) : null}
          {shapes.moved.length > 0 && ` · moved to stay close: ${shapes.moved.join(", ")}`}
        </span>
        <div className='flex items-center gap-1.5 ml-auto'>
          {shapes.undo && (
            <button type='button' onClick={shapes.undo} disabled={shapes.saving} className={barButton}>
              <Undo2 size={12} /> Undo
            </button>
          )}
          {shapes.canReset && (
            <button type='button' onClick={shapes.reset} disabled={shapes.saving} className={barButton}>
              Reset
            </button>
          )}
          {shapes.shared && (
            <button
              type='button'
              onClick={shapes.save}
              disabled={!shapes.dirty || shapes.saving}
              className='flex items-center gap-1 h-7 px-2.5 rounded bg-[var(--color-ink)] text-[var(--color-bg)] hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity'
            >
              <Save size={12} /> {shapes.saving ? "Saving…" : "Save shapes"}
            </button>
          )}
        </div>
      </div>
    ) : null;

  if (!twoColumn) {
    return (
      <div className='chord-sheet'>
        {voicingSaveBar}
        {sectionShapes(null)}
        {groups.map(renderGroup)}
      </div>
    );
  }

  // 2-column: group by section, split left-first, render as flex columns
  const sections = _groupIntoSections(groups);
  if (stageView) {
    return (
      <div className='chord-sheet'>
        {voicingSaveBar}
        {sectionShapes(null)}
        <StageColumns
          view={stageView}
          onLayout={onStageLayout}
          units={_stageUnits(sections).map((u) => ({ ...u, node: u.groups.map(renderGroup) }))}
        />
      </div>
    );
  }
  const { left, right } = _splitSections(
    sections,
    SCREEN_COLUMN_HEIGHT * (12 / Math.max(fontSize, 10)),
  );

  const renderCol = (colSections) =>
    colSections.flatMap((section) =>
      (section.header
        ? [section.header, ...section.groups]
        : section.groups
      ).map(renderGroup),
    );

  return (
    <div className='chord-sheet'>
      {voicingSaveBar}
      {sectionShapes(null)}
      <div className='flex gap-8'>
        <div className='flex-1 min-w-0'>{renderCol(left)}</div>
        <div className='flex-1 min-w-0'>{renderCol(right)}</div>
      </div>
    </div>
  );
}

function RenderLine({
  line,
  index,
  printMode,
  onOverride,
  onChordClick,
  nashMode = "off",
  voicingRow = null,
  sectionShapes = null,
  note = null,
  leads = null,
}) {
  switch (line.type) {
    case "section_header":
      return (
        <React.Fragment key={index}>
        <div className='section-header'>
          {normalizeSectionHeader(line.text)}
          {note && (
            <span className='section-play no-print'>
              {note.tags.length > 0 && <b>{note.tags.join(" · ")}. </b>}
              {note.text}
            </span>
          )}
          {leads && <ChartLeads leads={leads} />}
        </div>
        {sectionShapes?.(index)}
        </React.Fragment>
      );

    case "chord_line":
      return (
        <ChordLineRender
          key={index}
          line={line}
          index={index}
          printMode={printMode}
          onOverride={onOverride}
          onChordClick={onChordClick}
          nashMode={nashMode}
          voicingRow={voicingRow}
        />
      );

    case "lyric_line":
      return (
        <LyricLineRender
          key={index}
          line={line}
          index={index}
          printMode={printMode}
          onOverride={onOverride}
        />
      );

    case "blank":
      return <div key={index} className='blank-line' />;

    case "instruction":
      return (
        <div key={index} className='instruction-line'>
          {line.text}
        </div>
      );

    case "annotation":
      return (
        <div key={index} className='annotation-line'>
          {line.text}
        </div>
      );

    default:
      return (
        <div key={index} className='lyric-line'>
          {line.text}
        </div>
      );
  }
}

function ChordLineRender({
  line,
  index,
  printMode,
  onOverride,
  onChordClick,
  nashMode = "off",
  voicingRow = null,
}) {
  const chordContent = renderChordTextInline(
    line,
    !printMode ? onChordClick : null,
    nashMode,
    index,
  );

  return (
    <div
      className={`chord-lyric-pair ${line.uncertain ? "uncertain-line" : ""}`}
    >
      <span
        className={`chord-line ${hasNashvilleStack(line, nashMode) ? "with-nash" : ""}`}
      >
        {chordContent}
      </span>
      {voicingRow?.(line, index)}
      {line.uncertain && !printMode && onOverride && (
        <UncertainOverlay
          label='Chord line?'
          onConfirm={() => onOverride(index, "chord_line")}
          onReject={() => onOverride(index, "lyric_line")}
        />
      )}
    </div>
  );
}

function LyricLineRender({ line, index, printMode, onOverride }) {
  return (
    <div className={`${line.uncertain ? "uncertain-line" : ""}`}>
      <span className='lyric-line'>{line.text}</span>
      {line.uncertain && !printMode && onOverride && (
        <UncertainOverlay
          label='Lyric line?'
          onConfirm={() => onOverride(index, "lyric_line")}
          onReject={() => onOverride(index, "chord_line")}
        />
      )}
    </div>
  );
}

function UncertainOverlay({ label, onConfirm, onReject }) {
  return (
    <div className='inline-flex items-center gap-1 ml-2 align-middle'>
      <AlertTriangle size={10} className='text-amber-500' />
      <span className='text-[10px] text-amber-600 dark:text-amber-400'>
        Did we get this right?
      </span>
      <button
        onClick={onConfirm}
        className='text-[10px] px-1 py-0 border border-amber-400 text-amber-700 rounded hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900 transition-colors'
      >
        ✓ {label}
      </button>
      <button
        onClick={onReject}
        className='text-[10px] px-1 py-0 border border-[var(--color-border)] text-[var(--color-ink-muted)] rounded hover:bg-[var(--color-bg-warm)] transition-colors'
      >
        ✗ Other
      </button>
    </div>
  );
}

// ─── Print components ────────────────────────────────────────────────────────

const PRINT_WRAPPER_STYLE = {
  width: "794px",
  padding: "12px 24px 24px",
  backgroundColor: "#ffffff",
  color: "#000000",
  fontFamily: "Arial, sans-serif",
  fontSize: "16px",
};

// Print geometry (PRINT_SONG_GAP, column widths, page budget) lives in
// src/lib/printMetrics.js, shared with the measure pass and the packer.
//
// `scale` (default 1) on the print components below shrinks every font size,
// margin and spacer proportionally. The export measure pass
// (src/lib/printMeasure.jsx) sets it only when a song would otherwise overflow
// its page; the measured height is taken at the same scale, so measure/render
// parity holds. Column widths and gaps never scale.
const px = (n, scale) => `${n * scale}px`;

function PrintSongHeader({ song, keyLabel, songNumber, scale = 1 }) {
  return (
    <div style={{ marginBottom: px(8, scale) }}>
      <span
        style={{
          fontFamily: "Arial, sans-serif",
          fontSize: px(19, scale),
          fontWeight: "700",
          lineHeight: "1.3",
          color: "#000000",
          display: "block",
          wordBreak: "break-word",
        }}
      >
        {[
          songNumber != null ? `${songNumber}.` : null,
          cleanSongTitle(song.title),
          song.artist ? `- ${song.artist}` : null,
          keyLabel ? `(${keyLabel})` : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </span>
    </div>
  );
}

// `data-print-section` / `data-print-line` let the measure pass read section
// heights and natural line widths straight from the DOM.
function PrintSection({ section, sectionKey, scale = 1 }) {
  return (
    <div key={sectionKey} data-print-section=''>
      {section.header && <PrintLine line={section.header} scale={scale} />}
      {section.lines.map((line, li) => (
        <PrintLine key={li} line={line} scale={scale} />
      ))}
    </div>
  );
}

// A full-width song sheet with no page wrapper, optionally split into two
// internal columns. Used both as a `full` band inside PrintPage and (wrapped)
// as a standalone sheet.
//
// `splitAt` — chosen by the setlist measure pass from MEASURED section heights:
//   0     → single column
//   k > 0 → two columns, first k sections on the left (balanced split)
//   undefined (standalone single-song export) → legacy rule: split when the
//   song has more than PRINT_TWO_COL_LINE_THRESHOLD non-blank lines, using
//   estimated section heights.

// INVARIANT (printLayout.test.jsx): must return a SINGLE root element. As a
// fragment, its children become separate flex items inside PrintPage's
// PRINT_SONG_GAP band stack — the gap lands between the song title and its first
// chords, and the rendered height exceeds the block-context measurement, so
// packPages overfills pages and songs get sliced across PDF page boundaries.
export function SongSheetBody({
  song,
  semitones,
  targetKey,
  keyLabel,
  songNumber,
  splitAt,
  scale = 1,
}) {
  const content =
    semitones !== 0
      ? transposeParsedContent(song.parsed_content, semitones, targetKey)
      : song.parsed_content;

  const sections = _groupPrintSections(_stripIntraPairBlanks(content || []));
  let left, right;
  if (splitAt === undefined) {
    const nonBlankLines = (content || []).filter(
      (l) => l.type !== "blank",
    ).length;
    if (nonBlankLines > PRINT_TWO_COL_LINE_THRESHOLD)
      ({ left, right } = _splitPrintSections(sections));
  } else if (splitAt > 0 && splitAt < sections.length) {
    left = sections.slice(0, splitAt);
    right = sections.slice(splitAt);
  }

  if (!left) {
    return (
      <div>
        <PrintSongHeader
          song={song}
          keyLabel={keyLabel}
          songNumber={songNumber}
          scale={scale}
        />
        {sections.map((s, si) => (
          <PrintSection key={si} section={s} sectionKey={si} scale={scale} />
        ))}
      </div>
    );
  }

  return (
    <div>
      <PrintSongHeader
        song={song}
        keyLabel={keyLabel}
        songNumber={songNumber}
        scale={scale}
      />
      <div style={{ display: "flex", gap: `${PRINT_COL_GAP}px` }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {left.map((s, si) => (
            <PrintSection key={si} section={s} sectionKey={si} scale={scale} />
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {right.map((s, si) => (
            <PrintSection
              key={1000 + si}
              section={s}
              sectionKey={1000 + si}
              scale={scale}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PrintableSongSheet(props) {
  return (
    <div style={PRINT_WRAPPER_STYLE}>
      <SongSheetBody {...props} />
    </div>
  );
}

// Two short songs side by side on one page (used by setlist PDF export)
export function TwoPrintableSongSheets({
  song1,
  semitones1,
  targetKey1,
  keyLabel1,
  songNumber1,
  song2,
  semitones2,
  targetKey2,
  keyLabel2,
  songNumber2,
}) {
  const renderSong = (song, semitones, targetKey, keyLabel, songNumber) => {
    const content =
      semitones !== 0
        ? transposeParsedContent(song.parsed_content, semitones, targetKey)
        : song.parsed_content;
    const sections = _groupPrintSections(_stripIntraPairBlanks(content || []));
    return (
      <div style={{ flex: 1, minWidth: 0 }}>
        <PrintSongHeader
          song={song}
          keyLabel={keyLabel}
          songNumber={songNumber}
        />
        {sections.map((s, si) => (
          <PrintSection key={si} section={s} sectionKey={si} />
        ))}
      </div>
    );
  };

  return (
    <div style={PRINT_WRAPPER_STYLE}>
      <div style={{ display: "flex", gap: "32px" }}>
        {renderSong(song1, semitones1, targetKey1, keyLabel1, songNumber1)}
        {renderSong(song2, semitones2, targetKey2, keyLabel2, songNumber2)}
      </div>
    </div>
  );
}

// Song rendered inside a column, no page wrapper, no internal 2-col split
export function SingleSongForColumn({
  song,
  semitones,
  targetKey,
  keyLabel,
  songNumber,
  scale = 1,
}) {
  const content =
    semitones !== 0
      ? transposeParsedContent(song.parsed_content, semitones, targetKey)
      : song.parsed_content;
  const sections = _groupPrintSections(_stripIntraPairBlanks(content || []));
  return (
    <div>
      <PrintSongHeader
        song={song}
        keyLabel={keyLabel}
        songNumber={songNumber}
        scale={scale}
      />
      {sections.map((s, si) => (
        <PrintSection key={si} section={s} sectionKey={si} scale={scale} />
      ))}
    </div>
  );
}

// A `cols` band: narrow songs in up to two half-width columns, left filled
// first. Renders a single column (no flex split) when the right column is empty.
function ColsBand({ left, right }) {
  const hasTwoColumns = right && right.length > 0;
  const columnStyle = {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: `${PRINT_SONG_GAP}px`,
  };
  return (
    <div
      style={hasTwoColumns ? { display: "flex", gap: `${PRINT_COL_GAP}px` } : {}}
    >
      <div style={{ ...(hasTwoColumns ? { flex: 1 } : {}), ...columnStyle }}>
        {left.map((item, i) => (
          <SingleSongForColumn key={i} {...item} />
        ))}
      </div>
      {hasTwoColumns && (
        <div style={{ flex: 1, ...columnStyle }}>
          {right.map((item, i) => (
            <SingleSongForColumn key={i} {...item} />
          ))}
        </div>
      )}
    </div>
  );
}

// A segment divider heading printed above the songs of a new segment: big
// bold uppercase label with a thick rule under the text only (not full page
// width). Root must stay a block div — flex items blockify an inline-block
// root, which would stretch the rule across the page again — with the
// inline-block span carrying the border (single-root invariant, see
// printLayout.test.jsx).
export function SegmentHeading({ label }) {
  // Negative marginBottom pulls the heading's own song closer than the full
  // PRINT_SONG_GAP band gap (a heading belongs WITH its segment's first song).
  // This only shrinks the rendered height vs the packer's estimate — the safe
  // direction (a page can never overflow), so measure/render parity holds.
  return (
    <div style={{ marginTop: "4px", marginBottom: "-16px" }}>
      <span
        style={{
          display: "inline-block",
          fontFamily: "Arial, sans-serif",
          fontSize: "20px",
          fontWeight: "700",
          lineHeight: "1.3",
          color: "#000000",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          borderBottom: "4px solid #000000",
          paddingBottom: "8px",
        }}
      >
        {label}
      </span>
    </div>
  );
}

// One printed A4 page: an ordered vertical stack of bands from packPages().
// `cols` bands render as two-column regions; `full` bands render one wide song;
// `heading` bands render a segment divider heading.
export function PrintPage({ bands }) {
  return (
    <div style={PRINT_WRAPPER_STYLE}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: `${PRINT_SONG_GAP}px`,
        }}
      >
        {bands.map((band, bi) => {
          if (band.type === "heading")
            return <SegmentHeading key={bi} label={band.label} />;
          if (band.type === "full")
            return <SongSheetBody key={bi} {...band.item} />;
          return <ColsBand key={bi} left={band.left} right={band.right} />;
        })}
      </div>
    </div>
  );
}

// Chord lines are `white-space: pre` (never wrap — chord positions matter), so
// the measure pass keeps them inside their column by pixel width. Wrappable
// lines get `overflowWrap: anywhere` so even an unbroken word can never bleed
// past the column edge.
function PrintLine({ line, scale = 1 }) {
  const sectionStyle = {
    fontFamily: "Arial, sans-serif",
    fontSize: px(16, scale),
    fontWeight: "700",
    color: "#000000",
    lineHeight: "1.2",
    marginTop: px(8, scale),
    marginBottom: px(2, scale),
    display: "block",
    overflowWrap: "anywhere",
  };

  const chordStyle = {
    fontFamily: "Arial, sans-serif",
    fontSize: px(16, scale),
    fontWeight: "700",
    color: "#000000",
    whiteSpace: "pre",
    display: "block",
    lineHeight: "1.2",
    marginBottom: "0",
  };

  const lyricStyle = {
    fontFamily: "Arial, sans-serif",
    fontSize: px(16, scale),
    fontWeight: "400",
    color: "#000000",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    display: "block",
    lineHeight: "1.2",
    marginBottom: px(2, scale),
  };

  const annotationStyle = {
    fontFamily: "Arial, sans-serif",
    fontSize: px(13, scale),
    fontWeight: "700",
    fontStyle: "italic",
    color: "#555555",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    display: "block",
    lineHeight: "1.2",
    marginTop: px(2, scale),
    marginBottom: px(2, scale),
  };

  switch (line.type) {
    case "section_header":
      return (
        <span style={sectionStyle} data-print-line='section_header'>
          {normalizeSectionHeader(line.text)}
        </span>
      );

    case "annotation":
      return (
        <span style={annotationStyle} data-print-line='annotation'>
          {`→ ${line.text}`}
        </span>
      );

    case "chord_line": {
      const text = line.tokens
        ? line.tokens
            .map((t) => " ".repeat(t.leadingSpaces || 0) + t.text)
            .join("")
        : line.raw || "";
      return (
        <span style={chordStyle} data-print-line='chord_line'>
          {text}
        </span>
      );
    }

    case "lyric_line":
      return (
        <span style={lyricStyle} data-print-line='lyric_line'>
          {line.text}
        </span>
      );

    case "blank":
      return <div style={{ height: px(8, scale) }} />;

    default:
      return (
        <span style={lyricStyle} data-print-line='lyric_line'>
          {line.text}
        </span>
      );
  }
}
