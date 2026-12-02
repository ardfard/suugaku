import { describe, expect, test } from 'bun:test'
import { computeSectionBreakdown } from './SimulasiPlayer'
import { pickFeaturedSimulasi } from './Home'
import { levelsLabel } from '../lib/format'
import type { SimulasiSection, SimulasiSummary } from '../types'
import type { ProblemOutcome } from '../components/problem/ProblemCard'

function makeProblem(id: string, points: number) {
  return {
    id,
    prompt: `Soal ${id}`,
    answer: { type: 'number' as const, value: 1 },
    hints: ['Petunjuk'],
    difficulty: 1,
    points,
    level: 1,
  }
}

function makeOutcome(problemId: string, correct: boolean, firstTry: boolean): ProblemOutcome {
  return {
    problemId,
    result: correct ? 'correct' : 'incorrect',
    firstTry,
    correct,
    hintsUsed: 0,
    durationMs: 1000,
    response: { tries: [{ type: 'number', value: '1' }] },
  }
}

describe('levelsLabel', () => {
  test('formats single, contiguous, and non-contiguous levels', () => {
    expect(levelsLabel([])).toBe('')
    expect(levelsLabel([1])).toBe('Kelas 1')
    expect(levelsLabel([1, 2])).toBe('Kelas 1–2')
    expect(levelsLabel([1, 2, 3])).toBe('Kelas 1–3')
    expect(levelsLabel([1, 3])).toBe('Kelas 1, 3')
  })
})

describe('computeSectionBreakdown', () => {
  test('computes weighted first-try points per section', () => {
    const sections: SimulasiSection[] = [
      { title: 'Bagian A · 3 Poin', points: 3, problems: [makeProblem('a1', 3), makeProblem('a2', 3)] },
      { title: 'Bagian B · 4 Poin', points: 4, problems: [makeProblem('b1', 4), makeProblem('b2', 4)] },
      { title: 'Bagian C · 5 Poin', points: 5, problems: [makeProblem('c1', 5)] },
    ]
    const outcomes: ProblemOutcome[] = [
      makeOutcome('a1', true, true),   // +3
      makeOutcome('a2', true, false),  // retry: 0
      makeOutcome('b1', false, false), // miss: 0
      makeOutcome('b2', true, true),   // +4
      makeOutcome('c1', true, true),   // +5
    ]

    expect(computeSectionBreakdown(sections, outcomes)).toEqual([
      { title: 'Bagian A · 3 Poin', points: 3, earned: 3, maxPoints: 6, firstTryCorrect: 1, total: 2 },
      { title: 'Bagian B · 4 Poin', points: 4, earned: 4, maxPoints: 8, firstTryCorrect: 1, total: 2 },
      { title: 'Bagian C · 5 Poin', points: 5, earned: 5, maxPoints: 5, firstTryCorrect: 1, total: 1 },
    ])
  })
})

describe('pickFeaturedSimulasi', () => {
  const l1l2: SimulasiSummary = {
    id: 'kangaroo-pre-ecolier-1',
    title: 'Simulasi Kangaroo Pre-Ecolier 1',
    description: 'L1-L2',
    levels: [1, 2],
    stage: 'sd-awal',
    time_limit_minutes: null,
    problem_count: 18,
    max_points: 72,
    sections: [],
    stars: 0,
    completed: false,
  }

  test('matches exact grade and one grade above, but does not push L1-L2 to grade 5-6', () => {
    expect(pickFeaturedSimulasi([l1l2], 1)?.id).toBe('kangaroo-pre-ecolier-1')
    expect(pickFeaturedSimulasi([l1l2], 2)?.id).toBe('kangaroo-pre-ecolier-1')
    expect(pickFeaturedSimulasi([l1l2], 3)?.id).toBe('kangaroo-pre-ecolier-1')
    expect(pickFeaturedSimulasi([l1l2], 4)).toBeNull()
    expect(pickFeaturedSimulasi([l1l2], 5)).toBeNull()
    expect(pickFeaturedSimulasi([l1l2], 6)).toBeNull()
  })
})
