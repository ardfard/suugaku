import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Flag, Keyboard, Lightbulb, Pencil, RotateCcw } from 'lucide-react'
import { api } from '../../api'
import type { AttemptResponse, AttemptResult, Problem, StoredResponse } from '../../types'
import { checkAnswer, correctAnswerText, isComplete, type Response } from '../../lib/answer'
import type { InkStroke } from '../../lib/ink'
import { stageFromLevel } from '../../lib/stage'
import { buildFeedbackReadText, speakAuto, stopSpeaking, useAutoReadEnabled, useSpeechSupported } from '../../lib/speech'
import type { Swatch } from '../../lib/colors'
import { PRAISE_CORRECT, PRAISE_CORRECT_RETRY, PRAISE_RETRY, PRAISE_REVEAL, pick } from '../../lib/format'
import { sfx } from '../../lib/sound'
import { SparkleBurst } from '../Effects'
import { MathText } from '../MathText'
import { Visual } from '../Visual'
import { ReadAloud } from '../ReadAloud'
import { Button, DomainPill, Pill, Stars } from '../ui'
import { ChoiceOptions, FractionAnswer, NumberAnswer, TextAnswer, applyKey, emptyResponse, type Mark } from './AnswerInputs'
import { InkOverlay } from './InkOverlay'

export interface ProblemOutcome {
  problemId: string
  result: AttemptResult
  firstTry: boolean
  /** Final answer correct (on either try). */
  correct: boolean
  hintsUsed: number
  durationMs: number
  response: AttemptResponse
}

type Phase = 'answer' | 'retry' | 'correct' | 'reveal'

export interface ProblemMeta {
  domainTitle?: string | null
  swatch: Swatch
  /** Level of the unit; levels 4–6 get the SD Akhir layout (DESIGN.md §4). */
  level: number
  tags?: string[]
}

export function ProblemCard({
  problem,
  meta,
  onDone,
  onResolved,
  streak = 0,
  doneLabel = 'Lanjut',
}: {
  problem: Problem
  meta: ProblemMeta
  onDone: (o: ProblemOutcome) => void
  onResolved?: (o: ProblemOutcome) => void
  streak?: number
  doneLabel?: string
}) {
  const answer = problem.answer
  const isChoice = answer.type === 'choice' || answer.type === 'choice_visual'
  const [phase, setPhase] = useState<Phase>('answer')
  const [response, setResponse] = useState<Response | null>(emptyResponse(answer.type))
  const [lastWrong, setLastWrong] = useState<number | null>(null)
  const [hints, setHints] = useState(0)
  const [fracActive, setFracActive] = useState<'n' | 'd'>('n')
  const [message, setMessage] = useState('')
  const [drawing, setDrawing] = useState(false)
  const [strokes, setStrokes] = useState<InkStroke[]>([])
  const [reportState, setReportState] = useState<'idle' | 'confirm' | 'sending' | 'sent' | 'error'>('idle')
  const start = useRef(performance.now())
  const outcome = useRef<ProblemOutcome | null>(null)
  const triedOnce = useRef(false)
  const triesRef = useRef<StoredResponse[]>([])
  const reportSendingRef = useRef(false)
  const stage = stageFromLevel(meta.level)
  const akhir = stage === 'sd-akhir'
  const speechSupported = useSpeechSupported()
  const autoRead = useAutoReadEnabled()
  const canAutoRead = autoRead && stage === 'sd-awal' && speechSupported
  const hasVisual = Boolean(problem.visual)
  const maxHints = Math.min(3, problem.hints.length)
  const finished = phase === 'correct' || phase === 'reveal'

  // Reset per-problem scratchpad/report state (callers also remount with `key`).
  useEffect(() => {
    setDrawing(false)
    setStrokes([])
    setReportState('idle')
    triesRef.current = []
    reportSendingRef.current = false
  }, [problem.id])

  const complete = isComplete(answer, response)

  const finish = useCallback(
    (result: AttemptResult, firstTry: boolean, correct: boolean) => {
      const o: ProblemOutcome = {
        problemId: problem.id,
        result,
        firstTry,
        correct,
        hintsUsed: hints,
        durationMs: Math.round(performance.now() - start.current),
        response: { tries: [...triesRef.current] },
      }
      outcome.current = o
      onResolved?.(o)
    },
    [problem.id, hints, onResolved],
  )

  const check = useCallback(() => {
    if (phase !== 'answer' || !response || !complete) return
    triesRef.current.push({ ...response })
    const ok = checkAnswer(answer, response)
    const firstTry = !triedOnce.current
    if (ok) {
      sfx.correct(firstTry ? streak : 0)
      finish('correct', firstTry, true)
      setMessage(firstTry ? pick(PRAISE_CORRECT) : pick(PRAISE_CORRECT_RETRY))
      setPhase('correct')
    } else if (!triedOnce.current) {
      sfx.retry()
      triedOnce.current = true
      setLastWrong(response.type === 'choice' ? response.index : -1)
      setMessage(pick(PRAISE_RETRY))
      setPhase('retry')
    } else {
      sfx.reveal()
      setLastWrong(response.type === 'choice' ? response.index : -1)
      finish('incorrect', false, false)
      setMessage(pick(PRAISE_REVEAL))
      setPhase('reveal')
    }
  }, [phase, response, complete, answer, finish, streak])

  const retry = useCallback(() => {
    sfx.tap()
    setPhase('answer')
    setLastWrong(null)
    setResponse(emptyResponse(answer.type))
    setFracActive('n')
  }, [answer.type])

  const showHint = useCallback(() => {
    if (finished || hints >= maxHints) return
    sfx.hint()
    setHints((h) => Math.min(maxHints, h + 1))
  }, [finished, hints, maxHints])

  const toggleDrawing = useCallback(() => {
    if (finished) return
    sfx.tap()
    setDrawing((d) => !d)
  }, [finished])

  const activatePen = useCallback(() => {
    if (!finished) setDrawing(true)
  }, [finished])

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

  const selectChoice = useCallback(
    (i: number) => {
      if (phase === 'retry') {
        setPhase('answer')
        setLastWrong(null)
      } else if (phase !== 'answer') return
      sfx.select()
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
        return
      }
      const numericField = inField && ['decimal', 'numeric'].includes(t?.getAttribute('inputmode') ?? '')
      if ((e.key === 'h' || e.key === 'H') && (!inField || numericField)) {
        e.preventDefault()
        showHint()
        return
      }
      if ((e.key === 'c' || e.key === 'C') && (!inField || numericField)) {
        e.preventDefault()
        toggleDrawing()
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
      // physical keyboard for the on-screen keypad
      if ((phase === 'answer' || phase === 'retry') && response && (response.type === 'number' || response.type === 'fraction')) {
        if (response.type === 'fraction' && ['/', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault()
          setFracActive(e.key === 'ArrowUp' ? 'n' : 'd')
          return
        }
        const k = e.key === 'Backspace' ? 'back' : e.key === '.' ? ',' : e.key
        if (!/^(\d|,|back)$/.test(k)) return
        if (response.type === 'fraction' && k === ',') return
        e.preventDefault()
        if (k === 'back') sfx.backspace()
        else if (/^\d$/.test(k)) sfx.tap(Number(k))
        else sfx.tap()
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
  }, [phase, check, retry, finished, next, showHint, toggleDrawing, isChoice, answer, selectChoice, response, fracActive])

  // ------------------------------------------------------------ pieces
  const readText = useMemo(() => {
    let t = problem.prompt
    if (answer.type === 'choice') t += '. ' + answer.options.map((o, i) => `${'ABCDE'[i]}: ${o}`).join('. ')
    return t
  }, [problem.prompt, answer])

  const correctText = phase === 'reveal' ? correctAnswerText(answer) : null
  const feedbackExplanation = finished ? problem.explanation ?? null : null
  const feedbackReadText = useMemo(
    () => buildFeedbackReadText(message, correctText, feedbackExplanation),
    [message, correctText, feedbackExplanation],
  )

  const promptOwner = `prompt:${problem.id}`
  const feedbackOwner = `feedback:${problem.id}`

  // ------------------------------------------------------------ auto-read (SD Awal opt-in)
  const autoReadPromptId = useRef<string | null>(null)
  const prevHints = useRef(hints)
  const prevPhase = useRef<Phase>(phase)

  useEffect(
    () => () => {
      autoReadPromptId.current = null
      stopSpeaking()
    },
    [],
  )

  useEffect(() => {
    if (!canAutoRead || phase !== 'answer') return
    if (autoReadPromptId.current === problem.id) return
    autoReadPromptId.current = problem.id
    speakAuto(readText, promptOwner, 150)
  }, [canAutoRead, phase, problem.id, promptOwner, readText])

  useEffect(() => {
    if (hints > prevHints.current && hints > 0 && canAutoRead) {
      const idx = hints - 1
      const h = problem.hints[idx]
      if (h) speakAuto(h, `hint:${problem.id}:${idx}`, 300)
    }
    prevHints.current = hints
  }, [hints, canAutoRead, problem.hints, problem.id])

  useEffect(() => {
    if (prevPhase.current === 'retry' && phase === 'answer') {
      stopSpeaking(feedbackOwner)
    }
    const enteredFeedback =
      phase !== prevPhase.current && (phase === 'retry' || phase === 'correct' || phase === 'reveal')
    prevPhase.current = phase
    if (enteredFeedback && canAutoRead && feedbackReadText) {
      speakAuto(feedbackReadText, feedbackOwner, 450)
    }
  }, [phase, canAutoRead, feedbackReadText, feedbackOwner])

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
        layout={!akhir && n >= 2 && n <= 4 ? 'grid' : 'list'}
      />
    )
  } else if (answer.type === 'number' && response?.type === 'number') {
    answerArea = (
      <NumberAnswer
        value={response.value}
        onChange={(v) => editResponse({ type: 'number', value: v })}
        unit={answer.unit}
        disabled={finished}
        status={status}
        stacked={akhir}
      />
    )
  } else if (answer.type === 'fraction' && response?.type === 'fraction') {
    answerArea = (
      <FractionAnswer
        numerator={response.numerator}
        denominator={response.denominator}
        onChange={(n, d) => editResponse({ type: 'fraction', numerator: n, denominator: d })}
        disabled={finished}
        status={status}
        active={fracActive}
        setActive={setFracActive}
        stacked={akhir}
      />
    )
  } else if (answer.type === 'text' && response?.type === 'text') {
    answerArea = (
      <TextAnswer value={response.value} onChange={(v) => editResponse({ type: 'text', value: v })} disabled={finished} status={status} />
    )
  }

  const hintBox =
    hints > 0 ? (
      <div className="flex w-full flex-col gap-2.5 rounded-card bg-star-tint p-5 anim-rise">
        {problem.hints.slice(0, hints).map((h, i) => (
          <div key={i} className="flex items-start justify-between gap-3 anim-rise">
            <div className="flex min-w-0 flex-1 flex-col gap-1" aria-live="polite">
              <div className="flex items-center gap-2 text-[15px] font-bold text-[var(--hint-ink)]">
                <Lightbulb aria-hidden className="h-[18px] w-[18px] text-star anim-wiggle" /> Petunjuk {i + 1} dari {maxHints}
              </div>
              <MathText as="p" className="m-0 text-(length:--body-size) leading-normal text-[var(--hint-ink-2)]" text={h} />
            </div>
            <ReadAloud
              text={h}
              size={44}
              tone="hint"
              ownerId={`hint:${problem.id}:${i}`}
              label={`Bacakan petunjuk ${i + 1}`}
            />
          </div>
        ))}
      </div>
    ) : null

  const metaRow = (
    <div className={`flex flex-wrap items-center gap-2.5 ${akhir ? '' : 'justify-center'}`}>
      {meta.domainTitle && (
        <DomainPill title={`${meta.domainTitle} · Level ${meta.level}`} main={meta.swatch.main} tint={meta.swatch.tint} text={meta.swatch.text} />
      )}
      {akhir ? (
        meta.tags?.map((t) => (
          <Pill key={t} bg="var(--surface-2)" color="var(--ink-2)">
            {t}
          </Pill>
        ))
      ) : (
        <Stars value={problem.difficulty} size={16} label={`Tingkat kesulitan ${problem.difficulty} dari 3`} />
      )}
    </div>
  )

  const feedback = (finished || phase === 'retry') && (
    <Feedback
      kind={phase === 'correct' ? 'correct' : phase === 'retry' ? 'retry' : 'reveal'}
      title={message}
      explanation={feedbackExplanation}
      correctText={correctText}
      ownerId={feedbackOwner}
      hintAvailable={phase === 'retry' && hints < maxHints}
      onHint={showHint}
      onAction={phase === 'retry' ? retry : next}
      actionLabel={phase === 'retry' ? 'Coba lagi' : doneLabel}
    />
  )

  const bottomBar = (
    <div className="sticky bottom-0 z-10 w-full">
      {feedback || (
        <div className="flex items-center justify-between gap-2 border-t-2 border-line bg-surface px-4 py-4 sm:gap-3 sm:px-10 sm:py-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Button
              variant="secondary"
              size="md"
              onClick={showHint}
              disabled={hints >= maxHints}
              aria-label={`Petunjuk, ${hints} dari ${maxHints} sudah dibuka`}
              className="max-sm:px-3.5"
            >
              <Lightbulb aria-hidden className="h-5 w-5 shrink-0 text-star" />
              <span className="hidden sm:inline">Petunjuk</span>
              {hints > 0 && <span>{hints}/{maxHints}</span>}
            </Button>
            <Button
              variant={drawing ? 'primary' : 'secondary'}
              size="md"
              onClick={toggleDrawing}
              aria-label="Coret"
              aria-pressed={drawing}
              className="max-sm:px-3.5"
            >
              <Pencil aria-hidden className="h-5 w-5 shrink-0" />
              <span className="hidden sm:inline">Coret</span>
            </Button>
          </div>
          <Button
            variant="success"
            onClick={check}
            disabled={!complete || phase !== 'answer'}
            className={`shrink-0 min-w-[120px] sm:min-w-[260px] ${complete && phase === 'answer' ? 'anim-ready-pulse' : ''}`}
          >
            Periksa <Check aria-hidden className="h-[22px] w-[22px]" />
          </Button>
        </div>
      )}
    </div>
  )

  const submitReport = useCallback(async () => {
    if (reportSendingRef.current || reportState === 'sent') return
    reportSendingRef.current = true
    setReportState('sending')
    try {
      await api.reportProblem({
        problem_id: problem.id,
        response: outcome.current?.response,
      })
      setReportState('sent')
    } catch {
      setReportState('error')
    } finally {
      reportSendingRef.current = false
    }
  }, [problem.id, reportState])

  // ------------------------------------------------------------ layouts
  if (akhir) {
    // SD Akhir (design/screens/15): problem on the left, answer panel on the right from lg.
    const keypad = answer.type === 'number' || answer.type === 'fraction'
    const showReportControl = phase === 'reveal'
    return (
      <>
        <div ref={rootRef} className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 pb-8 pt-3 anim-question-in sm:px-10 lg:flex-row lg:items-start lg:gap-10">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            {metaRow}
            <InkOverlay
              active={drawing}
              strokes={strokes}
              onStrokesChange={setStrokes}
              onPenActivate={activatePen}
              hasVisual={hasVisual}
              disabled={finished}
              toolbarTopClass={speechSupported ? 'top-14' : 'top-2'}
              className="flex flex-col gap-5"
            >
              <div className="flex items-start gap-4">
                <MathText as="h1" className="m-0 min-w-0 flex-1 font-display text-(length:--prompt-size) font-semibold leading-snug text-ink" text={problem.prompt} />
                <span data-ink-ignore className="relative z-20 shrink-0">
                  <ReadAloud text={readText} ownerId={promptOwner} label="Bacakan soal" />
                </span>
              </div>
              {problem.visual && <Visual visual={problem.visual} />}
            </InkOverlay>
            {(problem.source || showReportControl) && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-ink-3">
                {problem.source ? <p className="m-0 font-body">{problem.source}</p> : <span />}
                {showReportControl && (
                  <div className="flex flex-wrap items-center gap-2 font-body text-xs text-ink-3">
                    {reportState === 'idle' && (
                      <button
                        type="button"
                        onClick={() => setReportState('confirm')}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-transparent px-3 text-ink-3 transition hover:bg-surface-2 hover:text-ink-2"
                      >
                        <Flag aria-hidden className="h-3.5 w-3.5" /> Laporkan soal?
                      </button>
                    )}
                    {(reportState === 'confirm' || reportState === 'sending') && (
                      <span className="inline-flex min-h-11 flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-1 text-ink-2">
                        <span>Laporkan soal ini?</span>
                        <button
                          type="button"
                          disabled={reportState === 'sending'}
                          onClick={() => void submitReport()}
                          className="min-h-9 rounded bg-ink px-3 text-xs font-semibold text-white transition hover:brightness-125 disabled:opacity-50"
                        >
                          {reportState === 'sending' ? 'Mengirim…' : 'Ya, laporkan'}
                        </button>
                        <button
                          type="button"
                          disabled={reportState === 'sending'}
                          onClick={() => setReportState('idle')}
                          className="min-h-9 rounded bg-transparent px-2.5 text-xs font-medium text-ink-2 transition hover:bg-surface disabled:opacity-50"
                        >
                          Batal
                        </button>
                      </span>
                    )}
                    {reportState === 'sent' && (
                      <span role="status" className="inline-flex min-h-11 items-center gap-1.5 px-2 text-ink-2">
                        <Check aria-hidden className="h-3.5 w-3.5 text-success" /> Laporan terkirim
                      </span>
                    )}
                    {reportState === 'error' && (
                      <span role="alert" className="inline-flex min-h-11 items-center gap-2 px-2 text-warn-ink">
                        Gagal mengirim.
                        <button
                          type="button"
                          onClick={() => void submitReport()}
                          className="min-h-9 px-1.5 underline underline-offset-2"
                        >
                          Coba lagi
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
            {hintBox}
          </div>
          <div className="flex w-full shrink-0 flex-col items-center gap-3 lg:sticky lg:top-6 lg:w-[340px]" aria-label="Jawaban">
            {answerArea}
            {keypad && !finished && (
              <p className="m-0 flex items-center gap-1.5 font-body text-sm text-ink-3">
                <Keyboard aria-hidden className="h-4 w-4" /> Bisa juga mengetik dengan keyboard
              </p>
            )}
          </div>
        </div>
        {bottomBar}
      </>
    )
  }

  return (
    <>
      <div ref={rootRef} className="flex w-full flex-1 flex-col items-center gap-6 px-4 pb-8 pt-3 anim-question-in sm:gap-7 sm:px-10 lg:px-[120px]">
        {metaRow}
        <InkOverlay
          active={drawing}
          strokes={strokes}
          onStrokesChange={setStrokes}
          onPenActivate={activatePen}
          hasVisual={hasVisual}
          disabled={finished}
          className="flex w-full max-w-[900px] flex-col items-center gap-6 sm:gap-7"
        >
          <div className="flex max-w-full items-center justify-center gap-4">
            <MathText as="h1" className="m-0 text-center font-display text-(length:--prompt-size) font-semibold leading-tight text-ink" text={problem.prompt} />
            <span data-ink-ignore className="relative z-20 shrink-0">
              <ReadAloud text={readText} ownerId={promptOwner} label="Bacakan soal" />
            </span>
          </div>
          {problem.visual && <Visual visual={problem.visual} interactive resetKey={problem.id} />}
        </InkOverlay>
        {hintBox && <div className="w-full max-w-[640px]">{hintBox}</div>}
        {answerArea}
      </div>
      {bottomBar}
    </>
  )
}

function Feedback({
  kind,
  title,
  explanation,
  correctText,
  ownerId,
  hintAvailable,
  onHint,
  onAction,
  actionLabel,
}: {
  kind: 'correct' | 'retry' | 'reveal'
  title: string
  explanation: string | null
  correctText: string | null
  ownerId: string
  hintAvailable: boolean
  onHint: () => void
  onAction: () => void
  actionLabel: string
}) {
  const ok = kind === 'correct'
  const feedbackReadText = buildFeedbackReadText(title, correctText, explanation)
  const colors = ok
    ? { bg: 'var(--success-tint)', line: 'var(--success)', title: 'var(--success-ink)', body: 'var(--success-ink-2)' }
    : { bg: 'var(--warn-tint)', line: 'var(--warn)', title: 'var(--warn-ink)', body: 'var(--warn-ink-2)' }
  const Icon = ok ? Check : kind === 'retry' ? RotateCcw : Lightbulb
  const actions = (
    <div className="flex items-center gap-3 sm:shrink-0">
      <ReadAloud
        text={feedbackReadText}
        size={48}
        mobileSize={44}
        tone={ok ? 'success' : 'warn'}
        ownerId={ownerId}
        label={ok ? 'Bacakan umpan balik' : 'Bacakan penjelasan'}
      />
      <Button variant={ok ? 'success' : 'warn'} size="lg" onClick={onAction} autoFocus className="min-w-[160px] flex-1 sm:min-w-[220px] sm:flex-none">
        {actionLabel} {kind === 'retry' ? <RotateCcw aria-hidden className="h-5 w-5" /> : <ArrowRight aria-hidden className="h-5 w-5" />}
      </Button>
    </div>
  )
  const body = (
    <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
      <span
        aria-hidden
        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white anim-pop sm:h-16 sm:w-16"
        style={{ background: colors.line }}
      >
        {ok && (
          <>
            <span className="ring-ripple pointer-events-none absolute inset-0 rounded-full" style={{ border: `4px solid ${colors.line}` }} />
            <SparkleBurst spread={1.15} />
          </>
        )}
        <Icon className={`h-7 w-7 sm:h-8 sm:w-8 ${ok ? '' : 'anim-wiggle'}`} strokeWidth={3} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div role="status" aria-live="polite" className="flex min-w-0 flex-col gap-1">
          <p className="m-0 font-display text-[22px] font-semibold sm:text-[26px]" style={{ color: colors.title }}>
            <span className="sr-only">{ok ? 'Benar. ' : 'Belum tepat. '}</span>
            {title}
          </p>
          {correctText && (
            <p className="m-0 font-body text-lg font-bold sm:text-xl" style={{ color: colors.body }}>
              Jawabannya: <MathText text={correctText} />
            </p>
          )}
          {explanation && <MathText as="p" className="m-0 font-body text-lg sm:text-xl" text={explanation} />}
        </div>
        {hintAvailable && (
          <button type="button" onClick={onHint} className="w-fit p-0 text-left font-body text-base font-bold underline underline-offset-4" style={{ color: colors.body, background: 'none', border: 0 }}>
            Mau lihat petunjuk?
          </button>
        )}
      </div>
    </div>
  )
  return (
    <div
      className="flex flex-col gap-4 px-4 py-5 anim-sheet-up sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-10 sm:py-6"
      style={{ background: colors.bg, borderTop: `3px solid ${colors.line}`, color: colors.body }}
    >
      {body}
      {actions}
    </div>
  )
}
