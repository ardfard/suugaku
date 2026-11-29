// Client-side answer checking (DESIGN.md §6: "Penilaian jawaban di klien").
import type { Answer, AttemptResult, RubricItem } from '../types'

export type Response =
  | { type: 'choice'; index: number }
  | { type: 'number'; value: string }
  | { type: 'fraction'; numerator: string; denominator: string }
  | { type: 'text'; value: string }

/** Lowercase, strip all whitespace and math delimiters, unify unicode forms. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\$/g, '')
    .replace(/[−–—]/g, '-') // minus / dashes → hyphen-minus
    .replace(/[×]/g, 'x')
    .replace(/\s+/g, '')
}

/**
 * Parse a number typed by a student. Accepts Indonesian decimal comma ("2,5"),
 * a dot decimal ("2.5"), unicode minus, and thousands separators like "1.000" or "1 000".
 */
export function parseNumber(raw: string): number | null {
  let s = raw.normalize('NFKC').trim().replace(/[−–]/g, '-').replace(/\s+/g, '')
  if (!s) return null
  const hasComma = s.includes(',')
  const dotCount = (s.match(/\./g) ?? []).length
  if (hasComma) {
    // "1.234,5" or "2,5": dots are thousands separators, comma is decimal.
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (dotCount > 1 || /^-?[1-9]\d{0,2}\.\d{3}$/.test(s)) {
    // Indonesian thousands separators: "1.000", "25.000", "1.000.000".
    s = s.replace(/\./g, '')
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function numbersEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

function gcd(a: number, b: number): number {
  a = Math.abs(a)
  b = Math.abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}

/** Reduce n/d to lowest terms with a positive denominator. Returns null for d = 0. */
export function simplifyFraction(n: number, d: number): [number, number] | null {
  if (!Number.isInteger(n) || !Number.isInteger(d) || d === 0) return null
  const g = gcd(n, d) || 1
  const sign = d < 0 ? -1 : 1
  return [(sign * n) / g, (sign * d) / g]
}

/** Fractions are accepted in any equivalent form (2/4 = 1/2). */
export function fractionsEqual(n1: number, d1: number, n2: number, d2: number): boolean {
  const a = simplifyFraction(n1, d1)
  const b = simplifyFraction(n2, d2)
  return !!a && !!b && a[0] === b[0] && a[1] === b[1]
}

function parseInteger(s: string): number | null {
  const n = parseNumber(s)
  return n !== null && Number.isInteger(n) ? n : null
}

export function isComplete(answer: Answer, r: Response | null): boolean {
  if (!r) return false
  switch (r.type) {
    case 'choice':
      return r.index >= 0
    case 'number':
    case 'text':
      return r.value.trim().length > 0
    case 'fraction':
      return r.numerator.trim().length > 0 && (r.denominator.trim().length > 0 || answer.type !== 'fraction')
  }
}

export function checkAnswer(answer: Answer, r: Response): boolean {
  switch (answer.type) {
    case 'choice':
    case 'choice_visual':
      return r.type === 'choice' && r.index === answer.correct
    case 'number': {
      if (r.type !== 'number') return false
      const n = parseNumber(r.value)
      return n !== null && numbersEqual(n, answer.value)
    }
    case 'fraction': {
      if (r.type === 'fraction') {
        const n = parseInteger(r.numerator)
        const d = r.denominator.trim() === '' ? 1 : parseInteger(r.denominator)
        return n !== null && d !== null && fractionsEqual(n, d, answer.numerator, answer.denominator)
      }
      if (r.type === 'text' || r.type === 'number') {
        const m = r.value.trim().match(/^(-?\d+)\s*\/\s*(-?\d+)$/)
        if (m) return fractionsEqual(Number(m[1]), Number(m[2]), answer.numerator, answer.denominator)
        const n = parseInteger(r.value)
        return n !== null && fractionsEqual(n, 1, answer.numerator, answer.denominator)
      }
      return false
    }
    case 'text': {
      if (r.type !== 'text' && r.type !== 'number') return false
      const v = normalizeText(r.value)
      return v.length > 0 && answer.accept.some((a) => normalizeText(a) === v)
    }
    case 'proof':
      return false
  }
}

/** Human-readable correct answer, for the explanation after two misses. */
export function correctAnswerText(answer: Answer): string | null {
  switch (answer.type) {
    case 'choice':
      return answer.options[answer.correct] ?? null
    case 'choice_visual':
      return null
    case 'number':
      return `${String(answer.value).replace('.', ',')}${answer.unit ? ` ${answer.unit}` : ''}`
    case 'fraction':
      return `$\\frac{${answer.numerator}}{${answer.denominator}}$`
    case 'text':
      return answer.accept[0] ?? null
    case 'proof':
      return null
  }
}

/** Proof self-assessment: rubric items checked → attempt result. */
export function proofResult(rubric: RubricItem[], checked: boolean[]): { score: number; max: number; result: AttemptResult } {
  const max = rubric.reduce((s, r) => s + r.points, 0)
  const score = rubric.reduce((s, r, i) => s + (checked[i] ? r.points : 0), 0)
  const result: AttemptResult = score <= 0 ? 'self_none' : score >= max ? 'self_full' : 'self_partial'
  return { score, max, result }
}

/** DESIGN.md §6: ≥90% first-try correct = 3, ≥70% = 2, finished = 1. */
export function starsFor(correct: number, total: number): number {
  if (total <= 0) return 1
  const r = correct / total
  if (r >= 0.9) return 3
  if (r >= 0.7) return 2
  return 1
}
