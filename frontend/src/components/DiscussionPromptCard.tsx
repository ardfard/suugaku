import { useId } from 'react'
import { ChevronDown, MessagesSquare } from 'lucide-react'
import { MathText } from './MathText'

export function DiscussionPromptCard({
  prompt,
  variant = 'summary',
  defaultOpen = false,
}: {
  prompt: string
  variant?: 'summary' | 'compact'
  /** Compact variant only: whether the disclosure starts expanded. */
  defaultOpen?: boolean
}) {
  const headingId = useId()
  const trimmed = prompt.trim()
  if (!trimmed) return null

  if (variant === 'compact') {
    return (
      <details
        open={defaultOpen}
        className="group mt-1.5 rounded-[12px]"
        style={{
          background: 'var(--star-tint)',
          boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--star) 38%, transparent)',
        }}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-xs font-bold text-star-ink select-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <MessagesSquare aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span>Ayo diskusi</span>
          </span>
          <ChevronDown
            aria-hidden
            className="h-4 w-4 shrink-0 text-star-ink transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="px-3 pb-2.5 pt-0.5">
          <MathText as="p" className="m-0 text-[13px] leading-relaxed text-ink" text={trimmed} />
        </div>
      </details>
    )
  }

  return (
    <section
      aria-labelledby={headingId}
      className="w-full max-w-[640px] rounded-card p-5 text-left anim-rise sm:p-6"
      style={{
        animationDelay: '480ms',
        background: 'var(--star-tint)',
        boxShadow: 'inset 0 0 0 2px color-mix(in srgb, var(--star) 45%, transparent)',
      }}
    >
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-star-ink shadow-xs"
        >
          <MessagesSquare className="h-5 w-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={headingId} className="m-0 font-display text-lg font-semibold text-star-ink sm:text-xl">
              Ayo diskusi
            </h2>
            <span className="rounded-full bg-surface px-2.5 py-0.5 font-body text-xs font-bold text-star-ink">
              Orang tua &amp; anak
            </span>
          </div>
          <p className="m-0 font-body text-sm font-bold text-star-ink">Tunjukkan ke ayah atau ibu, yuk!</p>
          <MathText as="p" className="m-0 font-body text-[17px] leading-relaxed text-ink sm:text-[18px]" text={trimmed} />
        </div>
      </div>
    </section>
  )
}
