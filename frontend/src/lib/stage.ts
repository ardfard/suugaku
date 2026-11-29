import type { Stage, Theme } from '../types'

/** DESIGN.md §3: stage is derived from level (1–12). */
export function stageFromLevel(level: number): Stage {
  const l = Math.round(Number.isFinite(level) ? level : 1)
  if (l <= 3) return 'sd-awal'
  if (l <= 6) return 'sd-akhir'
  if (l <= 9) return 'smp'
  return 'sma'
}

/** DESIGN.md §4: two visual themes. Levels 1–6 → sd, 7–12 → remaja. */
export function themeFromLevel(level: number): Theme {
  return themeFromStage(stageFromLevel(level))
}

export function themeFromStage(stage: Stage): Theme {
  return stage === 'sd-awal' || stage === 'sd-akhir' ? 'sd' : 'remaja'
}

export const STAGES: { id: Stage; title: string; grades: string; levels: number[] }[] = [
  { id: 'sd-awal', title: 'SD Awal', grades: 'Kelas 1–3', levels: [1, 2, 3] },
  { id: 'sd-akhir', title: 'SD Akhir', grades: 'Kelas 4–6', levels: [4, 5, 6] },
  { id: 'smp', title: 'SMP', grades: 'Kelas 7–9', levels: [7, 8, 9] },
  { id: 'sma', title: 'SMA', grades: 'Kelas 10–12', levels: [10, 11, 12] },
]

export function gradeLabel(grade: number): string {
  return `Kelas ${grade}`
}
