import { describe, expect, test } from 'bun:test'
import { STAGES, stageFromLevel } from './stage'

describe('stageFromLevel', () => {
  test('maps levels to stages', () => {
    expect([1, 2, 3].map(stageFromLevel)).toEqual(['sd-awal', 'sd-awal', 'sd-awal'])
    expect([4, 5, 6].map(stageFromLevel)).toEqual(['sd-akhir', 'sd-akhir', 'sd-akhir'])
  })
  test('clamps out-of-range values', () => {
    expect(stageFromLevel(0)).toBe('sd-awal')
    expect(stageFromLevel(7)).toBe('sd-akhir')
    expect(stageFromLevel(Number.NaN)).toBe('sd-awal')
  })
})

describe('STAGES', () => {
  test('cover kelas 1–6 in two groups', () => {
    expect(STAGES.map((s) => s.id)).toEqual(['sd-awal', 'sd-akhir'])
    expect(STAGES.flatMap((s) => s.levels)).toEqual([1, 2, 3, 4, 5, 6])
  })
})
