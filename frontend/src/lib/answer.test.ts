import { describe, expect, test } from 'bun:test'
import {
  answerKeyLabel,
  checkAnswer,
  correctAnswerText,
  formatAttemptResponse,
  formatNumber,
  fractionsEqual,
  normalizeText,
  parseNumber,
  simplifyFraction,
  starsFor,
} from './answer'
import type { Answer, AttemptResponse } from '../types'

describe('normalizeText', () => {
  test('ignores case and whitespace', () => {
    expect(normalizeText('  Segi Tiga ')).toBe('segitiga')
    expect(normalizeText('2^{10}')).toBe(normalizeText(' 2 ^ { 10 } '))
  })
  test('unifies unicode minus and strips math delimiters', () => {
    expect(normalizeText('$−3$')).toBe('-3')
  })
})

describe('text answers', () => {
  const a: Answer = { type: 'text', accept: ['Segitiga', 'tiga sisi'] }
  test('accepts any listed form, case/space-insensitive', () => {
    expect(checkAnswer(a, { type: 'text', value: 'SEGITIGA' })).toBe(true)
    expect(checkAnswer(a, { type: 'text', value: 'tigasisi' })).toBe(true)
    expect(checkAnswer(a, { type: 'text', value: 'segi empat' })).toBe(false)
    expect(checkAnswer(a, { type: 'text', value: '   ' })).toBe(false)
  })
})

describe('parseNumber', () => {
  test('decimal comma and dot', () => {
    expect(parseNumber('2,5')).toBe(2.5)
    expect(parseNumber('2.5')).toBe(2.5)
    expect(parseNumber('0.125')).toBe(0.125)
  })
  test('Indonesian thousands separators', () => {
    expect(parseNumber('1.000')).toBe(1000)
    expect(parseNumber('25.000')).toBe(25000)
    expect(parseNumber('1.000.000')).toBe(1000000)
    expect(parseNumber('1.234,5')).toBe(1234.5)
  })
  test('negatives and garbage', () => {
    expect(parseNumber('−7')).toBe(-7)
    expect(parseNumber('abc')).toBeNull()
    expect(parseNumber('')).toBeNull()
  })
  test('number answers compare with tolerance', () => {
    const a: Answer = { type: 'number', value: 3.0 }
    expect(checkAnswer(a, { type: 'number', value: '3' })).toBe(true)
    expect(checkAnswer(a, { type: 'number', value: '3,0' })).toBe(true)
    expect(checkAnswer(a, { type: 'number', value: '4' })).toBe(false)
  })
})

describe('fractions', () => {
  test('simplify', () => {
    expect(simplifyFraction(2, 4)).toEqual([1, 2])
    expect(simplifyFraction(3, -6)).toEqual([-1, 2])
    expect(simplifyFraction(1, 0)).toBeNull()
  })
  test('equivalent forms are accepted', () => {
    expect(fractionsEqual(2, 4, 1, 2)).toBe(true)
    expect(fractionsEqual(-2, -4, 1, 2)).toBe(true)
    expect(fractionsEqual(2, 3, 1, 2)).toBe(false)
    const a: Answer = { type: 'fraction', numerator: 3, denominator: 4 }
    expect(checkAnswer(a, { type: 'fraction', numerator: '6', denominator: '8' })).toBe(true)
    expect(checkAnswer(a, { type: 'fraction', numerator: '3', denominator: '0' })).toBe(false)
    expect(checkAnswer(a, { type: 'text', value: '9/12' })).toBe(true)
    expect(checkAnswer(a, { type: 'fraction', numerator: '1,5', denominator: '2' })).toBe(false)
  })
  test('whole-number fractions accept an integer', () => {
    const a: Answer = { type: 'fraction', numerator: 4, denominator: 2 }
    expect(checkAnswer(a, { type: 'fraction', numerator: '2', denominator: '' })).toBe(true)
  })
})

describe('choice, stars', () => {
  test('choice by index', () => {
    const a: Answer = { type: 'choice', options: ['a', 'b'], correct: 1 }
    expect(checkAnswer(a, { type: 'choice', index: 1 })).toBe(true)
    expect(checkAnswer(a, { type: 'choice', index: 0 })).toBe(false)
  })
  test('stars thresholds', () => {
    expect(starsFor(9, 10)).toBe(3)
    expect(starsFor(7, 10)).toBe(2)
    expect(starsFor(6, 10)).toBe(1)
    expect(starsFor(0, 0)).toBe(1)
  })
})

describe('formatAttemptResponse', () => {
  test('returns null for missing or empty response', () => {
    const a: Answer = { type: 'number', value: 10 }
    expect(formatAttemptResponse(null, a)).toBeNull()
    expect(formatAttemptResponse(undefined, a)).toBeNull()
    expect(formatAttemptResponse({ tries: [] }, a)).toBeNull()
  })

  test('formats choice option text or falls back to Pilihan N', () => {
    const choice: Answer = { type: 'choice', options: ['Merah', 'Biru', 'Hijau'], correct: 1 }
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: 0 }, { type: 'choice', index: 1 }] }, choice)).toBe(
      'Merah → Biru',
    )
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: 5 }] }, choice)).toBe('Pilihan 6')

    const visual: Answer = {
      type: 'choice_visual',
      options: [
        { kind: 'emoji_row', items: ['⭐'] },
        { kind: 'emoji_row', items: ['🌙'] },
      ],
      correct: 0,
    }
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: 1 }] }, visual)).toBe('Pilihan 2')
  })

  test('formats numbers with optional unit and multiple tries', () => {
    const plain: Answer = { type: 'number', value: 13 }
    expect(
      formatAttemptResponse({ tries: [{ type: 'number', value: '31' }, { type: 'number', value: '13' }] }, plain),
    ).toBe('31 → 13')

    const withUnit: Answer = { type: 'number', value: 4, unit: 'cm' }
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '6' }] }, withUnit)).toBe('6 cm')

    const withDegree: Answer = { type: 'number', value: 135, unit: '°' }
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '90' }, { type: 'number', value: '135' }] }, withDegree)).toBe(
      '90° → 135°',
    )

    const withPercent: Answer = { type: 'number', value: 50, unit: '%' }
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '50' }] }, withPercent)).toBe('50%')
  })

  test('formats fractions and text answers', () => {
    const frac: Answer = { type: 'fraction', numerator: 3, denominator: 4 }
    expect(
      formatAttemptResponse(
        { tries: [{ type: 'fraction', numerator: '2', denominator: '4' }, { type: 'fraction', numerator: '3', denominator: '4' }] },
        frac,
      ),
    ).toBe('2/4 → 3/4')
    expect(formatAttemptResponse({ tries: [{ type: 'fraction', numerator: '3', denominator: '' }] }, frac)).toBe('3')

    const txt: Answer = { type: 'text', accept: ['Segitiga'] }
    expect(formatAttemptResponse({ tries: [{ type: 'text', value: '  segi empat ' }] }, txt)).toBe('segi empat')
    expect(formatAttemptResponse({ tries: [{ type: 'text', value: '$x+1$' }] }, txt)).toBe('\\$x+1\\$')
  })

  test('normalizes decimal dots, groups plain thousands, and preserves KaTeX choice options', () => {
    const num: Answer = { type: 'number', value: 2.5 }
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '2.5' }, { type: 'number', value: '2,5' }] }, num)).toBe(
      '2,5 → 2,5',
    )
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '1.000' }] }, num)).toBe('1.000')
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '1234.5' }] }, num)).toBe('1.234,5')
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '-2500' }] }, num)).toBe('-2.500')
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '0007' }] }, num)).toBe('0007')

    const rupiah: Answer = { type: 'number', value: 2500, unit: 'rupiah' }
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: '2500' }] }, rupiah)).toBe('2.500 rupiah')

    const katexChoice: Answer = { type: 'choice', options: ['$\\frac{1}{2}$', '$\\frac{3}{4}$'], correct: 1 }
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: 0 }] }, katexChoice)).toBe('$\\frac{1}{2}$')
  })

  test('handles malformed JSONB payloads defensively without throwing', () => {
    const num: Answer = { type: 'number', value: 5 }
    const choice: Answer = { type: 'choice', options: ['A', 'B'], correct: 0 }
    expect(formatAttemptResponse({ tries: [null] } as unknown as AttemptResponse, num)).toBeNull()
    expect(formatAttemptResponse({ tries: [{ type: 'number', value: 5 }] } as unknown as AttemptResponse, num)).toBeNull()
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: 'x' }] } as unknown as AttemptResponse, choice)).toBeNull()
    expect(formatAttemptResponse({ tries: [{ type: 'choice', index: -1 }] }, choice)).toBeNull()
    expect(formatAttemptResponse({ tries: [{ type: 'unknown', value: 'hi' }] } as unknown as AttemptResponse, num)).toBeNull()
    expect(
      formatAttemptResponse(
        { tries: [null, { type: 'number', value: '7' }, { type: 'number', value: 9 }] } as unknown as AttemptResponse,
        num,
      ),
    ).toBe('7')
  })

  test('answerKeyLabel includes choice_visual fallback and formatted numbers', () => {
    const visual: Answer = {
      type: 'choice_visual',
      options: [
        { kind: 'emoji_row', items: ['⭐'] },
        { kind: 'emoji_row', items: ['🌙'] },
      ],
      correct: 1,
    }
    expect(answerKeyLabel(visual)).toBe('Pilihan 2')
    expect(answerKeyLabel({ type: 'number', value: 10000, unit: 'rupiah' })).toBe('10.000 rupiah')
    expect(answerKeyLabel({ type: 'number', value: 135, unit: '°' })).toBe('135°')
  })
})

describe('formatNumber and correctAnswerText', () => {
  test('formats thousands with dots and decimals with commas', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(-0)).toBe('0')
    expect(formatNumber(12)).toBe('12')
    expect(formatNumber(999)).toBe('999')
    expect(formatNumber(1000)).toBe('1.000')
    expect(formatNumber(2500)).toBe('2.500')
    expect(formatNumber(10000)).toBe('10.000')
    expect(formatNumber(1000000)).toBe('1.000.000')
    expect(formatNumber(-2500)).toBe('-2.500')
    expect(formatNumber(2.5)).toBe('2,5')
    expect(formatNumber(1234.5)).toBe('1.234,5')
    expect(formatNumber(0.1234)).toBe('0,1234')
    expect(formatNumber(-1234.5)).toBe('-1.234,5')
  })

  test('formats word units with a space and symbol units without a space', () => {
    expect(correctAnswerText({ type: 'number', value: 2500 })).toBe('2.500')
    expect(correctAnswerText({ type: 'number', value: 10000, unit: 'rupiah' })).toBe('10.000 rupiah')
    expect(correctAnswerText({ type: 'number', value: 12, unit: 'cm' })).toBe('12 cm')
    expect(correctAnswerText({ type: 'number', value: 135, unit: '°' })).toBe('135°')
    expect(correctAnswerText({ type: 'number', value: 50, unit: '%' })).toBe('50%')
    expect(correctAnswerText({ type: 'number', value: 25, unit: '°C' })).toBe('25°C')
    expect(correctAnswerText({ type: 'number', value: 1250.5, unit: 'kg' })).toBe('1.250,5 kg')
  })
})
