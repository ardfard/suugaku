// Client-side answer checking (DESIGN.md §6: "Penilaian jawaban di klien").
import type { Answer, AttemptResponse, StoredResponse } from '../types'

export type Response = StoredResponse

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
  }
}

/** Symbol units that attach directly to the number without a leading space (e.g. `135°`, `50%`, `25°C`). */
const ATTACHED_UNIT_RE = /^[°%‰′″]/

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/** Format a number in Indonesian style: `.` thousands separators and `,` decimal comma. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  const raw = String(Object.is(value, -0) ? 0 : value)
  if (/[eE]/.test(raw)) return raw.replace('.', ',')
  const neg = raw.startsWith('-')
  const unsigned = neg ? raw.slice(1) : raw
  const [intPart, fracPart] = unsigned.split('.')
  const grouped = groupThousands(intPart)
  const body = fracPart !== undefined ? `${grouped},${fracPart}` : grouped
  return neg ? `-${body}` : body
}

function withUnit(value: string, unit?: string): string {
  const u = unit?.trim()
  if (!u) return value
  return ATTACHED_UNIT_RE.test(u) ? `${value}${u}` : `${value} ${u}`
}

/** Human-readable correct answer, for the explanation after two misses. */
export function correctAnswerText(answer: Answer): string | null {
  switch (answer.type) {
    case 'choice':
      return answer.options[answer.correct] ?? null
    case 'choice_visual':
      return null
    case 'number':
      return withUnit(formatNumber(answer.value), answer.unit)
    case 'fraction':
      return `$\\frac{${answer.numerator}}{${answer.denominator}}$`
    case 'text':
      return answer.accept[0] ?? null
  }
}

/** Answer key label for parent reports, including `choice_visual` fallback. */
export function answerKeyLabel(answer: Answer): string | null {
  const base = correctAnswerText(answer)
  if (base !== null) return base
  if (answer.type === 'choice_visual' && Number.isInteger(answer.correct) && answer.correct >= 0) {
    return `Pilihan ${answer.correct + 1}`
  }
  return null
}

function escapeMathDollars(s: string): string {
  return s.replace(/\$/g, '\\$')
}

function formatNumberTry(raw: string): string {
  const v = raw.trim()
  if (!v) return ''
  // Normalize a single decimal dot (e.g. "2.5" -> "2,5") while preserving Indonesian thousands ("1.000").
  const normalized =
    !v.includes(',') && (v.match(/\./g) ?? []).length === 1 && !/^-?[1-9]\d{0,2}\.\d{3}$/.test(v)
      ? v.replace('.', ',')
      : v
  // Group plain ungrouped integers >= 1000 (keypad has no '.' thousands button) so tries match the answer key.
  const plain = normalized.match(/^([-−]?)([1-9]\d{3,})(,\d*)?$/)
  if (plain) {
    return `${plain[1]}${groupThousands(plain[2])}${plain[3] ?? ''}`
  }
  return normalized
}

function formatSingleResponse(raw: unknown, answer: Answer): string | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  switch (r.type) {
    case 'choice': {
      if (typeof r.index !== 'number' || !Number.isInteger(r.index) || r.index < 0) return null
      if (answer.type === 'choice' && r.index < answer.options.length) {
        return answer.options[r.index]
      }
      return `Pilihan ${r.index + 1}`
    }
    case 'number': {
      if (typeof r.value !== 'string') return null
      const v = escapeMathDollars(formatNumberTry(r.value))
      if (!v) return null
      return answer.type === 'number' ? withUnit(v, answer.unit) : v
    }
    case 'fraction': {
      if (typeof r.numerator !== 'string' || typeof r.denominator !== 'string') return null
      const n = escapeMathDollars(r.numerator.trim())
      const d = escapeMathDollars(r.denominator.trim())
      if (!n && !d) return null
      return d ? `${n}/${d}` : n
    }
    case 'text': {
      if (typeof r.value !== 'string') return null
      const v = escapeMathDollars(r.value.trim())
      return v || null
    }
    default:
      return null
  }
}

/** Human-readable rendering of a child's submitted tries (e.g. `31 → 13`). */
export function formatAttemptResponse(response: AttemptResponse | null | undefined, answer: Answer): string | null {
  if (!response || typeof response !== 'object' || !Array.isArray(response.tries) || response.tries.length === 0) return null
  const parts = (response.tries as unknown[])
    .map((t) => formatSingleResponse(t, answer))
    .filter((s): s is string => Boolean(s))
  return parts.length > 0 ? parts.join(' → ') : null
}

/** DESIGN.md §6: ≥90% first-try correct = 3, ≥70% = 2, finished = 1. */
export function starsFor(correct: number, total: number): number {
  if (total <= 0) return 1
  const r = correct / total
  if (r >= 0.9) return 3
  if (r >= 0.7) return 2
  return 1
}
