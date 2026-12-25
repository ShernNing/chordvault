// Electric guitar parts (EG 1, EG 2, ...): pure helpers over song_eg_parts rows.
// Nothing here ever drops an entry: removing moves it to removed_entries.

export const UNSECTIONED = '__unsectioned__'
export const LEGACY_PART_ID = 'legacy'
export const TONE_TAGS = ['Clean', 'Drive', 'Lead', 'Delay', 'Reverb', 'Swells', 'Palm mute', 'Let ring', 'Sit out']

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')

/** "[Verse 1]" (how songs store headers) → "Verse 1" (how parts label sections). */
export const sectionName = (text) => String(text || '').replace(/^\s*\[|\]\s*$|:\s*$/g, '').trim()
export const sectionKey = (text) => norm(sectionName(text).replace(/-/g, ' '))

// Old entries could lack an id; edits match by id, so give them a stable one.
const withIds = (list, prefix) =>
  (Array.isArray(list) ? list : []).map((e, i) => (e?.id ? e : { ...e, id: `${prefix}${i}` }))

export function normalizePart(row) {
  return {
    ...row,
    entries: withIds(row.entries, 'old-'),
    removed_entries: withIds(row.removed_entries, 'gone-'),
    section_notes: row.section_notes || {},
    base_shift: row.base_shift || 0,
  }
}

/** The pre-migration storage (songs.electric_guitar_notes) viewed as one part. */
export function legacyPart(song) {
  return normalizePart({
    id: LEGACY_PART_ID,
    song_id: song?.id,
    name: 'EG 1',
    position: 0,
    entries: song?.electric_guitar_notes || [],
    base_shift: song?.eg_shift || 0,
    created_by: song?.created_by ?? null,
    legacy: true,
  })
}

/**
 * Semitones to add to a part's stored entries for display: the live transpose
 * plus every "Save key" made since the part was written. Kept within an octave.
 */
export function partSemitones(song, part, liveSemitones = 0) {
  let total = (song?.eg_shift || 0) - (part?.base_shift || 0) + liveSemitones
  while (total > 12) total -= 12
  while (total < -12) total += 12
  return total
}

export const activeParts = (parts) =>
  (parts || [])
    .filter((p) => !p.archived_at)
    .sort((a, b) => a.position - b.position || String(a.created_at).localeCompare(String(b.created_at)))

/** Lowest unused "EG n". */
export function nextPartName(parts) {
  const used = new Set((parts || []).map((p) => norm(p.name)))
  let n = 1
  while (used.has(`eg ${n}`)) n++
  return `EG ${n}`
}

export const nextPosition = (parts) =>
  (parts || []).reduce((m, p) => Math.max(m, (p.position ?? -1) + 1), 0)

/** The part matching a preferred name; null when this song doesn't have it. */
export const findPartByName = (parts, name) =>
  (name && activeParts(parts).find((p) => norm(p.name) === norm(name))) || null

/** Every distinct part name across songs, for the player-assignment picker. */
export function partNames(partLists) {
  const seen = new Map()
  for (const p of (partLists || []).flatMap(activeParts)) {
    if (!seen.has(norm(p.name))) seen.set(norm(p.name), p.name)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

export function upsertEntry(part, entry) {
  const exists = part.entries.some((e) => e.id === entry.id)
  return {
    entries: exists
      ? part.entries.map((e) => (e.id === entry.id ? entry : e))
      : [...part.entries, entry],
  }
}

/** Move an entry to the restorable bin. */
export function removeEntry(part, id) {
  const gone = part.entries.find((e) => e.id === id)
  if (!gone) return {}
  return {
    entries: part.entries.filter((e) => e.id !== id),
    removed_entries: [...part.removed_entries, gone],
  }
}

export function restoreEntry(part, id) {
  const back = part.removed_entries.find((e) => e.id === id)
  if (!back) return {}
  return {
    entries: [...part.entries, back],
    removed_entries: part.removed_entries.filter((e) => e.id !== id),
  }
}

/** Set (or, when empty, clear) the tone note for a section. */
export function setSectionNote(part, section, note) {
  const next = { ...part.section_notes }
  // Replace the note even if it was saved under another spelling of the section.
  for (const k of Object.keys(next)) if (sectionKey(k) === sectionKey(section)) delete next[k]
  const tags = note.tags || []
  const text = (note.text || '').trim()
  if (tags.length || text) next[section] = { tags, text }
  return { section_notes: next }
}

/**
 * Entries still in the old column that no part knows about (active, removed or
 * archived). Happens when an out-of-date copy of the app saved after the
 * migration. Offered for import so nothing is stranded.
 */
export function strandedEntries(song, parts) {
  const known = new Set(
    (parts || []).flatMap((p) => [...p.entries, ...p.removed_entries].map((e) => e.id)),
  )
  return withIds(song?.electric_guitar_notes, 'old-').filter((e) => !known.has(e.id))
}

/**
 * [{ section, entries, note }] in the song's own section order, then sections
 * the song doesn't have, then unsectioned. Sections with only a tone note count.
 */
export function partSections(part, parsedContent = null) {
  const map = new Map()
  const at = (name) => {
    const section = sectionName(name) || UNSECTIONED
    const key = section === UNSECTIONED ? section : sectionKey(section)
    if (!map.has(key)) map.set(key, { section, entries: [], note: null })
    return map.get(key)
  }
  for (const e of part?.entries || []) at(e.section).entries.push(e)
  for (const [name, note] of Object.entries(part?.section_notes || {})) at(name).note = note

  const order = new Map()
  for (const l of parsedContent || []) {
    if (l?.type === 'section_header' && !order.has(sectionKey(l.text))) order.set(sectionKey(l.text), order.size)
  }
  const rank = (key) => (key === UNSECTIONED ? Infinity : order.get(key) ?? 1e6)
  return [...map.entries()]
    .map(([key, v], i) => ({ v, r: rank(key), i }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r))
    .map(({ v }) => v)
}

/**
 * Lines marked for the chart: Map<line index of the section header, leads>, each
 * { entry, part } moved to the key on screen. `show(entry, part)` does the moving.
 * Every heading with the same name gets them, so a repeated intro shows it twice.
 */
export function chartLeads(parts, parsedContent, show) {
  const bySection = new Map()
  for (const part of activeParts(parts)) {
    for (const e of part.entries) {
      if (e.type !== 'lick' || !e.lead || !sectionName(e.section)) continue
      const key = sectionKey(e.section)
      if (!bySection.has(key)) bySection.set(key, [])
      bySection.get(key).push({ entry: show(e, part), part: part.name })
    }
  }
  const out = new Map()
  if (!bySection.size) return out
  ;(parsedContent || []).forEach((l, i) => {
    const leads = l?.type === 'section_header' && bySection.get(sectionKey(l.text))
    if (leads) out.set(i, leads)
  })
  return out
}

/** Distinct section names in the song, for the section picker. */
export function songSectionNames(parsedContent) {
  const seen = new Map()
  for (const l of parsedContent || []) {
    const t = l?.type === 'section_header' ? sectionName(l.text) : ''
    if (t && !seen.has(sectionKey(t))) seen.set(sectionKey(t), t)
  }
  return [...seen.values()]
}

/** Who may edit a part. Mirrors the "eg parts edit" policy. */
export function canEditPart(part, { userId, canEditSong }) {
  if (!part) return false
  if (part.legacy) return !!canEditSong
  return !!canEditSong || (!!userId && part.created_by === userId)
}
