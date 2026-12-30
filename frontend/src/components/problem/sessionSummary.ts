import type { TimerResult } from '../../lib/countdown'
import type { ProblemOutcome } from './ProblemCard'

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
  /** False when the child stopped at the time limit with problems left: such a run is not a completion. */
  reachedAll: boolean
  /** Set when the child used the opt-in countdown. */
  timer: TimerResult | null
}

export interface TimerRun {
  startedAt: number
  limitMs: number
  /** Problems resolved when time ran out; null while it hasn't. */
  answeredAtExpiry: number | null
}

/**
 * Problems resolved at the moment time runs out, or null when nothing is left
 * to cut short. A checked answer counts even if "Lanjut" wasn't pressed yet.
 */
export function answeredAtExpiry(done: number, hasResolved: boolean, total: number): number | null {
  const answered = done + (hasResolved ? 1 : 0)
  return answered >= total ? null : answered
}

/** `outcomes` line up with the start of `problems`; the rest were never reached. */
export function summarizeSession(
  problems: { points?: number }[],
  outcomes: ProblemOutcome[],
  run: { durationMs: number; saveFailed: boolean; timer: TimerRun | null; now: number },
): SessionSummary {
  const t = run.timer
  const firstTry = outcomes.filter((o) => o.correct && o.firstTry).length
  return {
    total: outcomes.length,
    firstTryCorrect: firstTry,
    correct: outcomes.filter((o) => o.correct).length,
    hintsUsed: outcomes.reduce((s, o) => s + o.hintsUsed, 0),
    durationMs: run.durationMs,
    toReview: outcomes.length - firstTry,
    score: problems.reduce((s, p, i) => s + (outcomes[i]?.correct && outcomes[i].firstTry ? (p.points ?? 1) : 0), 0),
    maxScore: problems.reduce((s, p) => s + (p.points ?? 1), 0),
    saveFailed: run.saveFailed,
    reachedAll: outcomes.length >= problems.length,
    timer: t && {
      limitMs: t.limitMs,
      usedMs: Math.min(run.now - t.startedAt, t.limitMs),
      answeredInTime: t.answeredAtExpiry ?? outcomes.length,
      total: problems.length,
      expired: t.answeredAtExpiry !== null,
    },
  }
}
