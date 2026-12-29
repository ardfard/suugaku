import { useCallback, useEffect, useRef, useState } from 'react'
import { Flame, X } from 'lucide-react'
import type { AttemptBody, AttemptSource, Domain, Problem } from '../../types'
import { api } from '../../api'
import { domainSwatch } from '../../lib/colors'
import type { TimerResult } from '../../lib/countdown'
import { sfx } from '../../lib/sound'
import { stageFromLevel } from '../../lib/stage'
import { SoundToggle } from '../Effects'
import { AutoReadToggle } from '../ReadAloud'
import { ConfirmDialog, IconButton, ProgressBar, ThemeScope } from '../ui'
import { CountdownChip, CountdownOffer } from './Countdown'
import { ProblemCard, type ProblemOutcome } from './ProblemCard'

export interface SessionProblem {
  problem: Problem
  level: number
  domain?: string | null
  lessonId?: string | null
  unitId?: string | null
  reviewProblemId?: string | null
  points?: number
  tags?: string[]
}

export function buildAttemptBody(
  sp: Pick<SessionProblem, 'lessonId' | 'unitId' | 'reviewProblemId'>,
  o: ProblemOutcome,
  source: AttemptSource,
): AttemptBody {
  return {
    problem_id: o.problemId,
    lesson_id: sp.lessonId ?? null,
    unit_id: sp.unitId ?? null,
    source,
    result: o.result,
    first_try: o.firstTry,
    hints_used: o.hintsUsed,
    duration_ms: o.durationMs,
    response: o.response,
    ...(sp.reviewProblemId ? { review_problem_id: sp.reviewProblemId } : {}),
  }
}

export interface SessionSummary {
  total: number
  firstTryCorrect: number
  correct: number
  hintsUsed: number
  durationMs: number
  /** Problems that go to Leitner review (not right on the first try). */
  toReview: number
  score: number
  maxScore: number
  saveFailed: boolean
  /** Set when the child used the opt-in countdown. */
  timer?: TimerResult | null
}

/** Problem player shared by practice, daily and challenge. */
export function ProblemSession({
  problems,
  source,
  domains,
  timeLimitMinutes = null,
  onFinish,
  onExit,
}: {
  problems: SessionProblem[]
  source: AttemptSource
  domains: Domain[] | undefined
  /** Offer an opt-in countdown of this many minutes (see `offeredTimeLimit`). */
  timeLimitMinutes?: number | null
  onFinish: (s: SessionSummary, outcomes: ProblemOutcome[]) => void
  onExit: () => void
}) {
  const [index, setIndex] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [streak, setStreak] = useState(0)
  const [confirmExit, setConfirmExit] = useState(false)
  const outcomes = useRef<ProblemOutcome[]>([])
  const pending = useRef<Promise<unknown>[]>([])
  const failed = useRef(false)
  const started = useRef(performance.now())
  // Opt-in countdown: off until the child starts it on the first problem.
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [confirmTimerOff, setConfirmTimerOff] = useState(false)
  const [timeUp, setTimeUp] = useState(false)
  const timer = useRef<{ startedAt: number; limitMs: number; answeredAtExpiry: number | null } | null>(null)
  /** Resolved, but the child hasn't pressed "Lanjut" yet. */
  const resolved = useRef<ProblemOutcome | null>(null)
  const finishing = useRef(false)

  const current = problems[index]
  const domain = domains?.find((d) => d.id === current?.domain)
  const sw = domainSwatch(domains, current?.domain)

  const post = useCallback(
    (sp: SessionProblem, o: ProblemOutcome) => {
      const body = buildAttemptBody(sp, o, source)
      const p = api
        .attempt(body)
        .catch(() => new Promise((r) => setTimeout(r, 1200)).then(() => api.attempt(body)))
        .catch(() => {
          failed.current = true
        })
      pending.current.push(p)
    },
    [source],
  )

  const onResolved = useCallback((o: ProblemOutcome) => {
    resolved.current = o
    setAnswered(true)
    setStreak((s) => (o.correct && o.firstTry ? s + 1 : 0))
  }, [])

  const finishSession = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    const t = timer.current
    const usedMs = t ? Date.now() - t.startedAt : 0
    const durationMs = Math.round(performance.now() - started.current)
    await Promise.all(pending.current)
    // Outcomes line up with the start of `problems`; the rest were not reached before time ran out.
    const os = outcomes.current
    let score = 0
    let maxScore = 0
    problems.forEach((p, i) => {
      const pts = p.points ?? 1
      maxScore += pts
      const oc = os[i]
      if (!oc) return
      if (oc.correct && oc.firstTry) score += pts
    })
    onFinish(
      {
        total: os.length,
        firstTryCorrect: os.filter((x) => x.correct && x.firstTry).length,
        correct: os.filter((x) => x.correct).length,
        hintsUsed: os.reduce((s, x) => s + x.hintsUsed, 0),
        durationMs,
        toReview: os.filter((x) => !(x.correct && x.firstTry)).length,
        score,
        maxScore,
        saveFailed: failed.current,
        timer: t && {
          limitMs: t.limitMs,
          usedMs: Math.min(usedMs, t.limitMs),
          answeredInTime: t.answeredAtExpiry ?? os.length,
          total: problems.length,
          expired: t.answeredAtExpiry !== null,
        },
      },
      os,
    )
  }, [problems, onFinish])

  const onDone = useCallback(
    async (o: ProblemOutcome) => {
      if (finishing.current) return
      const sp = problems[index]
      resolved.current = null
      outcomes.current.push(o)
      post(sp, o)
      if (index + 1 < problems.length) {
        sfx.step()
        setAnswered(false)
        setIndex(index + 1)
        window.scrollTo({ top: 0 })
        return
      }
      setEndsAt(null)
      await finishSession()
    },
    [index, problems, post, finishSession],
  )

  const startTimer = () => {
    if (!timeLimitMinutes) return
    const now = Date.now()
    const limitMs = timeLimitMinutes * 60_000
    sfx.tap()
    timer.current = { startedAt: now, limitMs, answeredAtExpiry: null }
    setEndsAt(now + limitMs)
  }

  const stopTimer = () => {
    setConfirmTimerOff(false)
    // Time may have run out while the dialog was open; that result stands.
    if (timer.current?.answeredAtExpiry === null) timer.current = null
    setEndsAt(null)
  }

  const onExpire = useCallback(() => {
    const t = timer.current
    if (!t || t.answeredAtExpiry !== null || finishing.current) return
    const done = outcomes.current.length + (resolved.current ? 1 : 0)
    setEndsAt(null)
    // Everything is answered already, only "Selesai" is left to press.
    if (done >= problems.length) return
    t.answeredAtExpiry = done
    setConfirmExit(false)
    setConfirmTimerOff(false)
    setTimeUp(true)
  }, [problems.length])

  /** End at the time limit, keeping an answer that was checked but not dismissed. */
  const finishAtTimeUp = () => {
    setTimeUp(false)
    const o = resolved.current
    if (o) {
      resolved.current = null
      outcomes.current.push(o)
      post(problems[index], o)
    }
    if (outcomes.current.length === 0) onExit()
    else void finishSession()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmExit) {
        const t = e.target as HTMLElement | null
        if (t?.closest('dialog')) return
        e.preventDefault()
        if (index === 0 && outcomes.current.length === 0) onExit()
        else setConfirmExit(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirmExit, index, onExit])

  if (!current) return null
  const stage = stageFromLevel(current.level)
  const progress = (index + (answered ? 1 : 0)) / problems.length
  const counter = `${index + 1} / ${problems.length}`
  const askExit = () => (outcomes.current.length === 0 ? onExit() : setConfirmExit(true))

  return (
    <ThemeScope stage={stage} className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-2 px-4 py-4 sm:gap-5 sm:px-10 sm:py-5">
        <IconButton label="Keluar" onClick={askExit} size={56} mobileSize={44}>
          <X aria-hidden className="h-[24px] w-[24px] sm:h-[26px] sm:w-[26px]" />
        </IconButton>
        <ProgressBar value={progress} height={16} label={`Soal ${counter}`} />
        <span className="sr-only" aria-live="polite">
          {streak >= 2 ? `${streak} jawaban benar berturut-turut!` : ''}
        </span>
        {streak >= 2 && (
          <span
            key={streak}
            aria-hidden
            className="flex shrink-0 items-center gap-1 rounded-full bg-star-tint px-2.5 py-1 font-fredoka text-sm font-semibold text-star-ink anim-pop sm:px-3 sm:py-1.5 sm:text-base"
            title={`${streak} benar berturut-turut!`}
          >
            <Flame className="h-[16px] w-[16px] anim-flame sm:h-[18px] sm:w-[18px]" style={{ color: 'var(--amber)' }} />
            {streak}
          </span>
        )}
        <span className="hidden shrink-0 font-fredoka text-xl font-semibold text-ink-2 min-[400px]:inline" aria-hidden>
          {counter}
        </span>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {endsAt !== null ? (
            <CountdownChip endsAt={endsAt} onExpire={onExpire} onClick={() => setConfirmTimerOff(true)} />
          ) : (
            timeLimitMinutes != null &&
            index === 0 &&
            !answered &&
            !timeUp &&
            timer.current === null && <CountdownOffer minutes={timeLimitMinutes} onStart={startTimer} />
          )}
          {stage === 'sd-awal' && <AutoReadToggle size={48} mobileSize={44} />}
          <SoundToggle size={48} mobileSize={44} />
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        <ProblemCard
          key={`${index}-${current.problem.id}`}
          problem={current.problem}
          meta={{ domainTitle: domain?.title, swatch: sw, level: current.level, tags: current.tags }}
          streak={streak}
          onResolved={onResolved}
          onDone={onDone}
          doneLabel={index + 1 < problems.length ? 'Lanjut' : 'Selesai'}
        />
      </main>
      <ConfirmDialog
        open={confirmExit}
        title="Keluar dari latihan?"
        message="Jawaban yang sudah kamu kerjakan tetap tersimpan. Kamu bisa lanjut lagi nanti."
        confirmLabel="Keluar"
        cancelLabel="Lanjut belajar"
        onConfirm={onExit}
        onCancel={() => setConfirmExit(false)}
      />
      <ConfirmDialog
        open={confirmTimerOff}
        title="Matikan timer?"
        message="Kamu tetap bisa mengerjakan semua soal tanpa batas waktu."
        confirmLabel="Matikan"
        cancelLabel="Lanjut pakai timer"
        onConfirm={stopTimer}
        onCancel={() => setConfirmTimerOff(false)}
      />
      <ConfirmDialog
        open={timeUp}
        title="Waktu habis"
        message="Kamu boleh melanjutkan soal yang tersisa tanpa timer, atau melihat hasilnya sekarang."
        confirmLabel="Lihat hasil"
        cancelLabel="Lanjut tanpa timer"
        onConfirm={finishAtTimeUp}
        onCancel={() => setTimeUp(false)}
      />
    </ThemeScope>
  )
}
