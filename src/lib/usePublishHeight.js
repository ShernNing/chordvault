import { useEffect } from 'react'

/**
 * Keeps a bar's real height in a CSS variable on the page, so whatever shares the
 * bottom of the screen with it can stay clear of it, however many rows it wraps onto.
 */
export function usePublishHeight(ref, name) {
  useEffect(() => {
    const el = ref.current
    const style = document.documentElement.style
    if (!el) return undefined
    const publish = () => style.setProperty(name, `${Math.ceil(el.getBoundingClientRect().height)}px`)
    publish()
    let observer
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(publish)
      observer.observe(el)
    }
    return () => {
      observer?.disconnect()
      style.removeProperty(name)
    }
  }, [ref, name])
}
