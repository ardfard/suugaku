import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { AttemptSource, Domain, Problem } from '../../types'
import { api } from '../../api'
import { domainSwatch } from '../../lib/colors'
import { stageFromLevel, themeFromLevel } from '../../lib/stage'
import { ConfirmDialog, IconButton, ProgressBar, ThemeScope } from '../ui'
import { ProblemCard, type ProblemOutcome } from './ProblemCard'

export interface SessionProblem {
  problem: Problem
  level: number
  domain?: string | null
  lessonId?: string | null
  unitId?: string | null
  points?: number
  tags?: string[]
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
}

/** Problem player shared by practice, daily and challenge. */
export function ProblemSession({
  problems,
  source,
  domains,
  title,
  crumb,
  onFinish,
  onExit,
}: {
  problems: SessionProblem[]
  source: AttemptSource
  domains: Domain[] | undefined
  title: string
  crumb?: string
  onFinish: (s: SessionSummary, outcomes: ProblemOutcome[]) => void
  onExit: () => void
}) {
  const [index, setIndex] = useState(0)
  const [confirmExit, setConfirmExit] = useState(false)
  const outcomes = useRef<ProblemOutcome[]>([])
  const pending = useRef<Promise<unknown>[]>([])
  const failed = useRef(false)
  const started = useRef(performance.now())

  const current = problems[index]
  const theme = themeFromLevel(current?.level ?? 1)
  const domain = domains?.find((d) => d.id === current?.domain)
  const sw = domainSwatch(domains, current?.domain)

  const post = useCallback(
    (sp: SessionProblem, o: ProblemOutcome) => {
      const body = {
        problem_id: o.problemId,
        lesson_id: sp.lessonId ?? null,
        unit_id: sp.unitId ?? null,
        source,
        result: o.result,
        first_try: o.firstTry,
        hints_used: o.hintsUsed,
        duration_ms: o.durationMs,
      }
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

  const onDone = useCallback(
    async (o: ProblemOutcome) => {
      const sp = problems[index]
      outcomes.current.push(o)
      post(sp, o)
      if (index + 1 < problems.length) {
        setIndex(index + 1)
        window.scrollTo({ top: 0 })
        return
      }
      await Promise.all(pending.current)
      const os = outcomes.current
      let score = 0
      let maxScore = 0
      problems.forEach((p, i) => {
        const pts = p.points ?? 1
        maxScore += pts
        const oc = os[i]
        if (!oc) return
        if (oc.proofRatio !== undefined) score += Math.round(pts * oc.proofRatio)
        else if (oc.correct && oc.firstTry) score += pts
      })
      onFinish(
        {
          total: os.length,
          firstTryCorrect: os.filter((x) => (x.correct && x.firstTry) || x.result === 'self_full').length,
          correct: os.filter((x) => x.correct).length,
          hintsUsed: os.reduce((s, x) => s + x.hintsUsed, 0),
          durationMs: Math.round(performance.now() - started.current),
          toReview: os.filter((x) => !(x.result === 'self_full' || (x.result === 'correct' && x.firstTry))).length,
          score,
          maxScore,
          saveFailed: failed.current,
        },
        os,
      )
    },
    [index, problems, post, onFinish],
  )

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
  const progress = index / problems.length
  const counter = `${index + 1} / ${problems.length}`
  const askExit = () => (outcomes.current.length === 0 ? onExit() : setConfirmExit(true))

  return (
    <ThemeScope stage={stageFromLevel(current.level)} className="flex min-h-dvh flex-col">
      {theme === 'sd' ? (
        <header className="flex items-center gap-4 px-4 py-4 sm:gap-5 sm:px-10 sm:py-5">
          <IconButton label="Keluar" onClick={askExit}>
            <X aria-hidden className="h-[26px] w-[26px]" />
          </IconButton>
          <ProgressBar value={progress} height={16} label={`Soal ${counter}`} />
          <span className="shrink-0 font-fredoka text-xl font-semibold text-ink-2" aria-hidden>
            {counter}
          </span>
        </header>
      ) : (
        <header className="flex items-center gap-4 border-b border-line px-4 py-3.5 sm:px-8">
          <IconButton label="Keluar" size={40} onClick={askExit}>
            <X aria-hidden className="h-5 w-5" />
          </IconButton>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {crumb && <span className="truncate text-[13px] text-ink-3">{crumb}</span>}
            <span className="truncate text-base font-semibold text-ink">{title}</span>
          </div>
          <ProgressBar value={progress} height={8} className="hidden max-w-[240px] sm:block" label={`Soal ${counter}`} />
          <span className="shrink-0 text-sm font-semibold text-ink-2">{counter}</span>
        </header>
      )}
      <main className="flex flex-1 flex-col">
        <ProblemCard
          key={`${index}-${current.problem.id}`}
          problem={current.problem}
          theme={theme}
          meta={{ domainTitle: domain?.title, swatch: sw, level: current.level, number: index + 1, tags: current.tags }}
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
    </ThemeScope>
  )
}
