import type { Stage } from '../types'

/** Below this the chip turns amber and screen readers get a heads-up. */
export const COUNTDOWN_LOW_MS = 5 * 60_000

/** How a session that ran with the opt-in timer went (null = timer not used). */
export interface TimerResult {
  limitMs: number
  usedMs: number
  /** Problems resolved before time ran out. */
  answeredInTime: number
  total: number
  expired: boolean
}

/**
 * Countdown offered for a problem set, or null. DESIGN.md §2: the timer is
 * opt-in and only for SD Akhir, so SD Awal never sees one even if content sets a limit.
 */
export function offeredTimeLimit(minutes: number | null | undefined, stage: Stage): number | null {
  if (stage !== 'sd-akhir' || !minutes || !Number.isFinite(minutes) || minutes <= 0) return null
  return minutes
}

/** "40:00", "4:05", "0:00". Rounds up so 0:00 only shows once time is really up. */
export function clockLabel(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Neutral pacing note for the result screen; never praises speed (DESIGN.md §2). */
export function timerResultLabel(t: TimerResult): string {
  const limit = Math.round(t.limitMs / 60_000)
  if (t.expired) return `${t.answeredInTime} dari ${t.total} soal selesai dalam ${limit} menit.`
  const used = Math.min(limit, Math.max(1, Math.ceil(t.usedMs / 60_000)))
  return `Semua soal selesai dalam ${used} dari ${limit} menit.`
}
