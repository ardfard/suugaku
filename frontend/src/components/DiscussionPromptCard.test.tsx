import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DiscussionPromptCard } from './DiscussionPromptCard'

describe('DiscussionPromptCard', () => {
  test('renders summary variant with aria-labelledby heading, child lead-in, and MathText content', () => {
    const html = renderToStaticMarkup(
      <DiscussionPromptCard prompt="Minta anak menjelaskan kenapa 🍎 = 4 dari $2 + 2 = 4$." />,
    )
    expect(html).toContain('Ayo diskusi')
    expect(html).toContain('Orang tua &amp; anak')
    expect(html).toContain('Tunjukkan ke ayah atau ibu, yuk!')
    expect(html).toContain('🍎 = 4')
    expect(html).toContain('katex')
    expect(html).not.toContain('aria-label=')
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1]
    expect(labelledBy).toBeTruthy()
    expect(html).toContain(`<h2 id="${labelledBy}"`)
  })

  test('renders compact variant as an accessible details/summary disclosure respecting defaultOpen', () => {
    const collapsed = renderToStaticMarkup(
      <DiscussionPromptCard
        variant="compact"
        prompt="Ajak anak menyusun sendok dan garpu bergantian di meja makan."
      />,
    )
    expect(collapsed).toContain('<details')
    expect(collapsed).toContain('<summary')
    expect(collapsed).toContain('Ayo diskusi')
    expect(collapsed).toContain('sendok dan garpu')
    expect(collapsed).not.toContain('Orang tua &amp; anak')
    expect(collapsed).not.toContain('aria-label=')
    expect(collapsed).not.toMatch(/<details[^>]*\bopen\b/)

    const expanded = renderToStaticMarkup(
      <DiscussionPromptCard
        variant="compact"
        defaultOpen
        prompt="Ajak anak menyusun sendok dan garpu bergantian di meja makan."
      />,
    )
    expect(expanded).toMatch(/<details[^>]*\bopen=""/)
  })

  test('renders nothing for blank prompt', () => {
    expect(renderToStaticMarkup(<DiscussionPromptCard prompt="   " />)).toBe('')
    expect(renderToStaticMarkup(<DiscussionPromptCard variant="compact" prompt="" />)).toBe('')
  })
})
