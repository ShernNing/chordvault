import { useMemo, useState } from 'react'
import { transposeParsedContent } from './transposition'
import { cycleVoicing } from './voicings/inlineVoicings'
import {
  NO_SHAPES, dropOwn, mergeStores, movedChords, pickShape, readShapes, sectionOf,
  setSection, unpickShape, voiceWith, writeOwn, writeShapes,
} from './voicings/songShapes'
import { useOwnShapes } from './useOwnShapes'

const EMPTY = { state: null, past: [], moved: [] }

/**
 * The shapes a song is shown with, and everything that changes them. The chart,
 * the chooser and "Shapes by section" share one of these, so they always agree.
 *
 * With `onSave` (someone who can edit the song) changes wait for save(), which
 * stores them for the team. Without it they are kept on this device at once.
 *
 * `rearranged`: the song's sections are in another order than it is written in.
 * Hand-picked shapes are filed by line, so they don't apply and nothing may be saved.
 */
export function useSongShapes({ song, semitones = 0, targetKey = null, style, enabled = true, onSave = null, rearranged = false }) {
  const [own, setOwn] = useOwnShapes(song?.id)
  // One draft per style and key, so looking at another style loses nothing.
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState(false)
  const id = [song?.id, song?.original_key, style, semitones].join('|')
  const draft = drafts[id] || EMPTY
  const key = targetKey || song?.original_key || null

  const store = useMemo(() => mergeStores(song?.inline_voicings, own), [song?.inline_voicings, own])
  const saved = useMemo(() => {
    const all = readShapes(store, style, semitones)
    return rearranged ? { ...all, picks: {} } : all
  }, [store, style, semitones, rearranged])
  const state = (onSave && draft.state) || saved

  const content = useMemo(
    () => (semitones ? transposeParsedContent(song?.parsed_content || [], semitones, targetKey) : song?.parsed_content),
    [song?.parsed_content, semitones, targetKey],
  )
  const voice = (s) => voiceWith(content, { style, key, ...s })
  const voiced = useMemo(
    () => (enabled ? voiceWith(content, { style, key, ...state }) : []),
    [enabled, content, style, key, state],
  )
  const bySlot = useMemo(() => new Map(voiced.flatMap((s) => s.items.map((i) => [i.slot, i]))), [voiced])

  const put = (next, past, moved) => {
    setDrafts((all) => ({ ...all, [id]: { state: next, past, moved } }))
    if (!onSave) setOwn(writeOwn(own, style, semitones, next, song?.inline_voicings))
  }
  const change = (next) => {
    if (next === state || rearranged) return
    put(next, [...draft.past, state].slice(-30), movedChords(voiced, voice(next)))
  }

  // A pick only counts while its chord is still there (see voiceContent).
  const pickedSlots = voiced.flatMap((s) => s.items.filter((i) => i.picked).map((i) => i.slot))
  const customised = pickedSlots.length > 0 || Object.keys(state.plan).length > 0

  const save = async () => {
    if (!onSave || saving) return
    setSaving(true)
    try {
      await onSave(writeShapes(song.inline_voicings, style, semitones, state))
      if (own) setOwn(dropOwn(own, style, semitones))
      setDrafts((all) => ({ ...all, [id]: EMPTY }))
    } catch {
      // The caller says what went wrong; the changes stay, ready to try again.
    } finally {
      setSaving(false)
    }
  }

  return {
    style, songKey: key, voiced, plan: state.plan,
    lookup: (slot) => bySlot.get(slot) || null,
    sectionAt: (slot) => sectionOf(voiced, slot),
    picked: pickedSlots.length,
    customised,
    shared: !!onSave,
    dirty: !!onSave && JSON.stringify(state) !== JSON.stringify(saved),
    saving,
    moved: draft.moved,
    pick: (slot, shape, everywhere = true) => change(pickShape(state, voiced, slot, shape, everywhere)),
    unpick: (slot, everywhere = true) => change(unpickShape(state, voiced, slot, everywhere)),
    /** Next or previous shape for a chord, everywhere it appears in its section. */
    step: (slot, dir) => {
      const item = bySlot.get(slot)
      const section = sectionOf(voiced, slot)
      if (!item) return
      const next = cycleVoicing(item, item.chord, { style: section.style, key }, dir)
      change(pickShape(state, voiced, slot, { ...next, name: next.displayedName }, true))
    },
    setSection: (label, patch) => change(setSection(state, voiced, label, patch, style)),
    undo: draft.past.length ? () => put(draft.past[draft.past.length - 1], draft.past.slice(0, -1), []) : null,
    /** Editors: back to the suggestions. Others: back to the song's own shapes. */
    reset: () => {
      if (onSave) {
        change(NO_SHAPES)
        return
      }
      setDrafts((all) => ({ ...all, [id]: { state: null, past: [...draft.past, state].slice(-30), moved: [] } }))
      setOwn(dropOwn(own, style, semitones))
    },
    canReset: onSave ? customised : !!own && dropOwn(own, style, semitones) !== own,
    save,
  }
}
