import { createContext, useContext, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { recordNavigation, placeLabel } from './backNav'

const STORAGE_KEY = 'cv-nav-origins'

const OriginsContext = createContext({})

function readOrigins() {
  try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {} } catch { return {} }
}

/** Remembers where each page was opened from, for the BackLinks inside. */
export function NavOrigins({ children }) {
  const location = useLocation()
  const action = useNavigationType()
  const ref = useRef(null)
  // Worked out while rendering, so a page's first paint already has its origin.
  if (!ref.current) {
    ref.current = { origins: readOrigins(), at: location }
  } else if (ref.current.at.key !== location.key) {
    ref.current = {
      origins: recordNavigation(ref.current.origins, ref.current.at, location, action),
      at: location,
    }
  }
  const { origins } = ref.current

  useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(origins)) } catch {}
  }, [origins])

  return <OriginsContext.Provider value={origins}>{children}</OriginsContext.Provider>
}

/**
 * Link back to the page this one was opened from. It steps back in history
 * rather than opening that page again, so its scroll position returns too and
 * the browser's own back button carries on from there. `fallback` is for pages
 * opened directly (a bookmark, a new tab).
 */
export function BackLink({ fallback, iconSize = 14, className }) {
  const { key } = useLocation()
  const navigate = useNavigate()
  const origin = useContext(OriginsContext)[key]
  const to = origin ?? fallback
  // The page stays clickable while it fades out; a double tap must not go back twice.
  const left = useRef(false)

  const onClick = (e) => {
    if (!origin || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (left.current) return
    left.current = true
    navigate(-1)
  }

  return (
    <Link to={to} onClick={onClick} className={className}>
      <ArrowLeft size={iconSize} /> {placeLabel(to)}
    </Link>
  )
}
