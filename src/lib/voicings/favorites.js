import { useCallback } from 'react'
import { useLocalStorage } from '../hooks'

const KEY = 'chordvault-voicing-favorites'

/** Favourites saved before 2027 carry a list number ("v12-G-x-x-5-7-8-x"). The rest of the id is the shape. */
export const favoriteKey = (id) => String(id).replace(/^v\d+-/, '')

export function toggleFavorite(ids, id) {
  const list = Array.isArray(ids) ? ids : []
  const key = favoriteKey(id)
  return list.some((x) => favoriteKey(x) === key) ? list.filter((x) => favoriteKey(x) !== key) : [...list, id]
}

export function useFavorites() {
  const [ids, setIds] = useLocalStorage(KEY, [])

  const has = useCallback((id) => Array.isArray(ids) && ids.some((x) => favoriteKey(x) === favoriteKey(id)), [ids])
  const toggle = useCallback((id) => setIds((prev) => toggleFavorite(prev, id)), [setIds])
  const clear = useCallback(() => setIds([]), [setIds])

  return { ids: Array.isArray(ids) ? ids : [], has, toggle, clear }
}
