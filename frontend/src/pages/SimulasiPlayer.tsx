import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api, ApiError } from '../api'
import type { SimulasiDetail, SimulasiSection } from '../types'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { starsFor } from '../lib/answer'
import { offeredTimeLimit } from '../lib/countdown'
import { Button, EmptyState, ErrorState, Loading, ThemeScope } from '../components/ui'
import type { ProblemOutcome } from '../components/problem/ProblemCard'
import { ProblemSession, type SessionProblem, type SessionSummary } from '../components/problem/ProblemSession'
import { SessionResult } from '../components/SessionResult'

export interface SectionBreakdown {
  title: string
  points: number
  earned: number
  maxPoints: number
  firstTryCorrect: number
  total: number
}

export function computeSectionBreakdown(
  sections: SimulasiSection[],
  outcomes: ProblemOutcome[],
): SectionBreakdown[] {
  let cursor = 0
  return sections.map((sec) => {
    const count = sec.problems.length
    const slice = outcomes.slice(cursor, cursor + count)
    cursor += count
    const firstTryCorrect = slice.filter((o) => o.correct && o.firstTry).length
    return {
      title: sec.title,
      points: sec.points,
      earned: firstTryCorrect * sec.points,
      maxPoints: count * sec.points,
      firstTryCorrect,
      total: count,
    }
  })
}

function sectionTag(index: number, points: number): string {
  return `Bagian ${index + 1} · ${points} poin`
}

export function SimulasiPlayer() {
  const { id = '' } = useParams()
  const { me, curriculum, refresh } = useSession()
  const navigate = useNavigate()
  const sim = useAsync(() => api.simulasi(id), [id])
  const [run, setRun] = useState(0)
  const [result, setResult] = useState<{
    summary: SessionSummary
    breakdown: SectionBreakdown[]
    stars: number | null
    saving: boolean
  } | null>(null)

  if (sim.loading) return <Loading label="Menyiapkan simulasi…" />
  if (sim.error || !sim.data) {
    const nf = sim.error instanceof ApiError && sim.error.status === 404
    return (
      <ThemeScope stage={me.stage}>
        <ErrorState
          title={nf ? 'Simulasi tidak ditemukan' : undefined}
          message={nf ? 'Coba pilih simulasi dari daftar simulasi.' : errorMessage(sim.error)}
          onRetry={nf ? undefined : sim.reload}
          action={
            <Button variant="secondary" size="md" onClick={() => navigate('/simulasi')}>
              Daftar simulasi
            </Button>
          }
        />
      </ThemeScope>
    )
  }

  const s: SimulasiDetail = sim.data
  const stage = s.stage ?? me.stage
  const sessionProblems: SessionProblem[] = s.sections.flatMap((sec, secIdx) =>
    sec.problems.map((p) => ({
      problem: p,
      level: p.level,
      domain: p.domain,
      lessonId: p.lesson_id,
      unitId: p.unit_id,
      points: sec.points,
      tags: [sectionTag(secIdx, sec.points)],
    })),
  )
  const maxPoints = s.max_points || sessionProblems.reduce((acc, sp) => acc + (sp.points ?? 1), 0)

  if (sessionProblems.length === 0) {
    return (
      <ThemeScope stage={stage}>
        <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-4">
          <EmptyState
            icon="🏆"
            title="Simulasi sedang disiapkan"
            message="Belum ada soal di simulasi ini."
            action={
              <Button variant="primary" size="md" onClick={() => navigate('/simulasi')}>
                Daftar simulasi
              </Button>
            }
          />
        </main>
      </ThemeScope>
    )
  }

  if (result) {
    return (
      <SessionResult
        stage={stage}
        name={me.profile.name}
        summary={result.summary}
        stars={result.stars}
        saving={result.saving}
        scoreLabel={`${result.summary.score} / ${result.summary.maxScore}`}
        onRetry={() => {
          setResult(null)
          setRun((r) => r + 1)
        }}
        primary={{ label: 'Kembali ke simulasi', onClick: () => navigate('/simulasi') }}
        extra={
          <section
            aria-label="Rincian poin per bagian"
            className="flex w-full max-w-[640px] flex-col gap-3 rounded-card bg-surface p-5 text-left ring-line anim-rise"
            style={{ animationDelay: '440ms' }}
          >
            <h2 className="m-0 font-display text-lg font-semibold text-ink">
              Rincian poin per bagian
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {result.breakdown.map((b, i) => (
                <div
                  key={`${i}-${b.title}`}
                  className="flex flex-col gap-1 rounded-[16px] bg-surface-2 px-4 py-3"
                >
                  <span className="font-body text-sm font-bold text-ink-2">{b.title}</span>
                  <span className="font-display text-2xl font-semibold text-ink">
                    {b.earned} / {b.maxPoints}
                  </span>
                  <span className="font-body text-sm text-ink-2">
                    {b.firstTryCorrect} dari {b.total} benar pertama
                  </span>
                </div>
              ))}
            </div>
          </section>
        }
      />
    )
  }

  return (
    <ProblemSession
      key={run}
      problems={sessionProblems}
      source="simulasi"
      timeLimitMinutes={offeredTimeLimit(s.time_limit_minutes, stage)}
      domains={curriculum?.domains}
      onExit={() => navigate('/simulasi')}
      onFinish={async (summary, outcomes) => {
        const finalSummary = { ...summary, maxScore: maxPoints || summary.maxScore }
        const breakdown = computeSectionBreakdown(s.sections, outcomes)
        if (!summary.reachedAll) {
          // Cut short by the timer: show the result, but it isn't a completion.
          setResult({ summary: finalSummary, breakdown, stars: null, saving: false })
          void refresh()
          return
        }
        const clampedScore = Math.min(finalSummary.score, finalSummary.maxScore)
        setResult({
          summary: finalSummary,
          breakdown,
          stars: starsFor(clampedScore, finalSummary.maxScore),
          saving: true,
        })
        let stars: number | null = null
        let failed = summary.saveFailed
        try {
          stars = (await api.completeSimulasi(s.id, clampedScore, finalSummary.maxScore)).stars
        } catch {
          failed = true
        }
        void refresh()
        setResult((r) =>
          r
            ? {
                ...r,
                saving: false,
                stars: stars ?? r.stars,
                summary: { ...r.summary, saveFailed: failed },
              }
            : r,
        )
      }}
    />
  )
}
