import { keyChoices, relativeKey } from "../../lib/shift";

/** Twelve keys, each with the minor key that shares its notes. */
export default function KeyPicker({ value, onChange, disabled = false }) {
  return (
    <div role='group' aria-label='Play in' className='grid grid-cols-6 sm:grid-cols-12 gap-1'>
      {keyChoices().map((key) => (
        <button
          key={key}
          type='button'
          aria-pressed={value === key}
          aria-label={`${key}, or ${relativeKey(key)}`}
          disabled={disabled}
          onClick={() => onChange(key)}
          className={`min-h-[44px] rounded border flex flex-col items-center justify-center leading-tight transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            value === key
              ? "bg-[var(--color-ink)] text-[var(--color-bg)] border-[var(--color-ink)]"
              : "border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] enabled:hover:border-[var(--color-ink)]"
          }`}
        >
          <span className='text-sm font-semibold'>{key}</span>
          <span className='text-[11px] opacity-70'>{relativeKey(key)}</span>
        </button>
      ))}
    </div>
  );
}
