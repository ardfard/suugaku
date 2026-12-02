import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Visual } from './Visual'
import { ChoiceOptions } from './problem/AnswerInputs'
import type { Visual as V } from '../types'

const countMatches = (html: string, re: RegExp) => (html.match(re) ?? []).length

describe('Visual tap-to-cross-off rendering', () => {
  test('defaults to non-interactive with zero buttons (safe inside choice_visual)', () => {
    const visuals: V[] = [
      { kind: 'emoji_row', items: ['🍎', '🍎', '🍎'] },
      { kind: 'emoji_grid', rows: [['⭐', '🌙'], ['🌙', '⭐']] },
      { kind: 'dots', groups: [4, 3] },
    ]
    for (const v of visuals) {
      const html = renderToStaticMarkup(<Visual visual={v} size="sm" framed={false} />)
      expect(html).not.toContain('<button')
      expect(html).toContain('role="img"')
    }
  })

  test('choice_visual renders no nested buttons inside radio option buttons', () => {
    const html = renderToStaticMarkup(
      <ChoiceOptions
        visualOptions={[
          { kind: 'emoji_row', items: ['🔴', '🔵', '🔴'] },
          { kind: 'dots', groups: [3, 2] },
          { kind: 'emoji_grid', rows: [['🍎', '🍎'], ['🍎', '🍎']] },
        ]}
        marks={['none', 'none', 'none']}
        onSelect={() => {}}
        disabled={false}
        layout="grid"
      />,
    )
    // Exactly 3 top-level option buttons, zero nested buttons inside visuals.
    expect(countMatches(html, /<button\b/g)).toBe(3)
    expect(html).not.toContain('aria-pressed')
  })

  test('interactive emoji_row renders toggle buttons for emojis only (not missing placeholders)', () => {
    const html = renderToStaticMarkup(
      <Visual visual={{ kind: 'emoji_row', items: ['🍎', '🍌', '🍎', '❓'] }} interactive resetKey="p1" />,
    )
    expect(html).toContain('role="group"')
    expect(countMatches(html, /<button\b/g)).toBe(3)
    expect(countMatches(html, /aria-pressed="false"/g)).toBe(3)
    expect(countMatches(html, /data-ink-pen-through=/g)).toBe(3)
    expect(html).toContain('Ketuk gambar untuk menandai')
    expect(html).not.toContain('Ulang tanda')
  })

  test('interactive single-item and numeric emoji_row/emoji_grid stay static with zero buttons', () => {
    const staticVisuals: V[] = [
      { kind: 'emoji_row', items: ['🎲'] },
      { kind: 'emoji_row', items: ['2', '4', '6', '❓'] },
      { kind: 'emoji_grid', rows: [['1', '2'], ['3', '❓']] },
    ]
    for (const v of staticVisuals) {
      const html = renderToStaticMarkup(<Visual visual={v} interactive />)
      expect(html).not.toContain('<button')
      expect(html).toContain('role="img"')
    }
  })

  test('interactive emoji_grid renders toggle buttons for non-empty countable cells with row/col labels', () => {
    const html = renderToStaticMarkup(
      <Visual
        visual={{
          kind: 'emoji_grid',
          rows: [
            ['🍎', '🍐', '🍎'],
            ['🍐', '', '🍎'],
          ],
        }}
        interactive
        resetKey="membilang-teliti-c1"
      />,
    )
    expect(html).toContain('role="group"')
    expect(countMatches(html, /<button\b/g)).toBe(5)
    expect(countMatches(html, /data-ink-pen-through=/g)).toBe(5)
    expect(html).toContain('aria-label="🍎, baris 1 kolom 1"')
    expect(html).toContain('aria-label="🍎, baris 2 kolom 3"')
    expect(html).toContain('Ketuk gambar untuk menandai')
  })

  test('interactive dots keeps compact 22px dot spacing with expanded hit area and handles empty groups', () => {
    const html = renderToStaticMarkup(
      <Visual visual={{ kind: 'dots', groups: [4, 0, 3] }} interactive resetKey="dots-1" />,
    )
    expect(html).toContain('role="group"')
    expect(countMatches(html, /<button\b/g)).toBe(7)
    expect(countMatches(html, /aria-pressed="false"/g)).toBe(7)
    expect(countMatches(html, /data-ink-pen-through=/g)).toBe(7)
    expect(html).toContain('aria-label="Titik 1, kelompok 1"')
    expect(html).toContain('aria-label="Titik 3, kelompok 3"')
    expect(html).toContain('grid-template-columns:repeat(2, 22px);gap:10px')
    expect(html).toContain('width:22px;height:22px')
    expect(html).toContain('before:-inset-[5px]')
    expect(html).toContain('Ketuk titik untuk menandai')
  })

  test('interactive flag does not add buttons to non-counting visuals', () => {
    const nonCounting: V[] = [
      { kind: 'ten_frame', filled: 7, total: 10 },
      { kind: 'clock', hour: 3, minute: 30 },
      { kind: 'coins', items: [500, 1000] },
    ]
    for (const v of nonCounting) {
      const html = renderToStaticMarkup(<Visual visual={v} interactive />)
      expect(html).not.toContain('<button')
    }
  })
})

describe('NumberLine off-tick mark labels', () => {
  test('renders value labels above off-tick marks without duplicating major tick labels', () => {
    const html = renderToStaticMarkup(
      <Visual
        visual={{ kind: 'number_line', from: 400, to: 500, marks: [400, 425, 452, 500], jumps: [] }}
        framed={false}
      />,
    )
    // Off-tick marks 425 and 452 get labels above their dots.
    expect(countMatches(html, />425<\/text>/g)).toBe(1)
    expect(countMatches(html, />452<\/text>/g)).toBe(1)
    // Major tick marks 400 and 500 are not duplicated.
    expect(countMatches(html, />400<\/text>/g)).toBe(1)
    expect(countMatches(html, />500<\/text>/g)).toBe(1)
  })

  test('does not duplicate labels when every integer is a major tick', () => {
    const html = renderToStaticMarkup(
      <Visual
        visual={{ kind: 'number_line', from: 0, to: 10, marks: [3, 7], jumps: [] }}
        framed={false}
      />,
    )
    expect(countMatches(html, />3<\/text>/g)).toBe(1)
    expect(countMatches(html, />7<\/text>/g)).toBe(1)
  })
})
