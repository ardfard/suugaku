import type { Stage } from '../types'

/** DESIGN.md §3: stage is derived from level (1–6). */
export function stageFromLevel(level: number): Stage {
  const l = Math.round(Number.isFinite(level) ? level : 1)
  return l <= 3 ? 'sd-awal' : 'sd-akhir'
}

/** DESIGN.md §1/§4: SD Awal (kelas 1–3) and SD Akhir (kelas 4–6). */
export const STAGES: { id: Stage; title: string; grades: string; competitions: string; levels: number[] }[] = [
  { id: 'sd-awal', title: 'SD Awal', grades: 'Kelas 1–3', competitions: 'Kangaroo, KMNR, SASMO', levels: [1, 2, 3] },
  { id: 'sd-akhir', title: 'SD Akhir', grades: 'Kelas 4–6', competitions: 'OSN SD, IMSO, KMNR', levels: [4, 5, 6] },
]

export function gradeLabel(grade: number): string {
  return `Kelas ${grade}`
}
