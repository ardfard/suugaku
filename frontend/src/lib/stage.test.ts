import { describe, expect, test } from 'bun:test'
import { stageFromLevel, themeFromLevel, themeFromStage } from './stage'

describe('stageFromLevel', () => {
  test('maps levels to stages', () => {
    expect([1, 2, 3].map(stageFromLevel)).toEqual(['sd-awal', 'sd-awal', 'sd-awal'])
    expect([4, 5, 6].map(stageFromLevel)).toEqual(['sd-akhir', 'sd-akhir', 'sd-akhir'])
    expect([7, 8, 9].map(stageFromLevel)).toEqual(['smp', 'smp', 'smp'])
    expect([10, 11, 12].map(stageFromLevel)).toEqual(['sma', 'sma', 'sma'])
  })
  test('clamps out-of-range values', () => {
    expect(stageFromLevel(0)).toBe('sd-awal')
    expect(stageFromLevel(13)).toBe('sma')
    expect(stageFromLevel(Number.NaN)).toBe('sd-awal')
  })
})

describe('theme', () => {
  test('levels 1–6 → sd, 7–12 → remaja', () => {
    for (let l = 1; l <= 6; l++) expect(themeFromLevel(l)).toBe('sd')
    for (let l = 7; l <= 12; l++) expect(themeFromLevel(l)).toBe('remaja')
    expect(themeFromStage('sd-akhir')).toBe('sd')
    expect(themeFromStage('smp')).toBe('remaja')
  })
})
