import { describe, expect, test } from 'bun:test'
import { splitMath, speakable } from './math'

describe('splitMath', () => {
  test('inline and display math', () => {
    expect(splitMath('Hitung $2^{10}$ lalu $$a+b$$.')).toEqual([
      { kind: 'text', value: 'Hitung ' },
      { kind: 'math', value: '2^{10}', display: false },
      { kind: 'text', value: ' lalu ' },
      { kind: 'math', value: 'a+b', display: true },
      { kind: 'text', value: '.' },
    ])
  })
  test('escaped and unmatched dollars stay text', () => {
    expect(splitMath('Harga \\$5 dan $ tanpa tutup')).toEqual([{ kind: 'text', value: 'Harga $5 dan $ tanpa tutup' }])
  })
  test('speakable strips TeX', () => {
    expect(speakable('Berapa $\\frac{1}{2}$?')).toBe('Berapa 1 per 2?')
  })
})
