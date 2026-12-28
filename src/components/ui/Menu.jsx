import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'

const CloseContext = createContext(() => {})

/**
 * Button that opens a small panel under itself. Closes on outside click,
 * Escape, or picking a MenuItem. `trigger(props)` renders the button.
 */
export function Popover({ trigger, label, align = 'right', className = '', role = 'dialog', children }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      wrap.current?.querySelector('[aria-haspopup]')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={wrap} className='relative inline-flex'>
      {trigger({
        onClick: () => setOpen((o) => !o),
        'aria-haspopup': role,
        'aria-expanded': open,
        'aria-controls': open ? id : undefined,
      })}
      {open && (
        <CloseContext.Provider value={() => {
          setOpen(false)
          // Back to the button first, so a dialog opened from here returns to it.
          wrap.current?.querySelector('[aria-haspopup]')?.focus()
        }}>
          <div
            id={id}
            role={role}
            aria-label={label}
            className={`absolute top-full mt-1.5 z-50 ${align === 'right' ? 'right-0' : 'left-0'} max-h-[70vh] overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] shadow-xl ${className}`}
          >
            {children}
          </div>
        </CloseContext.Provider>
      )}
    </div>
  )
}

/** A list of actions. Arrow keys, Home and End move between them. */
export function Menu({ children, ...props }) {
  return (
    <Popover {...props} role='menu' className='w-60'>
      <MenuList>{children}</MenuList>
    </Popover>
  )
}

function MenuList({ children }) {
  const ref = useRef(null)
  const items = () => [...(ref.current?.querySelectorAll('[role=menuitem]:not(:disabled)') || [])]
  useEffect(() => { items()[0]?.focus() }, [])
  const onKeyDown = (e) => {
    const list = items()
    const at = list.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    list[(to + list.length) % list.length]?.focus()
  }
  return <div ref={ref} onKeyDown={onKeyDown} className='p-1.5'>{children}</div>
}

export function MenuGroup({ label, children }) {
  return (
    <div role='group' aria-label={label} className='py-1 first:pt-0 last:pb-0 border-t first:border-t-0 border-[var(--color-border)]'>
      {children}
    </div>
  )
}

export function MenuItem({ icon: Icon, onSelect, danger = false, disabled = false, children }) {
  const close = useContext(CloseContext)
  return (
    <button
      type='button'
      role='menuitem'
      disabled={disabled}
      onClick={() => { close(); onSelect() }}
      className={`flex items-center gap-2.5 w-full min-h-[36px] px-2.5 rounded text-sm text-left transition-colors hover:bg-[var(--color-bg-warm)] focus-visible:bg-[var(--color-bg-warm)] focus:outline-none disabled:opacity-50 ${
        danger ? 'text-red-600 dark:text-red-400' : 'text-[var(--color-ink)]'
      }`}
    >
      {Icon && <Icon size={15} className={danger ? '' : 'text-[var(--color-ink-soft)]'} />}
      {children}
    </button>
  )
}

/** A small either/or switch: [{ id, label }]. */
export function Segmented({ label, options, value, onChange, className = '' }) {
  return (
    <div role='group' aria-label={label} className={`inline-flex rounded-md border border-[var(--color-border)] p-0.5 bg-[var(--color-bg)] ${className}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type='button'
          aria-pressed={value === o.id}
          title={o.hint}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className={`h-7 px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            value === o.id
              ? 'bg-[var(--color-ink)] text-[var(--color-bg)]'
              : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
