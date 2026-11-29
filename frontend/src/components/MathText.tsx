import { memo, useMemo, type ElementType } from 'react'
import katex from 'katex'
import { splitMath } from '../lib/math'

/** Renders text with $...$ (inline) and $$...$$ (display) KaTeX math. */
export const MathText = memo(function MathText({
  text,
  as: Tag = 'span',
  className,
}: {
  text: string | null | undefined
  as?: ElementType
  className?: string
}) {
  const parts = useMemo(() => {
    return splitMath(text ?? '').map((seg) => {
      if (seg.kind === 'text') return seg
      try {
        return { ...seg, html: katex.renderToString(seg.value, { displayMode: seg.display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' }) }
      } catch {
        return { kind: 'text' as const, value: seg.value }
      }
    })
  }, [text])
  return (
    <Tag className={className}>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          <span key={i} className="whitespace-pre-line">
            {p.value}
          </span>
        ) : (
          <span key={i} className={p.display ? 'math-display' : undefined} dangerouslySetInnerHTML={{ __html: (p as { html: string }).html }} />
        ),
      )}
    </Tag>
  )
})
