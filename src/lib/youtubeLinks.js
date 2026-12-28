// Every YouTube video whose sound was fetched here, newest first: { id, title }.
// Only the links, so there is no limit. The recordings themselves are in practice.js.
const KEY = 'cv-youtube-links'

export function loadLinks(storage = localStorage) {
  try {
    const links = JSON.parse(storage.getItem(KEY))
    return Array.isArray(links) ? links : []
  } catch {
    return []
  }
}

// Reads what is stored first, so another open tab's links are kept.
function update(change, storage) {
  const links = change(loadLinks(storage))
  try { storage.setItem(KEY, JSON.stringify(links)) } catch { /* quota */ }
  return links
}

/** Put a link at the top. Gives back the new list. */
export const rememberLink = (id, title, storage = localStorage) =>
  update((links) => [{ id, title }, ...links.filter((l) => l.id !== id)], storage)

/** Take a link off the list. Gives back the new list. */
export const forgetLink = (id, storage = localStorage) =>
  update((links) => links.filter((l) => l.id !== id), storage)
