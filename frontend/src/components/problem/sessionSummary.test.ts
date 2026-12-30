import { describe, expect, test } from 'bun:test'
import type { ProblemOutcome } from './ProblemCard'
import { answeredAtExpiry, summarizeSession } from './sessionSummary'

const outcome = (correct: boolean, firstTry: boolean, hintsUsed = 0): ProblemOutcome => ({
  problemId: 'p',
  result: correct ? 'correct' : 'incorrect',
  firstTry,
  correct,
  hintsUsed,
  durationMs: 1000,
  response: { tries: [] },
})
const problems = [{ points: 3 }, { points: 4 }, { points: 5 }, {}]
const run = { durationMs: 9000, saveFailed: false, timer: null, now: 0 }

describe('answeredAtExpiry', () => {
  test('counts a checked answer that was not dismissed yet', () => {
    expect(answeredAtExpiry(2, false, 10)).toBe(2)
    expect(answeredAtExpiry(2, true, 10)).toBe(3)
    expect(answeredAtExpiry(0, false, 10)).toBe(0)
  })
  test('does not interrupt when everything is answered', () => {
    expect(answeredAtExpiry(9, true, 10)).toBeNull()
    expect(answeredAtExpiry(10, false, 10)).toBeNull()
  })
})

describe('summarizeSession', () => {
  test('full untimed run: only first-try answers score', () => {
    const s = summarizeSession(problems, [outcome(true, true), outcome(true, false, 2), outcome(false, false), outcome(true, true)], run)
    expect(s).toEqual({
      total: 4, firstTryCorrect: 2, correct: 3, hintsUsed: 2, durationMs: 9000, toReview: 2,
      score: 4, maxScore: 13, saveFailed: false, reachedAll: true, timer: null,
    })
  })
  test('stopped at the limit: unreached problems keep their points in maxScore, not in review', () => {
    const timer = { startedAt: 1000, limitMs: 60_000, answeredAtExpiry: 2 }
    const s = summarizeSession(problems, [outcome(true, true), outcome(false, false)], { ...run, timer, now: 75_000 })
    expect(s).toMatchObject({ total: 2, score: 3, maxScore: 13, toReview: 1, reachedAll: false })
    expect(s.timer).toEqual({ limitMs: 60_000, usedMs: 60_000, answeredInTime: 2, total: 4, expired: true })
  })
  test('continued after the limit: complete, but the timer note keeps the in-time count', () => {
    const timer = { startedAt: 0, limitMs: 60_000, answeredAtExpiry: 1 }
    const s = summarizeSession(problems, problems.map(() => outcome(true, true)), { ...run, timer, now: 90_000 })
    expect(s).toMatchObject({ score: 13, reachedAll: true })
    expect(s.timer).toMatchObject({ answeredInTime: 1, expired: true })
  })
  test('finished in time', () => {
    const timer = { startedAt: 0, limitMs: 60_000, answeredAtExpiry: null }
    const s = summarizeSession(problems, problems.map(() => outcome(true, true)), { ...run, timer, now: 30_000 })
    expect(s.timer).toEqual({ limitMs: 60_000, usedMs: 30_000, answeredInTime: 4, total: 4, expired: false })
  })
})
