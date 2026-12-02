import { describe, expect, test } from 'bun:test'
import type { StickerItem } from '../types'
import {
  diffNewStickers,
  earnedStickerIds,
  markStickersSeen,
  readSeenStickerIds,
  shouldCheckNewStickers,
  stickerSeenKey,
  writeSeenStickerIds,
  type StorageLike,
} from './stickers'

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
  }
}

const STICKERS: StickerItem[] = [
  {
    id: 'pantang-menyerah-1',
    title: 'Pantang Menyerah',
    description: 'Kamu berhasil menjawab benar setelah sempat salah sekali.',
    emoji: '🌱',
    category: 'effort',
    earned: true,
    progress: 1,
    target: 1,
  },
  {
    id: 'langkah-pertama',
    title: 'Langkah Pertama',
    description: 'Kamu menyelesaikan pelajaran pertamamu sampai tuntas.',
    emoji: '🚀',
    category: 'mastery',
    earned: true,
    progress: 1,
    target: 1,
  },
  {
    id: 'bangkit-lagi',
    title: 'Bangkit Lagi',
    description: 'Kamu mencoba ulang setelah salah dan berhasil benar pada 5 soal berbeda.',
    emoji: '💪',
    category: 'effort',
    earned: false,
    progress: 2,
    target: 5,
  },
]

describe('seen stickers storage helpers', () => {
  test('reads, deduplicates, and writes per-profile seen IDs cleanly', () => {
    const store = memoryStorage()
    expect(readSeenStickerIds('p1', store)).toBeNull()

    writeSeenStickerIds('p1', ['a', 'b', 'a'], store)
    expect(readSeenStickerIds('p1', store)).toEqual(['a', 'b'])
    expect(readSeenStickerIds('p2', store)).toBeNull()

    markStickersSeen('p2', STICKERS, store)
    expect(readSeenStickerIds('p2', store)).toEqual(['pantang-menyerah-1', 'langkah-pertama'])
  })

  test('handles missing storage, throwing storage, and corrupted JSON safely', () => {
    expect(readSeenStickerIds('p1', null)).toBeNull()
    expect(() => writeSeenStickerIds('p1', ['a'], null)).not.toThrow()

    const badJson = memoryStorage({ [stickerSeenKey('p1')]: '{not-json' })
    expect(readSeenStickerIds('p1', badJson)).toBeNull()

    const nonArray = memoryStorage({ [stickerSeenKey('p1')]: '{"a":1}' })
    expect(readSeenStickerIds('p1', nonArray)).toBeNull()

    const mixedTypes = memoryStorage({ [stickerSeenKey('p1')]: '["ok", 123, null, "also-ok"]' })
    expect(readSeenStickerIds('p1', mixedTypes)).toEqual(['ok', 'also-ok'])

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(readSeenStickerIds('p1', throwing)).toBeNull()
    expect(() => writeSeenStickerIds('p1', ['a'], throwing)).not.toThrow()
  })

  test('shouldCheckNewStickers avoids unnecessary fetches and catches new unlocks', () => {
    expect(shouldCheckNewStickers(null, 0)).toBe(false)
    expect(shouldCheckNewStickers([], 0)).toBe(false)
    expect(shouldCheckNewStickers(null, 3)).toBe(true) // initialize retroactive baseline
    expect(shouldCheckNewStickers([], 1)).toBe(true)
    expect(shouldCheckNewStickers(['pantang-menyerah-1'], 1)).toBe(false)
    expect(shouldCheckNewStickers(['pantang-menyerah-1'], 2)).toBe(true)
  })

  test('diffNewStickers suppresses first-visit spam and highlights genuinely new stickers', () => {
    expect(earnedStickerIds(STICKERS)).toEqual(['pantang-menyerah-1', 'langkah-pertama'])
    expect(diffNewStickers(null, STICKERS)).toEqual([])
    expect(diffNewStickers([], STICKERS).map((s) => s.id)).toEqual([
      'pantang-menyerah-1',
      'langkah-pertama',
    ])
    expect(diffNewStickers(['pantang-menyerah-1'], STICKERS).map((s) => s.id)).toEqual([
      'langkah-pertama',
    ])
    expect(diffNewStickers(['pantang-menyerah-1', 'langkah-pertama'], STICKERS)).toEqual([])
  })
})
