import { describe, expect, test } from 'bun:test'
import {
  countableItemCount,
  dotKey,
  emojiGridKey,
  emojiRowKey,
  isCountableCell,
  isCountableVisual,
  isMissingItem,
  isNumberishItem,
  toggleMarkedKey,
  visualResetToken,
} from './counting'
import type { Visual } from '../types'

describe('cell classification helpers', () => {
  test('isMissingItem identifies missing placeholders', () => {
    for (const s of ['❓', '?', '…', '...', '_']) {
      expect(isMissingItem(s)).toBe(true)
      expect(isCountableCell(s)).toBe(false)
    }
    expect(isMissingItem('🍎')).toBe(false)
    expect(isCountableCell('🍎')).toBe(true)
    expect(isCountableCell('')).toBe(false)
    expect(isCountableCell('   ')).toBe(false)
    expect(isCountableCell(undefined)).toBe(false)
  })

  test('isNumberishItem matches numeric labels and isCountableCell rejects them', () => {
    expect(isNumberishItem('12')).toBe(true)
    expect(isNumberishItem('-3,5')).toBe(true)
    expect(isNumberishItem('2')).toBe(true)
    expect(isNumberishItem('🍎')).toBe(false)

    expect(isCountableCell('12')).toBe(false)
    expect(isCountableCell('-3,5')).toBe(false)
    expect(isCountableCell('0')).toBe(false)
  })
})

describe('countableItemCount & isCountableVisual', () => {
  test('counts emoji_row excluding missing placeholders and requires >= 2 items', () => {
    expect(countableItemCount({ kind: 'emoji_row', items: ['🎲'] })).toBe(1)
    expect(isCountableVisual({ kind: 'emoji_row', items: ['🎲'] })).toBe(false)

    expect(countableItemCount({ kind: 'emoji_row', items: ['🍎', '❓'] })).toBe(1)
    expect(isCountableVisual({ kind: 'emoji_row', items: ['🍎', '❓'] })).toBe(false)

    const pattern: Visual = { kind: 'emoji_row', items: ['🍎', '🍌', '🍎', '🍌', '🍎', '❓'] }
    expect(countableItemCount(pattern)).toBe(5)
    expect(isCountableVisual(pattern)).toBe(true)
  })

  test('rejects emoji_row and emoji_grid containing numeric sequence tiles', () => {
    const numberSeq: Visual = { kind: 'emoji_row', items: ['2', '4', '6', '❓'] }
    expect(countableItemCount(numberSeq)).toBe(0)
    expect(isCountableVisual(numberSeq)).toBe(false)

    const mixedRow: Visual = { kind: 'emoji_row', items: ['🍎', '🍎', '2'] }
    expect(countableItemCount(mixedRow)).toBe(0)
    expect(isCountableVisual(mixedRow)).toBe(false)

    const numberGrid: Visual = {
      kind: 'emoji_grid',
      rows: [
        ['1', '2'],
        ['3', '❓'],
      ],
    }
    expect(countableItemCount(numberGrid)).toBe(0)
    expect(isCountableVisual(numberGrid)).toBe(false)

    const mixedGrid: Visual = {
      kind: 'emoji_grid',
      rows: [
        ['⭐', '⭐'],
        ['⭐', '10'],
      ],
    }
    expect(countableItemCount(mixedGrid)).toBe(0)
    expect(isCountableVisual(mixedGrid)).toBe(false)
  })

  test('counts emoji_grid excluding empty cells and missing placeholders', () => {
    const grid: Visual = {
      kind: 'emoji_grid',
      rows: [
        ['⭐', '⭐', '⭐'],
        ['🌙', '🌙', ''],
      ],
    }
    expect(countableItemCount(grid)).toBe(5)
    expect(isCountableVisual(grid)).toBe(true)

    const singleGrid: Visual = { kind: 'emoji_grid', rows: [['⭐', ''], ['', '❓']] }
    expect(countableItemCount(singleGrid)).toBe(1)
    expect(isCountableVisual(singleGrid)).toBe(false)
  })

  test('counts dots across groups and ignores non-positive entries', () => {
    expect(countableItemCount({ kind: 'dots', groups: [10, 3] })).toBe(13)
    expect(isCountableVisual({ kind: 'dots', groups: [10, 3] })).toBe(true)
    expect(countableItemCount({ kind: 'dots', groups: [0, 1] })).toBe(1)
    expect(isCountableVisual({ kind: 'dots', groups: [0, 1] })).toBe(false)
    expect(countableItemCount({ kind: 'dots', groups: [0] })).toBe(0)
    expect(isCountableVisual({ kind: 'dots', groups: [0] })).toBe(false)
  })

  test('returns false for non-counting visual kinds and nullish values', () => {
    expect(isCountableVisual(null)).toBe(false)
    expect(isCountableVisual(undefined)).toBe(false)
    expect(isCountableVisual({ kind: 'ten_frame', filled: 7, total: 10 })).toBe(false)
    expect(isCountableVisual({ kind: 'clock', hour: 3, minute: 30 })).toBe(false)
    expect(isCountableVisual({ kind: 'coins', items: [500, 500] })).toBe(false)
  })
})

describe('visualResetToken', () => {
  test('stays identical across fresh object instances with identical content', () => {
    const a: Visual = { kind: 'emoji_grid', rows: [['🍎', '🍐'], ['🍐', '🍎']] }
    const b: Visual = { kind: 'emoji_grid', rows: [['🍎', '🍐'], ['🍐', '🍎']] }
    expect(visualResetToken(a, 'p1')).toBe(visualResetToken(b, 'p1'))
  })

  test('changes when visual content or resetKey changes', () => {
    const a: Visual = { kind: 'dots', groups: [5, 3] }
    const b: Visual = { kind: 'dots', groups: [5, 4] }
    expect(visualResetToken(a, 'p1')).not.toBe(visualResetToken(b, 'p1'))
    expect(visualResetToken(a, 'p1')).not.toBe(visualResetToken(a, 'p2'))
    expect(visualResetToken(a)).not.toBe(visualResetToken(a, 'p1'))
  })
})

describe('toggleMarkedKey', () => {
  test('immutably adds and removes keys and reports new state', () => {
    const initial = new Set<string>()
    const k1 = emojiRowKey(0)
    const k2 = emojiGridKey(1, 2)
    const k3 = dotKey(0, 4)

    const step1 = toggleMarkedKey(initial, k1)
    expect(step1.markedNow).toBe(true)
    expect(step1.next.has(k1)).toBe(true)
    expect(initial.size).toBe(0)

    const step2 = toggleMarkedKey(step1.next, k2)
    const step3 = toggleMarkedKey(step2.next, k3)
    expect(step3.next.size).toBe(3)

    const step4 = toggleMarkedKey(step3.next, k1)
    expect(step4.markedNow).toBe(false)
    expect(step4.next.has(k1)).toBe(false)
    expect(step4.next.has(k2)).toBe(true)
    expect(step4.next.has(k3)).toBe(true)
    expect(step4.next.size).toBe(2)
  })
})
