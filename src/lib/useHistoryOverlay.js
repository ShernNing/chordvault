import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * Full-screen overlays that have their own history entry, so the phone's back
 * button closes them instead of leaving the page underneath.
 *
 *   const { overlay, openOverlay, closeOverlay } = useHistoryOverlay()
 *   openOverlay('perform')   // overlay === 'perform'
 */
export function useHistoryOverlay() {
  const { key, pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const overlay = state?.overlay ?? null

  // Going back lands a moment later; closing twice must not leave the page too.
  const closing = useRef(false)
  useEffect(() => { closing.current = false }, [key])

  const openOverlay = (name) => {
    // The button keeps focus under the overlay, so a key can press it again.
    if (overlay) return
    navigate({ pathname, search }, { state: { overlay: name } })
  }

  const closeOverlay = useCallback(() => {
    if (!overlay || closing.current) return
    closing.current = true
    navigate(-1)
  }, [overlay, navigate])

  return { overlay, openOverlay, closeOverlay }
}
