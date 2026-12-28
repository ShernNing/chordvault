import { COLUMN_GAP } from "../../lib/stageColumns";

const MID = COLUMN_GAP / 2;
const FROM = 8; // from the edges of the gap
const TO = COLUMN_GAP - 8;
const LINE = 10; // about the middle of a line of text
const BEND = 8;

/**
 * Faint lines in the gaps between columns, showing where reading goes: from the foot of
 * one column up to the top of the next. `turns` is `[{ left, from, to }]`: where the gap
 * starts (any CSS length), the foot and the top, in px from the box this is in.
 */
export default function ColumnTurns({ turns }) {
  return turns.map(({ left, from, to }, i) => {
    const height = Math.max(from - to, 2 * LINE);
    const foot = height - LINE;
    const line =
      foot - LINE > 2 * BEND
        ? `M${FROM} ${foot} H${MID - BEND} Q${MID} ${foot} ${MID} ${foot - BEND} V${LINE + BEND} Q${MID} ${LINE} ${MID + BEND} ${LINE} H${TO}`
        : `M${FROM} ${LINE} H${TO}`;
    return (
      <svg
        key={i}
        aria-hidden='true'
        width={COLUMN_GAP}
        height={height}
        className='absolute pointer-events-none text-[var(--color-ink-soft)] opacity-40'
        style={{ left, top: to }}
        fill='none'
        stroke='currentColor'
        strokeWidth='1.25'
        strokeLinecap='round'
        strokeLinejoin='round'
      >
        <path d={line} />
        <path d={`M${TO - 4} ${LINE - 4} L${TO} ${LINE} L${TO - 4} ${LINE + 4}`} />
      </svg>
    );
  });
}
