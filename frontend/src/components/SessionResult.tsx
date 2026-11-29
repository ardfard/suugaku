import type { ReactNode } from 'react'
import { ArrowRight, CircleCheck, CloudOff, Lightbulb, Repeat, RotateCcw, Star, Timer, Trophy } from 'lucide-react'
import type { Stage } from '../types'
import type { SessionSummary } from './problem/ProblemSession'
import { minutesLabel } from '../lib/format'
import { themeFromStage } from '../lib/stage'
import { Button, ThemeScope } from './ui'

function praise(stars: number | null, s: SessionSummary): { title: (n: string) => string; sub: string } {
  const usedHints = s.hintsUsed > 0
  const hadMisses = s.firstTryCorrect < s.total
  if (stars === 3) return { title: (n) => `Luar biasa, ${n}!`, sub: 'Kamu teliti dan sabar mengerjakan setiap soal.' }
  if (hadMisses && s.correct > s.firstTryCorrect)
    return { title: (n) => `Kerja bagus, ${n}!`, sub: 'Kamu terus mencoba sampai bisa. Itu hebat!' }
  if (usedHints) return { title: (n) => `Kerja bagus, ${n}!`, sub: 'Kamu memakai petunjuk dengan bijak dan tidak menyerah.' }
  if (stars === 2) return { title: (n) => `Kerja bagus, ${n}!`, sub: 'Usahamu terlihat. Latihan sedikit lagi, pasti makin lancar.' }
  return { title: (n) => `Terima kasih sudah berusaha, ${n}!`, sub: 'Setiap soal yang kamu coba membuat otakmu makin kuat.' }
}

export function SessionResult({
  stage,
  name,
  summary,
  stars,
  saving,
  scoreLabel,
  primary,
  onRetry,
  extra,
}: {
  stage: Stage
  name: string
  summary: SessionSummary
  /** null = no stars for this session type (daily) */
  stars: number | null
  saving?: boolean
  scoreLabel?: string
  primary: { label: string; onClick: () => void }
  onRetry?: () => void
  extra?: ReactNode
}) {
  const p = praise(stars, summary)
  const sd = themeFromStage(stage) === 'sd'
  return (
    <ThemeScope stage={stage}>
      <main className="flex min-h-dvh flex-col items-center justify-center gap-7 px-4 py-10 text-center">
        {stars !== null ? (
          <div className="flex items-end gap-4" role="img" aria-label={`${stars} dari 3 bintang`}>
            {[0, 1, 2].map((i) => {
              const big = i === 1
              const on = i < stars
              const d = big ? 120 : 88
              return (
                <span
                  key={i}
                  className="flex items-center justify-center rounded-full anim-pop"
                  style={{ width: d, height: d, background: on ? 'var(--star-tint)' : 'var(--surface-2)', animationDelay: `${i * 120}ms` }}
                >
                  <Star aria-hidden width={d * 0.6} height={d * 0.6} strokeWidth={2} className={on ? 'text-star' : 'text-line'} fill={on ? 'var(--star)' : 'var(--line)'} />
                </span>
              )
            })}
          </div>
        ) : (
          <span className="flex h-[120px] w-[120px] items-center justify-center rounded-full bg-star-tint anim-pop">
            <Trophy aria-hidden className="h-16 w-16 text-star" />
          </span>
        )}
        <div className="flex flex-col gap-3">
          <h1 className={`m-0 font-display font-semibold text-ink ${sd ? 'text-[34px] sm:text-[44px]' : 'text-3xl'}`}>{p.title(name)}</h1>
          <p className={`m-0 font-body text-ink-2 ${sd ? 'text-xl sm:text-[22px]' : 'text-lg'}`}>{p.sub}</p>
        </div>
        <div className="grid w-full max-w-[640px] grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat icon={<CircleCheck aria-hidden className="h-7 w-7 text-success" />} value={scoreLabel ?? `${summary.firstTryCorrect} / ${summary.total}`} label={scoreLabel ? 'poin' : 'benar di percobaan pertama'} />
          <Stat icon={<Lightbulb aria-hidden className="h-7 w-7 text-star" />} value={String(summary.hintsUsed)} label="petunjuk dipakai" />
          <Stat icon={<Timer aria-hidden className="h-7 w-7 text-sky" />} value={minutesLabel(summary.durationMs)} label="waktu belajar" />
        </div>
        {summary.toReview > 0 && (
          <p className="m-0 flex items-center gap-3 rounded-full bg-violet-tint px-5 py-3.5 font-body text-[17px] font-bold text-violet">
            <Repeat aria-hidden className="h-5 w-5 shrink-0" />
            {summary.toReview} soal akan muncul lagi besok supaya makin ingat.
          </p>
        )}
        {summary.saveFailed && (
          <p role="alert" className="m-0 flex items-center gap-3 rounded-full bg-warn-tint px-5 py-3 font-body text-base font-bold text-warn-ink">
            <CloudOff aria-hidden className="h-5 w-5 shrink-0" /> Sebagian jawaban belum tersimpan. Periksa koneksi ke server.
          </p>
        )}
        {extra}
        <div className="flex flex-wrap items-center justify-center gap-4">
          {onRetry && (
            <Button variant="secondary" size="md" onClick={onRetry}>
              <RotateCcw aria-hidden className="h-5 w-5" /> Ulangi
            </Button>
          )}
          <Button variant="primary" onClick={primary.onClick} disabled={saving} autoFocus>
            {saving ? 'Menyimpan…' : primary.label} <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
          </Button>
        </div>
      </main>
    </ThemeScope>
  )
}

function Stat({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-card bg-surface p-5 ring-line">
      {icon}
      <span className="font-display text-[30px] font-semibold text-ink [[data-stage=remaja]_&]:text-2xl">{value}</span>
      <span className="font-body text-base text-ink-2">{label}</span>
    </div>
  )
}
