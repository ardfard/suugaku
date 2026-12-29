import { describe, expect, test } from 'bun:test'
import { clockLabel, offeredTimeLimit, timerResultLabel } from './countdown'

describe('offeredTimeLimit', () => {
  test('only offers a timer to SD Akhir sets that have a limit', () => {
    expect(offeredTimeLimit(40, 'sd-akhir')).toBe(40)
    expect(offeredTimeLimit(40, 'sd-awal')).toBeNull()
    for (const m of [null, undefined, 0, -5, NaN]) expect(offeredTimeLimit(m, 'sd-akhir')).toBeNull()
  })
})

describe('clockLabel', () => {
  test('formats m:ss, rounds up, and clamps at zero', () => {
    expect(clockLabel(40 * 60_000)).toBe('40:00')
    expect(clockLabel(245_000)).toBe('4:05')
    expect(clockLabel(59_001)).toBe('1:00')
    expect(clockLabel(1)).toBe('0:01')
    expect(clockLabel(0)).toBe('0:00')
    expect(clockLabel(-5000)).toBe('0:00')
    expect(clockLabel(90 * 60_000)).toBe('90:00')
  })
})

describe('timerResultLabel', () => {
  const base = { limitMs: 40 * 60_000, total: 10 }
  test('finished in time', () => {
    expect(timerResultLabel({ ...base, usedMs: 31.2 * 60_000, answeredInTime: 10, expired: false })).toBe(
      'Semua soal selesai dalam 32 dari 40 menit.',
    )
    expect(timerResultLabel({ ...base, usedMs: 3000, answeredInTime: 10, expired: false })).toContain('dalam 1 dari')
  })
  test('time ran out', () => {
    expect(timerResultLabel({ ...base, usedMs: base.limitMs, answeredInTime: 7, expired: true })).toBe(
      '7 dari 10 soal selesai dalam 40 menit.',
    )
  })
})
