import { describe, expect, test } from 'bun:test'
import { buildAttemptBody } from './ProblemSession'
import type { ProblemOutcome } from './ProblemCard'

const baseOutcome: ProblemOutcome = {
  problemId: 'pola-gambar-berulang-p03',
  result: 'correct',
  firstTry: true,
  correct: true,
  hintsUsed: 0,
  durationMs: 4200,
  response: { tries: [{ type: 'choice', index: 1 }] },
}

describe('buildAttemptBody', () => {
  test('includes review_problem_id when reviewProblemId is set', () => {
    const body = buildAttemptBody(
      {
        lessonId: 'pola-gambar-berulang',
        unitId: 'pola-l1-pola-gambar',
        reviewProblemId: 'pola-gambar-berulang-p01',
      },
      baseOutcome,
      'daily',
    )
    expect(body).toEqual({
      problem_id: 'pola-gambar-berulang-p03',
      lesson_id: 'pola-gambar-berulang',
      unit_id: 'pola-l1-pola-gambar',
      source: 'daily',
      result: 'correct',
      first_try: true,
      hints_used: 0,
      duration_ms: 4200,
      response: { tries: [{ type: 'choice', index: 1 }] },
      review_problem_id: 'pola-gambar-berulang-p01',
    })
  })

  test('omits review_problem_id when null or undefined', () => {
    for (const reviewProblemId of [null, undefined]) {
      const body = buildAttemptBody(
        {
          lessonId: 'pola-gambar-berulang',
          unitId: 'pola-l1-pola-gambar',
          reviewProblemId,
        },
        baseOutcome,
        'daily',
      )
      expect('review_problem_id' in body).toBe(false)
      expect(body.review_problem_id).toBeUndefined()
    }
  })
})
