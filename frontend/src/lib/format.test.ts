import { describe, expect, test } from 'bun:test'
import { durationLabel, minutesLabel, slowThresholdMsForLevel } from './format'

describe('durationLabel', () => {
  test('formats zero, sub-second, seconds, and minutes cleanly', () => {
    expect(durationLabel(0)).toBe('0 dtk')
    expect(durationLabel(-500)).toBe('0 dtk')
    expect(durationLabel(450)).toBe('< 1 dtk')
    expect(durationLabel(1000)).toBe('1 dtk')
    expect(durationLabel(18400)).toBe('18 dtk')
    expect(durationLabel(59600)).toBe('1 mnt')
    expect(durationLabel(60000)).toBe('1 mnt')
    expect(durationLabel(75000)).toBe('1 mnt 15 dtk')
    expect(durationLabel(125400)).toBe('2 mnt 5 dtk')
  })
})

describe('slowThresholdMsForLevel', () => {
  test('scales by level and defaults to 60s when unknown', () => {
    expect(slowThresholdMsForLevel(null)).toBe(60_000)
    expect(slowThresholdMsForLevel(undefined)).toBe(60_000)
    expect(slowThresholdMsForLevel(1)).toBe(60_000)
    expect(slowThresholdMsForLevel(2)).toBe(60_000)
    expect(slowThresholdMsForLevel(3)).toBe(90_000)
    expect(slowThresholdMsForLevel(4)).toBe(90_000)
    expect(slowThresholdMsForLevel(5)).toBe(150_000)
    expect(slowThresholdMsForLevel(6)).toBe(150_000)
  })
})

describe('minutesLabel', () => {
  test('formats short and multi-minute totals', () => {
    expect(minutesLabel(10000)).toBe('< 1 menit')
    expect(minutesLabel(120000)).toBe('2 menit')
  })
})
