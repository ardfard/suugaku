import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, CircleCheck, CloudOff, Lightbulb, Repeat, RotateCcw, Star, Timer, Trophy } from 'lucide-react'
import type { Stage } from '../types'
import type { SessionSummary } from './problem/ProblemSession'
import { timerResultLabel } from '../lib/countdown'
import { minutesLabel } from '../lib/format'
import { sfx } from '../lib/sound'
import { ConfettiBurst, SparkleBurst } from './Effects'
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
  // Lock initial star count for celebration choreography so a later server sync
  // doesn't cancel pending star/fanfare timers or trigger a second confetti burst.
  const [initialStars] = useState(stars)

  useEffect(() => {
    const timers: number[] = []
    if (initialStars === null) {
      timers.push(window.setTimeout(() => sfx.fanfare(null), 120))
    } else {
      const earned = Math.max(0, Math.min(3, initialStars))
      for (let i = 0; i < earned; i++) {
        timers.push(window.setTimeout(() => sfx.star(i), 140 + i * 200))
      }
      timers.push(window.setTimeout(() => sfx.fanfare(earned), 140 + earned * 200 + 140))
    }
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [initialStars])

  const confettiIntensity = initialStars === null || initialStars >= 3 ? 'big' : initialStars === 2 ? 'medium' : 'gentle'

  return (
    <ThemeScope stage={stage}>
      <ConfettiBurst intensity={confettiIntensity} />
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
                  className={`relative flex items-center justify-center rounded-full ${on ? 'anim-star-pop' : 'anim-pop'}`}
                  style={{ width: d, height: d, background: on ? 'var(--star-tint)' : 'var(--surface-2)', animationDelay: `${100 + i * 200}ms` }}
                >
                  {on && big && <SparkleBurst spread={1.65} />}
                  <Star
                    aria-hidden
                    width={d * 0.6}
                    height={d * 0.6}
                    strokeWidth={2}
                    className={`${on ? 'text-star anim-float' : 'text-line'}`}
                    style={on ? { animationDelay: `${i * 220}ms` } : undefined}
                    fill={on ? 'var(--star)' : 'var(--line)'}
                  />
                </span>
              )
            })}
          </div>
        ) : (
          <span className="relative flex h-[120px] w-[120px] items-center justify-center rounded-full bg-star-tint anim-star-pop">
            <SparkleBurst spread={1.65} />
            <Trophy aria-hidden className="h-16 w-16 text-star anim-float" />
          </span>
        )}
        <div className="flex flex-col gap-3 anim-rise" style={{ animationDelay: '180ms' }}>
          <h1 className="m-0 font-display text-[34px] font-semibold text-ink sm:text-[44px]">{p.title(name)}</h1>
          <p className="m-0 font-body text-xl text-ink-2 sm:text-[22px]">{p.sub}</p>
        </div>
        <div className="grid w-full max-w-[640px] grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat delay={240} icon={<CircleCheck aria-hidden className="h-7 w-7 text-success" />} value={scoreLabel ?? `${summary.firstTryCorrect} / ${summary.total}`} label={scoreLabel ? 'poin' : 'benar di percobaan pertama'} />
          <Stat delay={320} icon={<Lightbulb aria-hidden className="h-7 w-7 text-star" />} value={String(summary.hintsUsed)} label="petunjuk dipakai" />
          <Stat delay={400} icon={<Timer aria-hidden className="h-7 w-7 text-sky" />} value={minutesLabel(summary.durationMs)} label="waktu belajar" />
        </div>
        {summary.timer && (
          <p className="m-0 flex items-center gap-3 rounded-full bg-surface-2 px-5 py-3.5 font-body text-[17px] font-bold text-ink-2 anim-rise" style={{ animationDelay: '440ms' }}>
            <Timer aria-hidden className="h-5 w-5 shrink-0" />
            {timerResultLabel(summary.timer)}
            {!summary.reachedAll && ' Selesaikan semua soal untuk mendapat bintang.'}
          </p>
        )}
        {summary.toReview > 0 && (
          <p className="m-0 flex items-center gap-3 rounded-full bg-violet-tint px-5 py-3.5 font-body text-[17px] font-bold text-violet anim-rise" style={{ animationDelay: '460ms' }}>
            <Repeat aria-hidden className="h-5 w-5 shrink-0" />
            {summary.toReview} soal akan muncul lagi besok supaya makin ingat.
          </p>
        )}
        {summary.saveFailed && (
          <p role="alert" className="m-0 flex items-center gap-3 rounded-full bg-warn-tint px-5 py-3 font-body text-base font-bold text-warn-ink anim-rise">
            <CloudOff aria-hidden className="h-5 w-5 shrink-0" /> Sebagian jawaban belum tersimpan. Periksa koneksi ke server.
          </p>
        )}
        {extra}
        <div className="flex flex-wrap items-center justify-center gap-4 anim-rise" style={{ animationDelay: '500ms' }}>
          {onRetry && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                sfx.whoosh()
                onRetry()
              }}
            >
              <RotateCcw aria-hidden className="h-5 w-5" /> Ulangi
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() => {
              sfx.tap()
              primary.onClick()
            }}
            disabled={saving}
            autoFocus
          >
            {saving ? 'Menyimpan…' : primary.label} <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
          </Button>
        </div>
      </main>
    </ThemeScope>
  )
}

function Stat({ icon, value, label, delay = 0 }: { icon: ReactNode; value: string; label: string; delay?: number }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-card bg-surface p-5 ring-line anim-rise" style={{ animationDelay: `${delay}ms` }}>
      {icon}
      <span className="font-display text-[30px] font-semibold text-ink">{value}</span>
      <span className="font-body text-base text-ink-2">{label}</span>
    </div>
  )
}
