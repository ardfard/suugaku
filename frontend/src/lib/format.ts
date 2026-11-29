export function minutesLabel(ms: number): string {
  const m = Math.round(ms / 60000)
  return m < 1 ? '< 1 menit' : `${m} menit`
}

export function pct(x: number): string {
  return `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`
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
