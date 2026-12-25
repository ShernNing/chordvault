import { describe, it, expect } from 'vitest'
import {
  parseLickText, notesToText, shiftNote, draftFromEntry, toStoredEntry, displayEntry,
} from './egLicks'
import {
  partSemitones, nextPartName, findPartByName, partNames, removeEntry, restoreEntry, upsertEntry,
  strandedEntries, partSections, setSectionNote, legacyPart, normalizePart, activeParts, canEditPart,
  UNSECTIONED,
} from './egParts'

const lick = (text, extra = {}) => ({ id: 'l1', type: 'lick', notes: parseLickText(text), label: '', section: '', ...extra })
const edit = (entry, semitones, change = {}) =>
  toStoredEntry({ ...draftFromEntry(entry, semitones, 'A'), ...change }, entry, semitones, 'G')

describe('lick editing while transposed', () => {
  it('keeps slides and bends (they used to be wiped)', () => {
    const e = lick('G 5/7 7\\5 B 8b 5b1')
    expect(edit(e, 2).notes).toEqual(e.notes)
    // Even when every note is re-entered rather than untouched.
    const added = edit(e, 2, { lickText: 'e 3 ' + draftFromEntry(e, 2).lickText + ' e 5' })
    expect(added.notes.slice(1, -1)).toEqual(e.notes)
  })

  it('never changes untouched notes, at any transpose', () => {
    const e = lick('E 0 3 A 22 24 G 5/7 23/24 e 12b', { label: 'hook' })
    for (let s = -12; s <= 12; s++) {
      expect(edit(e, s, { label: 'new label' }).notes, `semitones ${s}`).toEqual(e.notes)
    }
  })

  it('changes only the edited note', () => {
    const e = lick('A 22 24 G 5')
    const text = notesToText([...draftFromEntry(e, 5).notes.slice(0, 2), { string: 3, fret: 12 }])
    expect(edit(e, 5, { lickText: text }).notes).toEqual([...e.notes.slice(0, 2), { string: 3, fret: 7 }])
  })

  it('keeps chord shapes and unknown fields on a label edit', () => {
    const e = { id: 'c', type: 'chord', chord: 'Em', frets: [0, 2, 2, 0, 0, 0], label: '', section: '', extra: 1 }
    for (let s = -6; s <= 6; s++) {
      const draft = { ...draftFromEntry(e, s, null), label: 'x' }
      expect(toStoredEntry(draft, e, s, 'G')).toEqual({ ...e, label: 'x' })
    }
  })

  it('rejects empty drafts instead of saving over the lick', () => {
    expect(edit(lick('G 5'), 0, { lickText: '  ' })).toBeNull()
  })

  it('moves both ends of a slide by the same octave', () => {
    expect(shiftNote({ string: 0, fret: 22, slideTo: 24 }, 1)).toEqual({ string: 0, fret: 11, slideTo: 13 })
  })

  it('identity display when nothing is shifted', () => {
    const e = lick('G 5/7')
    expect(displayEntry(e, 0)).toBe(e)
  })
})

describe('partSemitones', () => {
  it('adds saved-key moves made since the part was written', () => {
    expect(partSemitones({ eg_shift: 0 }, { base_shift: 0 }, 2)).toBe(2)
    // Live +2, then "Save key": same pitch on screen before and after.
    expect(partSemitones({ eg_shift: 2 }, { base_shift: 0 }, 0)).toBe(2)
    // A part written after the save is already in the new key.
    expect(partSemitones({ eg_shift: 2 }, { base_shift: 2 }, 0)).toBe(0)
  })
  it('stays within an octave and survives pre-migration songs', () => {
    expect(partSemitones({ eg_shift: 20 }, { base_shift: 0 }, 5)).toBe(1)
    expect(partSemitones({}, {}, -3)).toBe(-3)
  })
})

describe('parts', () => {
  const part = (over) => normalizePart({ id: 'p', name: 'EG 1', position: 0, entries: [], ...over })

  it('names and finds parts', () => {
    const parts = [part({}), part({ id: 'q', name: 'EG 3', position: 1 }), part({ id: 'r', name: 'EG 2', archived_at: 'x' })]
    expect(nextPartName(parts)).toBe('EG 4')
    expect(nextPartName([])).toBe('EG 1')
    expect(findPartByName(parts, 'eg  3').id).toBe('q')
    expect(findPartByName(parts, 'EG 2')).toBeNull()
    expect(activeParts(parts).map((p) => p.id)).toEqual(['p', 'q'])
    expect(partNames([parts, [part({ name: 'EG 10' })]])).toEqual(['EG 1', 'EG 3', 'EG 10'])
  })

  it('removing is restorable and never loses an entry', () => {
    let p = part({ entries: [lick('G 5'), lick('B 7', { id: 'l2' })] })
    p = { ...p, ...removeEntry(p, 'l1') }
    expect(p.entries.map((e) => e.id)).toEqual(['l2'])
    expect(p.removed_entries.map((e) => e.id)).toEqual(['l1'])
    p = { ...p, ...restoreEntry(p, 'l1') }
    expect(p.entries.map((e) => e.id).sort()).toEqual(['l1', 'l2'])
    expect(p.removed_entries).toEqual([])
    expect(upsertEntry(p, lick('G 9')).entries).toHaveLength(2)
  })

  it('gives id-less old entries distinct ids so edits hit only one', () => {
    const p = legacyPart({ id: 's', electric_guitar_notes: [{ chord: 'G' }, { chord: 'C' }] })
    expect(new Set(p.entries.map((e) => e.id)).size).toBe(2)
  })

  it('finds licks stranded in the old column, ignoring removed ones', () => {
    const song = { electric_guitar_notes: [lick('G 5'), lick('G 6', { id: 'l2' }), lick('G 7', { id: 'l3' })] }
    const parts = [part({ entries: [lick('G 5')], removed_entries: [lick('G 6', { id: 'l2' })], archived_at: 'x' })]
    expect(strandedEntries(song, parts).map((e) => e.id)).toEqual(['l3'])
  })

  it('orders sections like the song and includes tone-only sections', () => {
    const content = [{ type: 'section_header', text: '[Verse 1]' }, { type: 'section_header', text: '[Chorus]' }]
    let p = part({ entries: [lick('G 1'), lick('G 2', { id: 'b', section: 'chorus' }), lick('G 3', { id: 'c', section: 'Solo' })] })
    p = { ...p, ...setSectionNote(p, 'Verse 1', { tags: ['Swells'], text: '' }) }
    expect(partSections(p, content).map((s) => s.section)).toEqual(['Verse 1', 'chorus', 'Solo', UNSECTIONED])
    expect(setSectionNote(p, 'Verse 1', { tags: [], text: ' ' }).section_notes).toEqual({})
  })

  it('lets authors and song editors edit, nobody else', () => {
    const p = part({ created_by: 'me' })
    expect(canEditPart(p, { userId: 'me' })).toBe(true)
    expect(canEditPart(p, { userId: 'you' })).toBe(false)
    expect(canEditPart(p, { userId: 'you', canEditSong: true })).toBe(true)
    expect(canEditPart({ ...p, legacy: true }, { userId: 'me' })).toBe(false)
  })
})
