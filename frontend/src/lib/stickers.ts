import type { StickerItem } from '../types'

const STORAGE_PREFIX = 'suugaku:stickers-seen:'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

export function stickerSeenKey(profileId: string): string {
  return `${STORAGE_PREFIX}${profileId}`
}

/**
 * Read the list of earned sticker IDs previously seen for this profile.
 * Returns `null` if no baseline has been recorded yet (or storage is unavailable/corrupted).
 */
export function readSeenStickerIds(profileId: string, storage: StorageLike | null = defaultStorage()): string[] | null {
  if (!profileId || !storage) return null
  try {
    const raw = storage.getItem(stickerSeenKey(profileId))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed.filter((x): x is string => typeof x === 'string')
  } catch {
    return null
  }
}

/** Persist the seen earned sticker IDs for this profile (silently ignores storage errors). */
export function writeSeenStickerIds(
  profileId: string,
  ids: readonly string[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!profileId || !storage) return
  try {
    const unique = Array.from(new Set(ids))
    storage.setItem(stickerSeenKey(profileId), JSON.stringify(unique))
  } catch {
    // ignore storage errors in private browsing / quota limits
  }
}

export function earnedStickerIds(stickers: readonly Pick<StickerItem, 'id' | 'earned'>[]): string[] {
  return stickers.filter((s) => s.earned).map((s) => s.id)
}

/** Mark all currently earned stickers in `stickers` as seen for `profileId`. */
export function markStickersSeen(
  profileId: string,
  stickers: readonly Pick<StickerItem, 'id' | 'earned'>[],
  storage: StorageLike | null = defaultStorage(),
): void {
  writeSeenStickerIds(profileId, earnedStickerIds(stickers), storage)
}

/**
 * Whether the client should fetch `/api/stickers` to check for newly earned stickers
 * (or initialize the seen baseline for an existing profile with retroactive stickers).
 */
export function shouldCheckNewStickers(seenIds: readonly string[] | null, earnedCount: number): boolean {
  if (earnedCount <= 0) return false
  if (seenIds === null) return true
  return earnedCount > seenIds.length
}

/**
 * Return stickers that are currently earned and were NOT in `seenIds`.
 * When `seenIds` is `null` (first visit for an existing profile with retroactive stickers),
 * returns `[]` so the UI initializes a baseline cleanly without jarring spam.
 */
export function diffNewStickers(seenIds: readonly string[] | null, stickers: readonly StickerItem[]): StickerItem[] {
  if (seenIds === null) return []
  const seen = new Set(seenIds)
  return stickers.filter((s) => s.earned && !seen.has(s.id))
}
