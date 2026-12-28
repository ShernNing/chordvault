import { Columns3 } from "lucide-react";
import { Segmented } from "../ui/Menu";
import { MOST_COLUMNS } from "../../lib/stageColumns";

const COUNTS = Array.from({ length: MOST_COLUMNS }, (_, i) => i + 1);

/**
 * How many columns the chart is in. `room` is how many fit: more can't be picked, and
 * a saved choice of more shows as what is really there. On "auto", `shown` is the number
 * it came to.
 * Hidden on phones held upright, which never have room for two.
 */
export default function ColumnPicker({ value, onChange, room, shown }) {
  return (
    <div className='hidden sm:flex items-center gap-1.5'>
      <Columns3 size={15} aria-hidden='true' className='text-[var(--color-ink-soft)]' />
      <Segmented
        label='Columns'
        options={[
          {
            id: "auto",
            label: value === "auto" && room > 1 ? `Auto (${shown})` : "Auto",
            hint: "Whole sections on screen, with the least scrolling",
          },
          ...COUNTS.map((n) => ({
            id: n,
            label: n,
            disabled: n > room,
            hint: n > room ? "Not enough room" : n === 1 ? "One column" : `${n} columns`,
          })),
        ]}
        value={value === "auto" ? value : Math.min(value, room)}
        onChange={onChange}
      />
    </div>
  );
}
