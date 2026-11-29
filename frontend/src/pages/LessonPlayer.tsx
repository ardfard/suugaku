import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, ArrowRight, BookOpen, CircleHelp, Eye, X } from 'lucide-react'
import { api, ApiError } from '../api'
import type { Lesson, Step, UnitDetail } from '../types'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { domainSwatch, type Swatch } from '../lib/colors'
import { starsFor } from '../lib/answer'
import { themeFromStage } from '../lib/stage'
import { MathText } from '../components/MathText'
import { Visual } from '../components/Visual'
import { ReadAloud } from '../components/ReadAloud'
import { Button, ErrorState, IconButton, Loading, ThemeScope } from '../components/ui'
import { ProblemCard, type ProblemOutcome } from '../components/problem/ProblemCard'
import { ProblemSession, type SessionSummary } from '../components/problem/ProblemSession'
import { SessionResult } from '../components/SessionResult'

export function LessonPlayer() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { me } = useSession()
  const lesson = useAsync(() => api.lesson(id), [id])

  if (lesson.loading) return <Loading label="Menyiapkan pelajaran…" />
  if (lesson.error || !lesson.data) {
    const nf = lesson.error instanceof ApiError && lesson.error.status === 404
    return (
      <ThemeScope stage={me.stage}>
        <ErrorState
          title={nf ? 'Pelajaran tidak ditemukan' : undefined}
          message={nf ? 'Coba pilih pelajaran lain dari peta.' : errorMessage(lesson.error)}
          onRetry={nf ? undefined : lesson.reload}
          action={
            <Button variant="primary" size="md" onClick={() => navigate('/peta')}>
              Buka peta
            </Button>
          }
        />
      </ThemeScope>
    )
  }
  return <LessonFlow key={lesson.data.id} lesson={lesson.data} startInPractice={params.get('latihan') === '1'} />
}

type Phase = { kind: 'steps' } | { kind: 'practice'; run: number } | { kind: 'result'; summary: SessionSummary; stars: number | null; saving: boolean }

function LessonFlow({ lesson, startInPractice }: { lesson: Lesson; startInPractice: boolean }) {
  const navigate = useNavigate()
  const { me, curriculum, refresh } = useSession()
  const domains = curriculum?.domains
  const domain = domains?.find((d) => d.id === lesson.domain)
  const sw = domainSwatch(domains, lesson.domain)
  const [phase, setPhase] = useState<Phase>(startInPractice && lesson.practice.length > 0 ? { kind: 'practice', run: 0 } : { kind: 'steps' })
  const [unit, setUnit] = useState<UnitDetail | null>(null)
  const checkOutcomes = useState<ProblemOutcome[]>([])[0]

  const exitToUnit = useCallback(() => navigate(`/unit/${lesson.unit}`), [navigate, lesson.unit])

  const complete = useCallback(
    async (summary: SessionSummary) => {
      setPhase({ kind: 'result', summary, stars: starsFor(summary.firstTryCorrect, summary.total), saving: true })
      let stars: number | null = null
      let failed = summary.saveFailed
      try {
        const r = await api.completeLesson(lesson.id, summary.firstTryCorrect, summary.total)
        stars = r.stars
      } catch {
        failed = true
      }
      api.unit(lesson.unit).then(setUnit, () => undefined)
      void refresh()
      setPhase((p) =>
        p.kind === 'result' ? { ...p, saving: false, stars: stars ?? p.stars, summary: { ...p.summary, saveFailed: failed } } : p,
      )
    },
    [lesson.id, lesson.unit, refresh],
  )

  const finishSteps = useCallback(() => {
    if (lesson.practice.length > 0) {
      setPhase({ kind: 'practice', run: 0 })
      return
    }
    // No practice: the check steps decide the stars.
    const os = checkOutcomes
    void complete({
      total: os.length,
      firstTryCorrect: os.filter((o) => o.correct && o.firstTry).length,
      correct: os.filter((o) => o.correct).length,
      hintsUsed: os.reduce((s, o) => s + o.hintsUsed, 0),
      durationMs: os.reduce((s, o) => s + o.durationMs, 0),
      toReview: os.filter((o) => !(o.correct && o.firstTry)).length,
      score: 0,
      maxScore: 0,
      saveFailed: false,
    })
  }, [lesson.practice.length, checkOutcomes, complete])

  if (phase.kind === 'practice') {
    return (
      <ProblemSession
        key={phase.run}
        problems={lesson.practice.map((p) => ({ problem: p, level: lesson.level, domain: lesson.domain, lessonId: lesson.id, unitId: lesson.unit }))}
        source="practice"
        domains={domains}
        title={`Latihan: ${lesson.title}`}
        crumb={[domain?.title, `Level ${lesson.level}`, lesson.unit_title].filter(Boolean).join(' · ')}
        onExit={exitToUnit}
        onFinish={(s) => void complete(s)}
      />
    )
  }

  if (phase.kind === 'result') {
    const idx = unit?.lessons.findIndex((l) => l.id === lesson.id) ?? -1
    const nextLesson = unit && idx >= 0 ? unit.lessons[idx + 1] : undefined
    return (
      <SessionResult
        stage={lesson.stage}
        name={me.profile.name}
        summary={phase.summary}
        stars={phase.stars}
        saving={phase.saving}
        onRetry={lesson.practice.length > 0 ? () => setPhase({ kind: 'practice', run: Date.now() }) : undefined}
        primary={
          nextLesson
            ? { label: 'Pelajaran berikutnya', onClick: () => navigate(`/pelajaran/${nextLesson.id}`) }
            : { label: 'Kembali ke unit', onClick: exitToUnit }
        }
      />
    )
  }

  return (
    <StepPlayer
      lesson={lesson}
      sw={sw}
      domainTitle={domain?.title}
      onExit={exitToUnit}
      onCheck={(step, o) => {
        checkOutcomes.push(o)
        api
          .attempt({
            problem_id: o.problemId,
            lesson_id: lesson.id,
            unit_id: lesson.unit,
            source: 'lesson',
            result: o.result,
            first_try: o.firstTry,
            hints_used: o.hintsUsed,
            duration_ms: o.durationMs,
          })
          .catch(() => undefined)
        void step
      }}
      onFinish={finishSteps}
    />
  )
}

const TAGS: Record<Step['type'], { label: string; Icon: typeof Eye; bg: string; color: string }> = {
  explain: { label: 'PENJELASAN', Icon: BookOpen, bg: 'var(--sky-tint)', color: '#1F6CB5' },
  example: { label: 'CONTOH', Icon: Eye, bg: 'var(--star-tint)', color: 'var(--star-ink)' },
  check: { label: 'CEK PEMAHAMAN', Icon: CircleHelp, bg: 'var(--violet-tint)', color: '#6243C9' },
}

function StepPlayer({
  lesson,
  sw,
  domainTitle,
  onExit,
  onCheck,
  onFinish,
}: {
  lesson: Lesson
  sw: Swatch
  domainTitle?: string
  onExit: () => void
  onCheck: (stepIndex: number, o: ProblemOutcome) => void
  onFinish: () => void
}) {
  const [i, setI] = useState(0)
  const [revealed, setRevealed] = useState(1)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const steps = lesson.steps
  const step = steps[i]
  const theme = themeFromStage(lesson.stage)
  const sd = theme === 'sd'
  const last = i === steps.length - 1

  const go = useCallback(
    (to: number) => {
      if (to >= steps.length) return onFinish()
      if (to < 0) return
      setI(to)
      setRevealed(1)
      window.scrollTo({ top: 0 })
    },
    [steps.length, onFinish],
  )

  const exampleLeft = step?.type === 'example' ? step.solution.length - revealed : 0
  const primary = useCallback(() => {
    if (step?.type === 'example' && exampleLeft > 0) setRevealed((r) => r + 1)
    else go(i + 1)
  }, [step, exampleLeft, go, i])

  useEffect(() => {
    if (step?.type === 'check') return // ProblemCard owns the keys
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('dialog')) return
      if (e.key === 'Enter' && t?.tagName !== 'BUTTON') {
        e.preventDefault()
        primary()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onExit()
      } else if (e.key === 'ArrowRight' && t?.tagName !== 'INPUT') primary()
      else if (e.key === 'ArrowLeft' && t?.tagName !== 'INPUT') go(i - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, i, primary, onExit, go])

  useEffect(() => {
    if (step?.type !== 'check') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, onExit])

  if (!step) {
    return (
      <ThemeScope stage={lesson.stage}>
        <ErrorState title="Pelajaran ini belum punya langkah" message="Langsung ke latihan saja, yuk." action={<Button onClick={onFinish}>Mulai latihan</Button>} />
      </ThemeScope>
    )
  }

  const tag = TAGS[step.type]
  const readText = step.type === 'explain' ? step.text : step.type === 'example' ? [step.problem, ...step.solution.slice(0, revealed)].join('. ') : step.problem.prompt

  return (
    <ThemeScope stage={lesson.stage} className="flex min-h-dvh flex-col">
      <header className={`flex items-center gap-4 px-4 sm:gap-5 sm:px-10 ${sd ? 'py-4 sm:py-5' : 'border-b border-line py-3.5'}`}>
        <IconButton label="Keluar dari pelajaran" onClick={onExit} size={sd ? 56 : 40}>
          <X aria-hidden className={sd ? 'h-[26px] w-[26px]' : 'h-5 w-5'} />
        </IconButton>
        <div className="flex flex-1 gap-2" role="progressbar" aria-label={`Langkah ${i + 1} dari ${steps.length}`} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={i + 1}>
          {steps.map((_, k) => (
            <span key={k} className="flex-1 rounded-full transition-colors" style={{ height: sd ? 12 : 8, background: k < i ? sw.main : k === i ? sw.tint : 'var(--surface-2)', boxShadow: k === i ? `inset 0 0 0 2px ${sw.main}` : undefined }} />
          ))}
        </div>
        {step.type !== 'check' ? <ReadAloud text={readText} theme={theme} size={sd ? 56 : 40} /> : <span className="hidden w-14 sm:block" />}
      </header>

      {step.type === 'check' ? (
        <main className="flex flex-1 flex-col">
          <div className="flex justify-center pt-2">
            <TagPill tag={tag} />
          </div>
          <ProblemCard
            key={i}
            problem={step.problem}
            theme={theme}
            meta={{ domainTitle, swatch: sw, level: lesson.level }}
            doneLabel={last ? (lesson.practice.length ? 'Mulai latihan' : 'Selesai') : 'Lanjut'}
            onDone={(o) => {
              if (!checked.has(i)) {
                setChecked(new Set(checked).add(i))
                onCheck(i, o)
              }
              go(i + 1)
            }}
          />
        </main>
      ) : (
        <>
          <main key={i} className={`mx-auto flex w-full flex-1 flex-col items-center gap-7 px-4 pb-10 pt-4 anim-fade sm:px-10 ${sd ? 'max-w-[1000px]' : 'max-w-[860px]'}`}>
            <TagPill tag={tag} />
            {step.type === 'explain' ? (
              <>
                <MathText as="p" className={`m-0 text-center font-body leading-normal text-ink ${sd ? 'text-[24px] sm:text-[28px]' : 'text-lg'}`} text={step.text} />
                {step.visual && <Visual visual={step.visual} />}
              </>
            ) : (
              <>
                <MathText as="h1" className="m-0 text-center font-display text-(length:--prompt-size) font-semibold leading-tight text-ink" text={step.problem} />
                {step.visual && <Visual visual={step.visual} />}
                <ol className="m-0 flex w-full list-none flex-col gap-3.5 p-0" aria-live="polite">
                  {step.solution.map((line, k) =>
                    k < revealed ? (
                      <li key={k} className="flex items-center gap-4 anim-rise">
                        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-lg font-semibold text-white" style={{ background: sw.main }}>
                          {k + 1}
                        </span>
                        <MathText className={`flex-1 font-body text-ink ${sd ? 'text-[22px] sm:text-2xl' : 'text-lg'}`} text={line} />
                      </li>
                    ) : k === revealed ? (
                      <li key={k} aria-hidden className="flex items-center gap-4 opacity-35">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-lg font-semibold text-white" style={{ background: sw.main }}>
                          {k + 1}
                        </span>
                        <span className="h-5 flex-1 rounded-full bg-line" style={{ maxWidth: 360 }} />
                      </li>
                    ) : null,
                  )}
                </ol>
              </>
            )}
          </main>
          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t-2 border-line bg-surface px-4 py-4 sm:px-10 sm:py-5">
            <Button variant="secondary" size="md" onClick={() => go(i - 1)} disabled={i === 0}>
              <ArrowLeft aria-hidden className="h-5 w-5" /> Kembali
            </Button>
            <Button variant="primary" onClick={primary} className="min-w-[180px] sm:min-w-[260px]">
              {step.type === 'example' && exampleLeft > 0 ? 'Langkah berikutnya' : last ? (lesson.practice.length ? 'Mulai latihan' : 'Selesai') : 'Lanjut'}
              <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
            </Button>
          </div>
        </>
      )}
    </ThemeScope>
  )
}

function TagPill({ tag }: { tag: (typeof TAGS)[keyof typeof TAGS] }) {
  const { Icon } = tag
  return (
    <span className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-body text-sm font-bold tracking-[1.2px]" style={{ background: tag.bg, color: tag.color }}>
      <Icon aria-hidden className="h-[18px] w-[18px]" /> {tag.label}
    </span>
  )
}
