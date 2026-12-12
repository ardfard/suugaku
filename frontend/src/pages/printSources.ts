import type { WorksheetProblem } from '../components/print/Worksheet'
import type { ParentChallenge, WeakProblem } from '../types'

export const printPaths = {
  weak: (profileId: string) => `/orang-tua/cetak/lemah/${encodeURIComponent(profileId)}`,
  challenge: (id: string) => `/orang-tua/cetak/tantangan/${encodeURIComponent(id)}`,
}

export function weakToWorksheet(weak: WeakProblem[]): WorksheetProblem[] {
  return weak.flatMap((w) =>
    w.answer
      ? [{ id: w.problem_id, prompt: w.prompt, visual: w.visual ?? null, answer: w.answer, explanation: w.explanation ?? null }]
      : [],
  )
}

export function challengeToWorksheet(ch: ParentChallenge): WorksheetProblem[] {
  return ch.problems.map((p) => ({
    id: p.id,
    prompt: p.prompt,
    visual: p.visual ?? null,
    answer: p.answer,
    explanation: p.explanation ?? null,
    points: p.points ?? 1,
  }))
}
