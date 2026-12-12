import { describe, expect, test } from 'bun:test'
import { challengeToWorksheet, printPaths, weakToWorksheet } from './printSources'
import type { ParentChallenge, WeakProblem } from '../types'

describe('print sources', () => {
  test('weakToWorksheet keeps order, drops entries without an answer, no points', () => {
    const weak = [
      { problem_id: 'a', prompt: 'A?', visual: null, answer: { type: 'number', value: 1 }, explanation: 'x' },
      { problem_id: 'b', prompt: 'B?' },
      { problem_id: 'c', prompt: 'C?', answer: { type: 'text', accept: ['ya'] } },
    ] as unknown as WeakProblem[]
    const out = weakToWorksheet(weak)
    expect(out.map((p) => p.id)).toEqual(['a', 'c'])
    expect(out[0]).toEqual({ id: 'a', prompt: 'A?', visual: null, answer: { type: 'number', value: 1 }, explanation: 'x' })
    expect(out[1].visual).toBeNull()
    expect(out[1].explanation).toBeNull()
    expect('points' in out[0]).toBe(false)
  })

  test('challengeToWorksheet carries points', () => {
    const ch = {
      id: 't', unit: 'u', level: 1, title: 'T', stage: 'sd-awal', max_score: 7,
      problems: [
        { id: 'p1', prompt: 'P1', answer: { type: 'choice', options: ['a', 'b'], correct: 0 }, hints: ['h'], difficulty: 1, points: 3 },
        { id: 'p2', prompt: 'P2', visual: { kind: 'dots', groups: [2] }, answer: { type: 'number', value: 2 }, hints: [], explanation: 'e', difficulty: 2, points: 4 },
      ],
    } as unknown as ParentChallenge
    const out = challengeToWorksheet(ch)
    expect(out.map((p) => p.points)).toEqual([3, 4])
    expect(out[0].visual).toBeNull()
    expect(out[1].explanation).toBe('e')
    expect(JSON.stringify(out)).not.toContain('"h"') // hints never carried
  })

  test('printPaths encode ids', () => {
    expect(printPaths.weak('ab/c')).toBe('/orang-tua/cetak/lemah/ab%2Fc')
    expect(printPaths.challenge('tantangan-pola-l1')).toBe('/orang-tua/cetak/tantangan/tantangan-pola-l1')
  })
})
