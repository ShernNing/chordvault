import { METERS } from "../../lib/meter";

/** Time signature picker for the perform bars. */
export default function MeterSelect({ value, onChange }) {
  return (
    <select
      value={value}
      aria-label='Time signature'
      title={
        value === "6/8"
          ? "Time signature. In 6/8 the tempo counts all six beats."
          : "Time signature"
      }
      onChange={(e) => {
        onChange(e.target.value);
        // Keep focus off the menu: it would swallow the next foot pedal press.
        e.target.blur();
      }}
      className='h-8 px-1.5 font-mono text-xs border border-[var(--color-border)] rounded bg-[var(--color-bg)] text-[var(--color-ink)] shrink-0'
    >
      {METERS.map((m) => (
        <option key={m.id} value={m.id}>
          {m.id}
        </option>
      ))}
    </select>
  );
}
