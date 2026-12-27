// A player's choices for one song: hand-picked shapes and per-section settings.
// Pure: useSongShapes holds the state, the chart and panels draw the result.
//
// State is { picks: { slot: pick }, plan: { section: { style, area } } } for one
// play style and transposition. Picks are frets, so they belong to a key. A plan
// is "these strings, about here", which holds in any key.
import { comboKey, savedPicks, withPicks } from './inlineVoicings.js'
import { planKey, soundingName, voiceContent } from './worship.js'

export const NO_SHAPES = { picks: {}, plan: {} }

/** Choices saved for this style and transposition. */
export const readShapes = (store, style, semitones) => ({
  picks: savedPicks(store, style, semitones),
  plan: store?.plan?.[style] || {},
})

/** The store with these choices in it. Everything else in the store is kept. */
export function writeShapes(store, style, semitones, { picks, plan }) {
  const next = withPicks(store, style, semitones, picks)
  const plans = { ...(store?.plan || {}) }
  if (Object.keys(plan).length) plans[style] = plan
  else delete plans[style]
  if (Object.keys(plans).length) next.plan = plans
  else delete next.plan
  return next
}

/** The song's shapes with this device's own choices over them. */
export function mergeStores(shared, own) {
  if (!own) return shared || null
  return { ...(shared || {}), ...own, plan: { ...(shared?.plan || {}), ...(own.plan || {}) } }
}

/** One person's own store after a change. Empty choices are kept only where they cover the song's. */
export function writeOwn(own, style, semitones, { picks, plan }, shared = null) {
  const next = dropOwn(own, style, semitones) || {}
  const theirs = readShapes(shared, style, semitones)
  const keep = (mine, song) => Object.keys(mine).length > 0 || Object.keys(song).length > 0
  const all = { ...next }
  if (keep(picks, theirs.picks)) all[comboKey(style, semitones)] = picks
  if (keep(plan, theirs.plan)) all.plan = { ...(next.plan || {}), [style]: plan }
  return Object.keys(all).length ? all : null
}

/** Forget one person's choices for a style and key: `own` itself if there were none, null if none are left. */
export function dropOwn(own, style, semitones) {
  const combo = comboKey(style, semitones)
  if (!own || (!(combo in own) && !own.plan?.[style])) return own ?? null
  const { [combo]: _picks, plan, ...rest } = own
  const { [style]: _plan, ...plans } = plan || {}
  const next = Object.keys(plans).length ? { ...rest, plan: plans } : rest
  return Object.keys(next).length ? next : null
}

export const voiceWith = (content, { style, key, picks, plan }) => voiceContent(content, { style, key, picks, plan })

const sameSection = (voiced, label) => voiced.filter((s) => planKey(s.label) === planKey(label))
export const sectionOf = (voiced, slot) => voiced.find((s) => s.items.some((i) => i.slot === slot)) || null

/** Every slot a pick would change: this chord across its section, or just here. */
export function slotsFor(voiced, slot, everywhere) {
  const section = sectionOf(voiced, slot)
  const item = section?.items.find((i) => i.slot === slot)
  if (!item) return []
  if (!everywhere) return [slot]
  return sameSection(voiced, section.label).flatMap((s) => s.items.filter((i) => i.chord === item.chord).map((i) => i.slot))
}

/** State after choosing `shape` ({ frets, colour }) for the chord at `slot`. */
export function pickShape(state, voiced, slot, shape, everywhere = true) {
  const chord = sectionOf(voiced, slot)?.items.find((i) => i.slot === slot)?.chord
  if (!chord) return state
  const pick = { name: chord, frets: shape.frets, displayedName: shape.name || soundingName(chord, shape.colour), colour: shape.colour ?? null }
  const picks = { ...state.picks }
  for (const s of slotsFor(voiced, slot, everywhere)) picks[s] = pick
  return { ...state, picks }
}

const without = (picks, slots) => Object.fromEntries(Object.entries(picks).filter(([s]) => !slots.includes(s)))

/** Back to the suggestion for the chord at `slot`. */
export const unpickShape = (state, voiced, slot, everywhere = true) => ({ ...state, picks: without(state.picks, slotsFor(voiced, slot, everywhere)) })

/**
 * State after giving a section its own style or area. That replaces the whole
 * section, so shapes picked in it go (Undo brings them back). `mainStyle` is the
 * song's style: choosing it again just clears the section's own.
 */
export function setSection(state, voiced, label, patch, mainStyle) {
  const next = { ...(state.plan[planKey(label)] || {}), ...patch }
  if ('style' in patch && !('area' in patch)) delete next.area
  if (!next.style || next.style === mainStyle) delete next.style
  if (!next.area) delete next.area
  const plan = { ...state.plan }
  if (Object.keys(next).length) plan[planKey(label)] = next
  else delete plan[planKey(label)]
  const slots = sameSection(voiced, label).flatMap((s) => s.items.map((i) => i.slot))
  return { picks: without(state.picks, slots), plan }
}

/** Chords that moved to stay connected: names whose shape changed without being picked. */
export function movedChords(before, after) {
  const was = new Map(before.flatMap((s) => s.items.map((i) => [i.slot, String(i.frets)])))
  const names = after.flatMap((s) => s.items.filter((i) => !i.picked && was.get(i.slot) !== String(i.frets)).map((i) => i.chord))
  return [...new Set(names)]
}
