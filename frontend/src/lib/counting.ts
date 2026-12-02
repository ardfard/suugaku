import type { Visual } from '../types'

export const isMissingItem = (s: string): boolean =>
  s === '❓' || s === '?' || s === '…' || s === '...' || s === '_'

export const isNumberishItem = (s: string): boolean =>
  /^[-+]?\d[\d.,]*$/.test(s.trim())

/** True when a single cell/item in `emoji_row` or `emoji_grid` can be crossed off while counting. */
export function isCountableCell(s: string | undefined): boolean {
  if (!s || s.trim() === '') return false
  return !isMissingItem(s) && !isNumberishItem(s)
}

function hasNumericTile(visual: Extract<Visual, { kind: 'emoji_row' | 'emoji_grid' }>): boolean {
  if (visual.kind === 'emoji_row') {
    return visual.items.some((s) => isNumberishItem(s))
  }
  return visual.rows.some((row) => row.some((cell) => isNumberishItem(cell)))
}

/** Number of individually crossable items in a visual (0 for non-counting kinds or numeric sequences). */
export function countableItemCount(visual: Visual | null | undefined): number {
  if (!visual) return 0
  switch (visual.kind) {
    case 'emoji_row':
      if (hasNumericTile(visual)) return 0
      return visual.items.filter((s) => isCountableCell(s)).length
    case 'emoji_grid': {
      if (hasNumericTile(visual)) return 0
      let count = 0
      for (const row of visual.rows) {
        for (const cell of row) {
          if (isCountableCell(cell)) count += 1
        }
      }
      return count
    }
    case 'dots': {
      let count = 0
      for (const n of visual.groups) {
        if (Number.isFinite(n) && n > 0) count += Math.floor(n)
      }
      return count
    }
    default:
      return 0
  }
}

/**
 * Whether a visual supports tap-to-cross-off counting.
 * Requires at least 2 countable items so single-icon illustrations (e.g. `['🎲']`) stay static.
 */
export function isCountableVisual(
  visual: Visual | null | undefined,
): visual is Extract<Visual, { kind: 'emoji_row' | 'emoji_grid' | 'dots' }> {
  return countableItemCount(visual) >= 2
}

/** Deterministic identity key so local cross-off marks reset when the visual or problem changes. */
export function visualResetToken(visual: Visual | null | undefined, resetKey?: string | number): string {
  const prefix = resetKey !== undefined ? `${String(resetKey)}\u0002` : ''
  if (!visual) return `${prefix}none`
  switch (visual.kind) {
    case 'emoji_row':
      return `${prefix}emoji_row:${visual.items.join('\u0000')}`
    case 'emoji_grid':
      return `${prefix}emoji_grid:${visual.rows.map((r) => r.join('\u0000')).join('\u0001')}`
    case 'dots':
      return `${prefix}dots:${visual.groups.join(',')}`
    default:
      return `${prefix}${visual.kind}`
  }
}

/** Pure immutable toggle of an item key in the crossed-off set. */
export function toggleMarkedKey(marked: ReadonlySet<string>, key: string): { next: Set<string>; markedNow: boolean } {
  const next = new Set(marked)
  if (next.has(key)) {
    next.delete(key)
    return { next, markedNow: false }
  }
  next.add(key)
  return { next, markedNow: true }
}

export const emojiRowKey = (index: number): string => `r:${index}`
export const emojiGridKey = (row: number, col: number): string => `g:${row}:${col}`
export const dotKey = (group: number, index: number): string => `d:${group}:${index}`
