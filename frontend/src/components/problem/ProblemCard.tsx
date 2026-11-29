import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, CornerDownLeft, Eye, Lightbulb, PencilLine, RotateCcw, Square, SquareCheck } from 'lucide-react'
import type { AttemptResult, Problem, Theme } from '../../types'
import { checkAnswer, correctAnswerText, isComplete, proofResult, type Response } from '../../lib/answer'
import type { Swatch } from '../../lib/colors'
import { PRAISE_CORRECT, PRAISE_CORRECT_RETRY, PRAISE_RETRY, PRAISE_REVEAL, pick } from '../../lib/format'
import { MathText } from '../MathText'
import { Visual } from '../Visual'
import { ReadAloud } from '../ReadAloud'
import { Button, DomainPill, Pill, Stars } from '../ui'
import { ChoiceOptions, FractionAnswer, NumberAnswer, TextAnswer, applyKey, emptyResponse, type Mark } from './AnswerInputs'

export interface ProblemOutcome {
  problemId: string
  result: AttemptResult
  firstTry: boolean
  /** Final answer correct (choice/number/...) or proof fully self-assessed. */
  correct: boolean
  hintsUsed: number
  durationMs: number
  /** Proof only: fraction of rubric points claimed. */
  proofRatio?: number
}

type Phase = 'answer' | 'retry' | 'correct' | 'reveal' | 'proof-write' | 'proof-assess'

export interface ProblemMeta {
  domainTitle?: string | null
  swatch: Swatch
  level: number
  /** e.g. "SOAL 4" (remaja card label) */
  number?: number
  tags?: string[]
}

const DIFFICULTY = ['', 'Mudah', 'Sedang', 'Sulit']

export function ProblemCard({
  problem,
  theme,
  meta,
  onDone,
  doneLabel = 'Lanjut',
}: {
  problem: Problem
  theme: Theme
  meta: ProblemMeta
  onDone: (o: ProblemOutcome) => void
  doneLabel?: string
}) {
  const answer = problem.answer
  const isProof = answer.type === 'proof'
  const isChoice = answer.type === 'choice' || answer.type === 'choice_visual'
  const [phase, setPhase] = useState<Phase>(isProof ? 'proof-write' : 'answer')
  const [response, setResponse] = useState<Response | null>(emptyResponse(answer.type))
  const [lastWrong, setLastWrong] = useState<number | null>(null)
  const [hints, setHints] = useState(0)
  const [checked, setChecked] = useState<boolean[]>(() => (answer.type === 'proof' ? answer.rubric.map(() => false) : []))
  const [fracActive, setFracActive] = useState<'n' | 'd'>('n')
  const [message, setMessage] = useState('')
  const start = useRef(performance.now())
  const outcome = useRef<ProblemOutcome | null>(null)
  const triedOnce = useRef(false)
  const sd = theme === 'sd'
  const maxHints = Math.min(3, problem.hints.length)
  const finished = phase === 'correct' || phase === 'reveal'
  const locked = finished || phase === 'retry'

  const complete = isComplete(answer, response)

  const finish = useCallback(
    (result: AttemptResult, firstTry: boolean, correct: boolean, proofRatio?: number) => {
      outcome.current = {
        problemId: problem.id,
        result,
        firstTry,
        correct,
        hintsUsed: hints,
        durationMs: Math.round(performance.now() - start.current),
        proofRatio,
      }
    },
    [problem.id, hints],
  )

  const check = useCallback(() => {
    if (phase !== 'answer' || !response || !complete) return
    const ok = checkAnswer(answer, response)
    const firstTry = !triedOnce.current
    if (ok) {
      finish('correct', firstTry, true)
      setMessage(firstTry ? pick(PRAISE_CORRECT) : pick(PRAISE_CORRECT_RETRY))
      setPhase('correct')
    } else if (!triedOnce.current) {
      triedOnce.current = true
      setLastWrong(response.type === 'choice' ? response.index : -1)
      setMessage(pick(PRAISE_RETRY))
      setPhase('retry')
    } else {
      setLastWrong(response.type === 'choice' ? response.index : -1)
      finish('incorrect', false, false)
      setMessage(pick(PRAISE_REVEAL))
      setPhase('reveal')
    }
  }, [phase, response, complete, answer, finish])

  const retry = useCallback(() => {
    setPhase('answer')
    setLastWrong(null)
    setResponse(emptyResponse(answer.type))
    setFracActive('n')
  }, [answer.type])

  const showHint = useCallback(() => {
    if (finished || isProof) return
    setHints((h) => Math.min(maxHints, h + 1))
  }, [finished, isProof, maxHints])

  const sent = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Focus the first answer field on mount (and after "Coba lagi").
  useEffect(() => {
    if (phase !== 'answer') return
    const id = requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector<HTMLInputElement>('input:not([disabled])')
      if (el && document.activeElement !== el && !(document.activeElement instanceof HTMLInputElement)) el.focus()
    })
    return () => cancelAnimationFrame(id)
  }, [phase])
  const emit = useCallback(() => {
    if (!outcome.current || sent.current) return
    sent.current = true
    onDone(outcome.current)
  }, [onDone])
  const next = emit

  const proof = answer.type === 'proof' ? proofResult(answer.rubric, checked) : null
  const saveProof = useCallback(() => {
    if (!proof) return
    finish(proof.result, true, proof.result === 'self_full', proof.max ? proof.score / proof.max : 0)
    emit()
  }, [proof, finish, emit])

  const selectChoice = useCallback(
    (i: number) => {
      if (phase === 'retry') {
        setPhase('answer')
        setLastWrong(null)
      } else if (phase !== 'answer') return
      setResponse({ type: 'choice', index: i })
    },
    [phase],
  )

  // ------------------------------------------------------------ keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if (t?.closest('dialog')) return
      if (e.key === 'Enter') {
        if (t?.tagName === 'BUTTON' && !t.hasAttribute('data-choice')) return // let buttons click
        if (t?.tagName === 'TEXTAREA') return
        e.preventDefault()
        if (phase === 'answer') check()
        else if (phase === 'retry') retry()
        else if (finished) next()
        else if (phase === 'proof-write') setPhase('proof-assess')
        else if (phase === 'proof-assess') saveProof()
        return
      }
      const numericField = inField && ['decimal', 'numeric'].includes(t?.getAttribute('inputmode') ?? '')
      if ((e.key === 'h' || e.key === 'H') && (!inField || numericField)) {
        e.preventDefault()
        showHint()
        return
      }
      if (inField) return
      if (isChoice && /^[1-5]$/.test(e.key)) {
        const i = Number(e.key) - 1
        const n = answer.type === 'choice' || answer.type === 'choice_visual' ? answer.options.length : 0
        if (i < n) {
          e.preventDefault()
          selectChoice(i)
        }
        return
      }
      // physical keyboard for the sd keypad
      if (sd && (phase === 'answer' || phase === 'retry') && response && (response.type === 'number' || response.type === 'fraction')) {
        const k = e.key === 'Backspace' ? 'back' : e.key === '.' ? ',' : e.key
        if (!/^(\d|,|back)$/.test(k)) return
        if (response.type === 'fraction' && k === ',') return
        e.preventDefault()
        if (phase === 'retry') {
          setPhase('answer')
          setLastWrong(null)
        }
        setResponse((r) => {
          if (!r) return r
          if (r.type === 'number') return { ...r, value: applyKey(r.value, k) }
          if (r.type === 'fraction')
            return fracActive === 'n' ? { ...r, numerator: applyKey(r.numerator, k, 6) } : { ...r, denominator: applyKey(r.denominator, k, 6) }
          return r
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, check, retry, finished, next, saveProof, showHint, isChoice, answer, selectChoice, sd, response, fracActive])

  // ------------------------------------------------------------ pieces
  const readText = useMemo(() => {
    let t = problem.prompt
    if (answer.type === 'choice') t += '. ' + answer.options.map((o, i) => `${'ABCDE'[i]}: ${o}`).join('. ')
    return t
  }, [problem.prompt, answer])

  const status: 'none' | 'correct' | 'wrong' = phase === 'correct' ? 'correct' : phase === 'retry' || phase === 'reveal' ? 'wrong' : 'none'

  const editResponse = (r: Response) => {
    if (phase === 'retry') {
      setPhase('answer')
      setLastWrong(null)
    }
    setResponse(r)
  }

  let answerArea: ReactNode = null
  if (answer.type === 'choice' || answer.type === 'choice_visual') {
    const n = answer.options.length
    const marks: Mark[] = Array.from({ length: n }, (_, i) => {
      if (phase === 'correct' && response?.type === 'choice' && response.index === i) return 'correct'
      if (phase === 'reveal') {
        if (i === answer.correct) return 'reveal-correct'
        if (i === lastWrong) return 'wrong'
        return 'none'
      }
      if (phase === 'retry' && i === lastWrong) return 'wrong'
      if (response?.type === 'choice' && response.index === i) return 'selected'
      return 'none'
    })
    answerArea = (
      <ChoiceOptions
        options={answer.type === 'choice' ? answer.options : undefined}
        visualOptions={answer.type === 'choice_visual' ? answer.options : undefined}
        marks={marks}
        onSelect={selectChoice}
        disabled={finished}
        theme={theme}
        layout={n === 4 || n === 2 ? (sd ? 'grid' : 'list') : n === 3 && sd ? 'grid' : 'list'}
      />
    )
  } else if (answer.type === 'number' && response?.type === 'number') {
    answerArea = (
      <NumberAnswer
        value={response.value}
        onChange={(v) => editResponse({ type: 'number', value: v })}
        unit={answer.unit}
        theme={theme}
        disabled={finished}
        status={status}
        autoFocus
      />
    )
  } else if (answer.type === 'fraction' && response?.type === 'fraction') {
    answerArea = (
      <FractionAnswer
        numerator={response.numerator}
        denominator={response.denominator}
        onChange={(n, d) => editResponse({ type: 'fraction', numerator: n, denominator: d })}
        theme={theme}
        disabled={finished}
        status={status}
        active={fracActive}
        setActive={setFracActive}
      />
    )
  } else if (answer.type === 'text' && response?.type === 'text') {
    answerArea = (
      <TextAnswer value={response.value} onChange={(v) => editResponse({ type: 'text', value: v })} theme={theme} disabled={finished} status={status} />
    )
  }

  const hintBox =
    hints > 0 ? (
      <div className="flex w-full flex-col gap-2.5 rounded-card bg-star-tint p-5 anim-rise" aria-live="polite">
        {problem.hints.slice(0, hints).map((h, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-[15px] font-bold text-[var(--hint-ink)] [[data-stage=remaja]_&]:text-sm [[data-stage=remaja]_&]:font-semibold">
              <Lightbulb aria-hidden className="h-[18px] w-[18px] text-star" /> Petunjuk {i + 1} dari {maxHints}
            </div>
            <MathText as="p" className="m-0 text-(length:--body-size) leading-normal text-[var(--hint-ink-2)]" text={h} />
          </div>
        ))}
      </div>
    ) : null

  const metaRow = (
    <div className={`flex flex-wrap items-center gap-2.5 ${sd ? 'justify-center' : ''}`}>
      {meta.domainTitle && (
        <DomainPill title={sd ? `${meta.domainTitle} · Level ${meta.level}` : meta.domainTitle} main={meta.swatch.main} tint={meta.swatch.tint} text={meta.swatch.text} />
      )}
      {!sd && meta.tags?.map((t) => (
        <Pill key={t} bg="var(--surface-2)" color="var(--ink-2)">
          {t}
        </Pill>
      ))}
      {sd ? (
        <Stars value={problem.difficulty} size={16} label={`Tingkat kesulitan ${problem.difficulty} dari 3`} />
      ) : (
        <Pill bg="var(--surface-2)" color="var(--ink-2)">
          <span aria-hidden>{'★'.repeat(problem.difficulty) + '☆'.repeat(Math.max(0, 3 - problem.difficulty))}</span> {DIFFICULTY[problem.difficulty] ?? ''}
        </Pill>
      )}
    </div>
  )

  const proofNote = isProof ? (
    <div className="flex w-full items-center gap-3 rounded-[8px] bg-surface-2 p-4 text-[15px] leading-snug text-ink-2">
      <PencilLine aria-hidden className="h-5 w-5 shrink-0" />
      <span>Tulis buktimu di kertas dulu. Setelah selesai, buka solusi model dan nilai dirimu dengan rubrik.</span>
    </div>
  ) : null

  const solution =
    answer.type === 'proof' && phase === 'proof-assess' ? (
      <section aria-label="Solusi model" className="flex w-full flex-col gap-2.5 rounded-card bg-surface p-6 ring-line anim-rise">
        <h3 className="m-0 text-base font-semibold text-ink">Solusi model</h3>
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {answer.solution.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold" style={{ background: meta.swatch.tint, color: meta.swatch.text }}>
                {i + 1}
              </span>
              <MathText className="flex-1 text-base leading-6 text-ink" text={s} />
            </li>
          ))}
        </ol>
      </section>
    ) : null

  const rubricPanel =
    answer.type === 'proof' ? (
      phase === 'proof-assess' ? (
        <div className="flex flex-col gap-3.5">
          <div>
            <h3 className="m-0 text-lg font-semibold text-ink">Nilai dirimu</h3>
            <p className="m-0 mt-1 text-sm text-ink-2">Centang bagian yang ada di buktimu.</p>
          </div>
          {answer.rubric.map((r, i) => {
            const on = checked[i]
            return (
              <button
                key={i}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => setChecked((c) => c.map((x, j) => (j === i ? !x : x)))}
                className="flex min-h-12 w-full items-center gap-3 rounded-[8px] p-3 text-left transition"
                style={{ background: on ? meta.swatch.tint : 'var(--surface)', boxShadow: `inset 0 0 0 1px ${on ? meta.swatch.main : 'var(--line)'}` }}
              >
                {on ? (
                  <SquareCheck aria-hidden className="h-6 w-6 shrink-0" style={{ color: meta.swatch.main }} />
                ) : (
                  <Square aria-hidden className="h-6 w-6 shrink-0 text-ink-3" />
                )}
                <MathText className="flex-1 text-sm text-ink" text={r.criterion} />
                <span className="shrink-0 text-[13px] font-semibold text-ink-2">{r.points} poin</span>
              </button>
            )
          })}
          <div className="flex items-center justify-between py-2">
            <span className="text-[15px] font-semibold text-ink">Skor</span>
            <span className="text-2xl font-bold text-ink" aria-live="polite">
              {proof!.score} / {proof!.max}
            </span>
          </div>
          <Button variant="primary" size="md" className="w-full" onClick={saveProof}>
            Simpan & lanjut <ArrowRight aria-hidden className="h-5 w-5" />
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <h3 className="m-0 text-lg font-semibold text-ink">Sudah selesai menulis?</h3>
          <p className="m-0 text-sm text-ink-2">Buka solusi model, lalu bandingkan dengan buktimu. Jujur pada diri sendiri, ya. Ini untuk belajar.</p>
          <Button variant="primary" size="md" className="w-full" onClick={() => setPhase('proof-assess')}>
            <Eye aria-hidden className="h-5 w-5" /> Lihat solusi model
          </Button>
        </div>
      )
    ) : null

  const correctText = phase === 'reveal' ? correctAnswerText(answer) : null
  const feedback = (finished || phase === 'retry') && (
    <Feedback
      kind={phase === 'correct' ? 'correct' : phase === 'retry' ? 'retry' : 'reveal'}
      title={message}
      explanation={finished ? problem.explanation ?? null : null}
      correctText={correctText}
      hintAvailable={phase === 'retry' && hints < maxHints}
      onHint={showHint}
      onAction={phase === 'retry' ? retry : next}
      actionLabel={phase === 'retry' ? 'Coba lagi' : doneLabel}
      theme={theme}
    />
  )

  // ------------------------------------------------------------ layouts
  if (sd) {
    return (
      <>
        <div ref={rootRef} className="flex w-full flex-1 flex-col items-center gap-6 px-4 pb-8 pt-3 sm:gap-7 sm:px-10 lg:px-[120px]">
          {metaRow}
          <div className="flex max-w-[900px] items-center gap-4">
            <MathText as="h1" className="m-0 text-center font-display text-(length:--prompt-size) font-semibold leading-tight text-ink" text={problem.prompt} />
            <ReadAloud text={readText} theme={theme} />
          </div>
          {problem.visual && <Visual visual={problem.visual} />}
          {hintBox && <div className="w-full max-w-[640px]">{hintBox}</div>}
          {proofNote && <div className="w-full max-w-[720px]">{proofNote}</div>}
          {solution && <div className="w-full max-w-[720px]">{solution}</div>}
          {answerArea}
          {rubricPanel && <div className="w-full max-w-[560px] rounded-card bg-surface p-6 ring-line">{rubricPanel}</div>}
        </div>
        {!isProof && (
          <div className="sticky bottom-0 z-10 w-full">
            {feedback || (
              <div className="flex items-center justify-between gap-3 border-t-2 border-line bg-surface px-4 py-4 sm:px-10 sm:py-5">
                <Button variant="secondary" size="md" onClick={showHint} disabled={hints >= maxHints || locked} aria-label={`Petunjuk, ${hints} dari ${maxHints} sudah dibuka`}>
                  <Lightbulb aria-hidden className="h-5 w-5 text-star" />
                  Petunjuk{hints > 0 ? ` ${hints}/${maxHints}` : ''}
                </Button>
                <Button variant="success" onClick={check} disabled={!complete || phase !== 'answer'} className="min-w-[180px] sm:min-w-[260px]">
                  Periksa <Check aria-hidden className="h-[22px] w-[22px]" />
                </Button>
              </div>
            )}
          </div>
        )}
      </>
    )
  }

  // remaja: problem column + answer panel
  return (
    <div ref={rootRef} className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 p-4 sm:p-8 lg:flex-row lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        {metaRow}
        <div className="flex w-full flex-col gap-4 rounded-card bg-surface p-6 ring-line sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold tracking-[1px] text-ink-3">
              {meta.number ? `SOAL ${meta.number}` : 'SOAL'}
              {isProof ? ' · URAIAN' : ''}
            </span>
            <ReadAloud text={readText} theme={theme} size={40} />
          </div>
          <MathText as="div" className="text-(length:--prompt-size) leading-[1.5] text-ink" text={problem.prompt} />
          {problem.visual && <Visual visual={problem.visual} />}
          {problem.source && <p className="m-0 text-[13px] text-ink-3">{problem.source}</p>}
        </div>
        {proofNote}
        {hintBox}
        {solution}
      </div>
      <aside className="flex w-full shrink-0 flex-col gap-4 rounded-card bg-surface p-6 ring-line lg:sticky lg:top-6 lg:w-[400px]" aria-label="Panel jawaban">
        {isProof ? (
          rubricPanel
        ) : (
          <>
            <h2 className="m-0 text-lg font-semibold text-ink">Jawabanmu</h2>
            {answerArea}
            <p className="m-0 text-[13px] text-ink-3">{answerHelp(problem)}</p>
            {feedback || (
              <>
                <Button variant="primary" size="md" className="w-full" onClick={check} disabled={!complete || phase !== 'answer'}>
                  Periksa <CornerDownLeft aria-hidden className="h-[18px] w-[18px]" />
                </Button>
                <Button variant="secondary" size="sm" className="w-full" onClick={showHint} disabled={hints >= maxHints || locked}>
                  <Lightbulb aria-hidden className="h-4 w-4 text-star" />
                  {maxHints === 0 ? 'Tidak ada petunjuk' : hints >= maxHints ? 'Semua petunjuk sudah dibuka' : 'Petunjuk berikutnya'}
                </Button>
              </>
            )}
          </>
        )}
        <div className="h-px w-full bg-line" />
        <Shortcuts proof={isProof} choice={isChoice} />
      </aside>
    </div>
  )
}

function answerHelp(p: Problem): string {
  switch (p.answer.type) {
    case 'number':
      return `Isian singkat · bilangan${p.answer.unit ? ` (${p.answer.unit})` : ''}. Desimal boleh pakai koma.`
    case 'fraction':
      return 'Pecahan · bentuk yang senilai juga diterima.'
    case 'text':
      return 'Jawaban singkat · huruf besar/kecil dan spasi tidak dipermasalahkan.'
    case 'choice':
    case 'choice_visual':
      return 'Pilih satu jawaban.'
    default:
      return ''
  }
}

function Shortcuts({ proof, choice }: { proof: boolean; choice: boolean }) {
  const rows: [string, string][] = proof
    ? [
        ['Enter', 'Lanjut'],
        ['Esc', 'Keluar'],
      ]
    : [
        ['Enter', 'Periksa'],
        ['H', 'Petunjuk'],
        ...(choice ? ([['1–5', 'Pilih jawaban']] as [string, string][]) : []),
        ['Esc', 'Keluar'],
      ]
  return (
    <dl className="m-0 hidden flex-col gap-2 sm:flex" aria-label="Pintasan keyboard">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center gap-2.5">
          <dt>
            <kbd className="rounded-[6px] bg-surface-2 px-2 py-0.5 font-inter text-xs font-semibold text-ink ring-line">{k}</kbd>
          </dt>
          <dd className="m-0 text-[13px] text-ink-2">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function Feedback({
  kind,
  title,
  explanation,
  correctText,
  hintAvailable,
  onHint,
  onAction,
  actionLabel,
  theme,
}: {
  kind: 'correct' | 'retry' | 'reveal'
  title: string
  explanation: string | null
  correctText: string | null
  hintAvailable: boolean
  onHint: () => void
  onAction: () => void
  actionLabel: string
  theme: Theme
}) {
  const ok = kind === 'correct'
  const colors = ok
    ? { bg: 'var(--success-tint)', line: 'var(--success)', title: 'var(--success-ink)', body: 'var(--success-ink-2)' }
    : { bg: 'var(--warn-tint)', line: 'var(--warn)', title: 'var(--warn-ink)', body: 'var(--warn-ink-2)' }
  const Icon = ok ? Check : kind === 'retry' ? RotateCcw : Lightbulb
  const sd = theme === 'sd'
  const button = (
    <Button variant={ok ? 'success' : 'warn'} size={sd ? 'lg' : 'md'} onClick={onAction} autoFocus className={sd ? 'min-w-[160px] sm:min-w-[220px]' : 'w-full'}>
      {actionLabel} {kind === 'retry' ? <RotateCcw aria-hidden className="h-5 w-5" /> : <ArrowRight aria-hidden className="h-5 w-5" />}
    </Button>
  )
  const body = (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span
          aria-hidden
          className={`flex shrink-0 items-center justify-center rounded-full text-white anim-pop ${sd ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-10 w-10'}`}
          style={{ background: colors.line }}
        >
          <Icon className={sd ? 'h-8 w-8' : 'h-5 w-5'} strokeWidth={3} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className={`m-0 font-display font-semibold ${sd ? 'text-[22px] sm:text-[26px]' : 'text-base'}`} style={{ color: colors.title }}>
            <span className="sr-only">{ok ? 'Benar. ' : kind === 'retry' ? 'Belum tepat. ' : 'Belum tepat. '}</span>
            {title}
          </p>
          {correctText && (
            <p className={`m-0 font-body font-bold ${sd ? 'text-lg sm:text-xl' : 'text-sm'}`} style={{ color: colors.body }}>
              Jawabannya: <MathText text={correctText} />
            </p>
          )}
          {explanation && <MathText as="p" className={`m-0 font-body ${sd ? 'text-lg sm:text-xl' : 'text-sm leading-relaxed'}`} text={explanation} />}
          {hintAvailable && (
            <button type="button" onClick={onHint} className="w-fit p-0 text-left font-body text-base font-bold underline underline-offset-4" style={{ color: colors.body, background: 'none', border: 0 }}>
              Mau lihat petunjuk?
            </button>
          )}
        </div>
      </div>
    </>
  )
  if (!sd) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-4 rounded-[8px] p-4 anim-rise" style={{ background: colors.bg, boxShadow: `inset 0 0 0 1px ${colors.line}`, color: colors.body }}>
        {body}
        {button}
      </div>
    )
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-4 px-4 py-5 anim-rise sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-10 sm:py-6"
      style={{ background: colors.bg, borderTop: `3px solid ${colors.line}`, color: colors.body }}
    >
      {body}
      {button}
    </div>
  )
}
