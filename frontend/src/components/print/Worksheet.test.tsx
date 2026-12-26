import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { answerKeyText, optionLetter } from './answerKey'
import { Worksheet, formatPrintDate, type WorksheetProblem } from './Worksheet'

describe('answer key helpers', () => {
  test('optionLetter', () => {
    expect(optionLetter(0)).toBe('A')
    expect(optionLetter(4)).toBe('E')
  })
  test('answerKeyText per type', () => {
    expect(answerKeyText({ type: 'choice', options: ['7', '8', '9'], correct: 1 })).toBe('B. 8')
    expect(
      answerKeyText({ type: 'choice_visual', options: [{ kind: 'dots', groups: [1] }, { kind: 'dots', groups: [2] }], correct: 1 }),
    ).toBe('B')
    expect(answerKeyText({ type: 'number', value: 12, unit: 'cm' })).toBe('12 cm')
    expect(answerKeyText({ type: 'number', value: 12 })).toBe('12')
    expect(answerKeyText({ type: 'number', value: 2.5 })).toBe('2,5')
    expect(answerKeyText({ type: 'number', value: 2500 })).toBe('2.500')
    expect(answerKeyText({ type: 'number', value: 10000, unit: 'rupiah' })).toBe('10.000 rupiah')
    expect(answerKeyText({ type: 'number', value: 135, unit: '°' })).toBe('135°')
    expect(answerKeyText({ type: 'number', value: 50, unit: '%' })).toBe('50%')
    expect(answerKeyText({ type: 'fraction', numerator: 3, denominator: 4 })).toBe('$\\frac{3}{4}$')
    expect(answerKeyText({ type: 'text', accept: ['segitiga', 'Segitiga'] })).toBe('segitiga')
  })
})

const problems: WorksheetProblem[] = [
  { id: 'p1', prompt: 'Berapa 3 + 5?', visual: null, answer: { type: 'choice', options: ['7', '8', '9'], correct: 1 }, explanation: '3 + 5 = 8.', points: 3 },
  {
    id: 'p2',
    prompt: 'Mana yang dua titik?',
    visual: null,
    answer: { type: 'choice_visual', options: [{ kind: 'dots', groups: [1] }, { kind: 'dots', groups: [2] }], correct: 1 },
    explanation: null,
  },
  { id: 'p3', prompt: 'Panjang pita?', visual: { kind: 'emoji_row', items: ['🎀', '🎀'] }, answer: { type: 'number', value: 12, unit: 'cm' }, explanation: 'Dua pita 6 cm.' },
  { id: 'p4', prompt: 'Pecahan yang diarsir?', visual: null, answer: { type: 'fraction', numerator: 3, denominator: 4 }, explanation: null },
  { id: 'p5', prompt: 'Nama bangun ini?', visual: null, answer: { type: 'text', accept: ['segitiga'] }, explanation: null },
]

describe('Worksheet', () => {
  const html = renderToStaticMarkup(
    <Worksheet title="Tantangan Pola L1" subtitle="Pola Gambar · Level 1" childName="Andi" problems={problems} workSpace="lg" printedOn={new Date('2026-12-12T03:00:00Z')} />,
  )

  test('header with title and prefilled name', () => {
    expect(html).toContain('Tantangan Pola L1')
    expect(html).toContain('Pola Gambar · Level 1')
    expect(html).toContain('Nama:')
    expect(html).toContain('Andi')
    expect(html).toContain('Tanggal:')
  })

  test('answer areas per type', () => {
    expect(html).toContain('(3 poin)')
    for (const l of ['A', 'B', 'C']) expect(html).toContain(`>${l}.<`)
    expect(html).toContain('>8<')
    expect(html.match(/role="img"/g)?.length ?? 0).toBeGreaterThanOrEqual(3) // 2 choice visuals + emoji row
    expect(html).toContain('Jawaban:')
    expect(html).toContain('cm')
    expect(html).toContain('ws-fraction')
  })

  test('answer key on its own page, with explanations', () => {
    expect(html).toContain('ws-key')
    expect(html).toContain('Kunci Jawaban')
    expect(html).toContain('B. 8')
    expect(html).toContain('12 cm')
    expect(html).toContain('segitiga')
    expect(html).toContain('3 + 5 = 8.')
    expect(html).toContain('Dua pita 6 cm.')
  })

  test('blank name line when no child name', () => {
    const h = renderToStaticMarkup(<Worksheet title="T" problems={problems.slice(0, 1)} />)
    expect(h).toContain('Nama:')
    expect(h).not.toContain('Andi')
  })
})

describe('formatPrintDate', () => {
  test('formats id-ID long date in Asia/Jakarta', () => {
    expect(formatPrintDate(new Date('2026-12-12T03:00:00Z'))).toBe('12 Desember 2026')
    expect(formatPrintDate(new Date('2026-12-12T20:00:00Z'))).toBe('13 Desember 2026')
  })
})

describe('Worksheet choice option layout', () => {
  const render = (options: string[]) =>
    renderToStaticMarkup(
      <Worksheet title="T" problems={[{ id: 'c', prompt: 'Q', visual: null, answer: { type: 'choice', options, correct: 0 }, explanation: null }]} />,
    )
  const optionsOl = (h: string) => h.match(/<ol class="ws-options[^"]*"/)?.[0] ?? ''
  test('short options wrap with flex and never use grid-flow-col', () => {
    const ol = optionsOl(render(['Pukul 10.05', 'Pukul 9', 'A', 'B', 'C']))
    expect(ol).toContain('flex-wrap')
    expect(ol).not.toContain('grid-flow-col')
  })
  test('long options use two grid columns', () => {
    expect(optionsOl(render(['Pukul sepuluh lewat lima', 'Pukul sembilan tepat']))).toContain('grid-cols-2')
  })
})

describe('Worksheet visual sizing', () => {
  const render = (visual: WorksheetProblem['visual']) =>
    renderToStaticMarkup(
      <Worksheet
        title="T"
        subtitle="S"
        childName=""
        problems={[{ id: 'v1', prompt: 'Lihat gambar', visual, answer: { type: 'number', value: 1 }, explanation: null }]}
        workSpace="lg"
        printedOn={new Date('2026-12-12T03:00:00Z')}
      />,
    )
  test('svg visuals print at 360px', () => {
    const html = render({ kind: 'svg', svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' })
    expect(html).toContain('svg-visual')
    expect(html).toContain('width:360px')
    expect(html).not.toContain('width:120px')
  })
  test('non-svg visuals keep sm size', () => {
    const html = render({ kind: 'clock', hour: 3, minute: 0 })
    expect(html).toContain('width="110"')
    expect(html).not.toContain('width="220"')
    expect(html).not.toContain('width:360px')
  })
})
