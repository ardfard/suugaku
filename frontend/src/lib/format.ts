export function minutesLabel(ms: number): string {
  const m = Math.round(ms / 60000)
  return m < 1 ? '< 1 menit' : `${m} menit`
}

export function durationLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 dtk'
  if (ms < 1000) return '< 1 dtk'
  const totalSec = Math.round(ms / 1000)
  if (totalSec < 60) return `${totalSec} dtk`
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return s === 0 ? `${m} mnt` : `${m} mnt ${s} dtk`
}

/** Mirrors `progress::slow_threshold_ms_for_level`: L1–L2 → 60 s, L3–L4 → 90 s, L5–L6 → 150 s. */
export function slowThresholdMsForLevel(level: number | null | undefined): number {
  if (level != null && level >= 5) return 150_000
  if (level != null && level >= 3) return 90_000
  return 60_000
}

export function pct(x: number): string {
  return `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`
}

export function levelsLabel(levels: number[]): string {
  if (levels.length === 0) return ''
  if (levels.length === 1) return `Kelas ${levels[0]}`
  const contiguous = levels.every((l, i) => i === 0 || l === levels[i - 1] + 1)
  if (contiguous) return `Kelas ${levels[0]}–${levels[levels.length - 1]}`
  return `Kelas ${levels.join(', ')}`
}

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
export function shortDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? iso : DAYS[d.getDay()]
}

export function dayMonth(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export function pick<T>(xs: T[]): T {
  return xs[Math.floor(Math.random() * xs.length)]
}

export const PRAISE_CORRECT = [
  'Hebat! Kamu teliti sekali.',
  'Bagus! Kamu berpikir dengan cermat.',
  'Mantap! Usahamu berhasil.',
  'Benar! Kamu tekun sekali.',
  'Keren! Kamu memperhatikan dengan baik.',
]

export const PRAISE_CORRECT_RETRY = ['Benar! Kamu tidak menyerah.', 'Nah, itu dia! Mencoba lagi itu hebat.', 'Benar! Usahamu membuahkan hasil.']

export const PRAISE_RETRY = ['Hampir! Coba sekali lagi.', 'Belum tepat. Ayo coba lagi, kamu pasti bisa.', 'Coba lihat lagi pelan-pelan.']

export const PRAISE_REVEAL = ['Tidak apa-apa, ayo lihat caranya.', 'Salah itu bagian dari belajar. Ini caranya.']
