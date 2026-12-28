import { useRef } from 'react'

// Not offsetWidth, which can include a border and the padding beside a phone's notch.
const widthOf = (panel) => parseFloat(getComputedStyle(panel).width)

/**
 * Handlers for a bar that resizes a panel: drag it, or use the arrow keys when it has
 * focus. `panelOf(bar)` finds the panel, whose width follows its `--panel-w`. `side` is
 * the side of the panel the bar is on, and `fit(bar, width)` keeps a width within reason.
 * The panel is resized directly while dragging and `onChange(width)` is called once, on
 * letting go, so the chart isn't redrawn at every step.
 */
export function useDragWidth({ panelOf, side, fit, onChange }) {
  const drag = useRef(null) // { startX, startWidth, now }
  const grows = side === 'right' ? 1 : -1

  const end = (e) => {
    const now = drag.current?.now
    drag.current = null
    if (now) onChange(now)
    e.currentTarget.blur() // or a page pedal would resize it
  }

  return {
    onPointerDown: (e) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { startX: e.clientX, startWidth: widthOf(panelOf(e.currentTarget)), now: null }
    },
    onPointerMove: (e) => {
      if (!drag.current) return
      const { startX, startWidth } = drag.current
      drag.current.now = fit(e.currentTarget, startWidth + grows * (e.clientX - startX))
      panelOf(e.currentTarget).style.setProperty('--panel-w', `${drag.current.now}px`)
    },
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown: (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!by) return
      e.preventDefault()
      e.stopPropagation() // these keys also turn the page
      onChange(fit(e.currentTarget, widthOf(panelOf(e.currentTarget)) + by * grows * 24))
    },
  }
}
