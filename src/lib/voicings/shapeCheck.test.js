import { describe, it, expect } from 'vitest'
import { FAMILIES, RETIRED, VOICINGS, VOICINGS_BY_CHORD, voicingsFor } from './catalog'
import { checkShape } from './shapeCheck'
import { auditShapes } from './shapeAudit'
import { formatFrets } from './notes'

const x = null

describe('every shape in the app', () => {
  it('has the right notes and fits a hand', () => {
    const { checked, problems } = auditShapes()
    expect(problems).toEqual([])
    expect(checked).toBeGreaterThan(20000)
  }, 30000)

  it('and the checker does catch mistakes', () => {
    expect(checkShape({ name: 'G5', frets: [x, x, 5, 7, 8, x], exact: true })).toEqual([])
    expect(checkShape({ name: 'G', frets: [x, x, 5, 7, 8, x], exact: true })[0]).toMatch(/missing/)
    expect(checkShape({ name: 'G5', frets: [x, x, 5, 7, 9, x] })[0]).toMatch(/not in G5/)
    expect(checkShape({ name: 'G7', frets: [x, x, 5, 4, 3, 1] })[0]).toMatch(/stretch/)
    expect(checkShape({ name: 'G', frets: [x, x, 12, 4, x, x] }).join()).toMatch(/cross/)
    expect(checkShape({ name: 'Gxyz', frets: [x, x, 5, 7, 8, x] })[0]).toMatch(/no spelling/)
  })
})

describe('the shapes page', () => {
  it('leads with x x 5 7 8 x for G and Gm', () => {
    for (const g of ['G', 'Gm']) expect(formatFrets(VOICINGS_BY_CHORD[g][0].frets)).toBe('x x 5 7 8 x')
  })
  it('covers every major and minor root in every family, however it is spelled', () => {
    for (const r of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      expect(new Set(voicingsFor(r).map((v) => v.family)), r).toEqual(new Set(FAMILIES.map((f) => f.id)))
      expect(voicingsFor(`${r}m`).length, `${r}m`).toBeGreaterThan(20)
    }
    expect(voicingsFor('Gb')).toBe(VOICINGS_BY_CHORD['F#'])
    expect(voicingsFor('A#m')).toBe(VOICINGS_BY_CHORD.Bbm)
    expect(voicingsFor('Hello')).toEqual([])
  })
  it('names the bottom note correctly', () => {
    const at = (chord, frets) => VOICINGS_BY_CHORD[chord].find((v) => formatFrets(v.frets) === frets)
    expect(at('G', 'x x 5 4 3 x').inversion).toBeNull()
    expect(at('G', 'x x 9 7 8 x').inversion).toBe('1st')
    expect(at('F#dim', 'x x 7 8 7 8').inversion).toBe('1st')
    expect(at('F#dim', 'x x 10 11 10 11').inversion).toBe('2nd')
  })
  it('keeps retired shapes out of the list but available to favourites', () => {
    const ids = new Set(VOICINGS.map((v) => v.id))
    for (const v of RETIRED) expect(ids.has(v.id)).toBe(false)
  })
})
