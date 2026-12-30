import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api, ApiError } from '../api'
import type { Challenge, Daily } from '../types'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { starsFor } from '../lib/answer'
import { offeredTimeLimit } from '../lib/countdown'
import { stageFromLevel } from '../lib/stage'
import { competitionLabel } from '../lib/competitions'
import { Button, EmptyState, ErrorState, Loading, ThemeScope } from '../components/ui'
import { ProblemSession, type SessionSummary } from '../components/problem/ProblemSession'
import { SessionResult } from '../components/SessionResult'

// ------------------------------------------------------------------ daily

export function DailyPage() {
  const { me, curriculum, refresh } = useSession()
  const navigate = useNavigate()
  const daily = useAsync(() => api.daily(), [])
  const [result, setResult] = useState<SessionSummary | null>(null)
  const [run, setRun] = useState(0)

  if (daily.loading) return <Loading label="Menyiapkan latihan harian…" />
  if (daily.error || !daily.data)
    return (
      <ThemeScope stage={me.stage}>
        <ErrorState message={errorMessage(daily.error)} onRetry={daily.reload} action={<Button variant="secondary" size="md" onClick={() => navigate('/')}>Ke beranda</Button>} />
      </ThemeScope>
    )
  const d: Daily = daily.data
  if (d.problems.length === 0)
    return (
      <ThemeScope stage={me.stage}>
        <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center gap-6 px-4">
          <EmptyState
            icon="🌤️"
            title="Belum ada soal harian"
            message="Mulai satu pelajaran dulu. Setelah itu, soal latihan dan ulangan akan muncul di sini setiap hari."
            action={
              <Button variant="primary" size="md" onClick={() => navigate('/peta')}>
                Buka peta
              </Button>
            }
          />
        </main>
      </ThemeScope>
    )

  if (result)
    return (
      <SessionResult
        stage={me.stage}
        name={me.profile.name}
        summary={result}
        stars={null}
        primary={{ label: 'Kembali ke beranda', onClick: () => navigate('/') }}
      />
    )

  return (
    <ProblemSession
      key={run}
      problems={d.problems.map((p) => ({
        problem: p,
        level: p.level,
        domain: p.domain,
        lessonId: p.lesson_id,
        unitId: p.unit_id,
        reviewProblemId: p.review_problem_id,
        tags: p.reason === 'review' ? ['Ulangan'] : undefined,
      }))}
      source="daily"
      domains={curriculum?.domains}
      onExit={() => navigate('/')}
      onFinish={(s) => {
        setResult(s)
        void refresh()
        setRun((r) => r + 1)
      }}
    />
  )
}

// ------------------------------------------------------------------ challenge

export function ChallengePage() {
  const { id = '' } = useParams()
  const { me, curriculum, refresh } = useSession()
  const navigate = useNavigate()
  const ch = useAsync(() => api.challenge(id), [id])
  const [run, setRun] = useState(0)
  const [result, setResult] = useState<{ summary: SessionSummary; stars: number | null; saving: boolean } | null>(null)

  if (ch.loading) return <Loading label="Menyiapkan tantangan…" />
  if (ch.error || !ch.data) {
    const nf = ch.error instanceof ApiError && ch.error.status === 404
    return (
      <ThemeScope stage={me.stage}>
        <ErrorState
          title={nf ? 'Tantangan tidak ditemukan' : undefined}
          message={nf ? 'Coba pilih tantangan dari halaman unit.' : errorMessage(ch.error)}
          onRetry={nf ? undefined : ch.reload}
          action={<Button variant="secondary" size="md" onClick={() => navigate('/peta')}>Buka peta</Button>}
        />
      </ThemeScope>
    )
  }
  const c: Challenge = ch.data
  const stage = c.stage ?? stageFromLevel(c.level)
  const unit = curriculum?.units.find((u) => u.id === c.unit)
  const comp = unit?.competitions[0]
  const maxScore = c.max_score ?? c.problems.reduce((s, p) => s + (p.points ?? 1), 0)

  if (c.problems.length === 0)
    return (
      <ThemeScope stage={stage}>
        <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-4">
          <EmptyState icon="🏆" title="Tantangan sedang disiapkan" message="Belum ada soal di tantangan ini." action={<Button variant="primary" size="md" onClick={() => navigate(`/unit/${c.unit}`)}>Kembali ke unit</Button>} />
        </main>
      </ThemeScope>
    )

  if (result)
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
        primary={{ label: 'Kembali ke unit', onClick: () => navigate(`/unit/${c.unit}`) }}
      />
    )

  return (
    <ProblemSession
      key={run}
      problems={c.problems.map((p) => ({
        problem: p,
        level: c.level,
        domain: c.domain,
        unitId: c.unit,
        points: p.points ?? 1,
        tags: [comp ? competitionLabel(comp) : null, `${p.points ?? 1} poin`].filter(Boolean) as string[],
      }))}
      source="challenge"
      timeLimitMinutes={offeredTimeLimit(c.time_limit_minutes, stage)}
      domains={curriculum?.domains}
      onExit={() => navigate(`/unit/${c.unit}`)}
      onFinish={async (s) => {
        const summary = { ...s, maxScore: maxScore || s.maxScore }
        if (!s.reachedAll) {
          // Cut short by the timer: show the result, but it isn't a completion.
          setResult({ summary, stars: null, saving: false })
          void refresh()
          return
        }
        setResult({ summary, stars: starsFor(summary.score, summary.maxScore), saving: true })
        let stars: number | null = null
        let failed = s.saveFailed
        try {
          stars = (await api.completeChallenge(c.id, Math.min(summary.score, summary.maxScore), summary.maxScore)).stars
        } catch {
          failed = true
        }
        void refresh()
        setResult((r) => (r ? { ...r, saving: false, stars: stars ?? r.stars, summary: { ...r.summary, saveFailed: failed } } : r))
      }}
    />
  )
}
