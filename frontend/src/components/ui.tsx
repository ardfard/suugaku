import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertCircle, Loader2, RefreshCw, Star } from 'lucide-react'
import type { Stage } from '../types'
import { avatarColors } from '../lib/colors'

/** Sets the stage density (data-stage: sd-awal | sd-akhir) for everything inside. */
export function ThemeScope({ stage, children, className = '' }: { stage: Stage; children: ReactNode; className?: string }) {
  useEffect(() => {
    // keep the document in sync with the page's stage (overscroll, portals)
    document.documentElement.dataset.stage = stage
  }, [stage])
  return (
    <div data-stage={stage} className={`stage-root ${className}`}>
      {children}
    </div>
  )
}

type Variant = 'primary' | 'secondary' | 'accent' | 'success' | 'warn' | 'star' | 'light' | 'ghost'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:brightness-125',
  secondary: 'bg-surface text-ink ring-line hover:bg-surface-2',
  accent: 'text-white hover:brightness-110',
  success: 'bg-success text-white hover:brightness-110',
  warn: 'bg-warn text-white hover:brightness-110',
  star: 'bg-star text-ink hover:brightness-105',
  light: 'bg-white text-ink hover:bg-surface-2',
  ghost: 'bg-transparent text-ink-2 hover:bg-surface-2',
}

export function Button({
  variant = 'primary',
  size = 'lg',
  className = '',
  style,
  accent,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'lg' | 'md' | 'sm'; accent?: string }) {
  const sizes = {
    lg: 'min-h-(--btn-h) px-6 sm:px-8 text-[20px] sm:text-[22px] font-semibold',
    md: 'min-h-12 px-5 text-[18px] font-medium',
    sm: 'min-h-10 px-3 text-sm font-semibold',
  }
  return (
    <button
      {...rest}
      style={variant === 'accent' ? { background: accent ?? 'var(--accent)', ...style } : style}
      className={`inline-flex items-center justify-center gap-2.5 rounded-card font-display transition duration-150 select-none hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.96] disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:brightness-100 disabled:active:scale-100 ${sizes[size]} ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label,
  children,
  className = '',
  size = 56,
  mobileSize,
  tone = 'plain',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: number; mobileSize?: number; tone?: 'plain' | 'sky' }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      style={{
        ['--sz' as string]: `${size}px`,
        ['--sz-sm' as string]: `${mobileSize ?? size}px`,
      }}
      className={`inline-flex h-[var(--sz-sm)] w-[var(--sz-sm)] shrink-0 items-center justify-center rounded-full transition duration-150 active:scale-90 sm:h-[var(--sz)] sm:w-[var(--sz)] ${
        tone === 'sky' ? 'bg-sky-tint text-ink hover:brightness-95' : 'bg-surface text-ink ring-line hover:bg-surface-2'
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <div className="group flex items-center gap-2.5">
      <div
        aria-hidden
        className={`flex items-center justify-center bg-ink text-white font-jp font-bold transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-105 ${lg ? 'h-12 w-12 rounded-[14px] text-[26px]' : 'h-10 w-10 rounded-[12px] text-[22px]'}`}
      >
        数
      </div>
      <span className={`font-fredoka font-semibold text-ink ${lg ? 'text-[32px]' : 'text-[26px]'}`}>Suugaku</span>
    </div>
  )
}

export function Avatar({ emoji, seed, size = 52, ring = false }: { emoji: string; seed?: string; size?: number; ring?: boolean }) {
  const c = avatarColors(seed ?? emoji)
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full leading-none"
      style={{
        width: size,
        height: size,
        background: c.tint,
        fontSize: size * 0.52,
        boxShadow: ring ? `inset 0 0 0 ${Math.max(3, size / 28)}px ${c.ring}` : undefined,
      }}
    >
      {emoji}
    </span>
  )
}

export function Stars({ value, max = 3, size = 26, label }: { value: number; max?: number; size?: number; label?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label ?? `${value} dari ${max} bintang`}>
      {Array.from({ length: max }, (_, i) => (
        <Star
          key={i}
          aria-hidden
          width={size}
          height={size}
          strokeWidth={2.2}
          className={i < value ? 'text-star' : 'text-line'}
          fill={i < value ? 'var(--star)' : 'transparent'}
        />
      ))}
    </span>
  )
}

export function ProgressBar({
  value,
  color = 'var(--success)',
  height = 12,
  track = 'var(--surface-2)',
  label,
  className = '',
}: {
  value: number
  color?: string
  height?: number
  track?: string
  label?: string
  className?: string
}) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`w-full overflow-hidden rounded-full ${className}`}
      style={{ height, background: track }}
    >
      <div className="progress-fill h-full rounded-full" style={{ width: `${v * 100}%`, background: color }} />
    </div>
  )
}

export function Pill({ children, bg, color, className = '' }: { children: ReactNode; bg: string; color: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-bold ${className}`} style={{ background: bg, color }}>
      {children}
    </span>
  )
}

export function DomainPill({ title, main, tint, text }: { title: string; main: string; tint: string; text: string }) {
  return (
    <Pill bg={tint} color={text}>
      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: main }} />
      {title}
    </Pill>
  )
}

// ---------- states ----------

export function Loading({ label = 'Sebentar, sedang memuat…', full = true }: { label?: string; full?: boolean }) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-4 p-10 text-ink-2 ${full ? 'min-h-[70dvh]' : ''}`}>
      <Loader2 aria-hidden className="h-10 w-10 animate-spin text-ink-3 motion-reduce:animate-none" />
      <p className="font-body text-lg">{label}</p>
    </div>
  )
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton rounded-card ${className}`} />
}

export function ErrorState({
  title = 'Ups, ada yang tidak beres',
  message,
  onRetry,
  action,
  full = true,
}: {
  title?: string
  message?: string
  onRetry?: () => void
  action?: ReactNode
  full?: boolean
}) {
  return (
    <div role="alert" className={`flex flex-col items-center justify-center gap-4 p-8 text-center ${full ? 'min-h-[70dvh]' : ''}`}>
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-warn-tint">
        <AlertCircle aria-hidden className="h-8 w-8 text-warn" />
      </div>
      <h2 className="font-display text-2xl font-semibold text-ink">{title}</h2>
      {message && <p className="max-w-md font-body text-lg text-ink-2">{message}</p>}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button variant="secondary" size="md" onClick={onRetry}>
            <RefreshCw aria-hidden className="h-5 w-5" /> Coba lagi
          </Button>
        )}
        {action}
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, message, action }: { icon: ReactNode; title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-card-lg bg-surface p-8 text-center ring-line">
      <div className="text-5xl" aria-hidden>
        {icon}
      </div>
      <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
      {message && <p className="max-w-md font-body text-ink-2">{message}</p>}
      {action}
    </div>
  )
}

// ---------- dialog ----------

export function Dialog({
  open,
  onClose,
  title,
  children,
  labelledBy = 'dialog-title',
  size = 'md',
  dismissible = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  labelledBy?: string
  size?: 'md' | 'lg'
  /** False = only the buttons inside close it: no backdrop tap, no Escape, no button focused for a stray Enter. */
  dismissible?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const show = () => {
    ref.current?.showModal()
    if (!dismissible) ref.current?.focus()
  }
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) show()
    if (!open && d.open) d.close()
  }, [open])
  const widthClass = size === 'lg' ? 'w-[min(94vw,640px)]' : 'w-[min(92vw,480px)]'
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      tabIndex={dismissible ? undefined : -1}
      onClose={() => {
        // Browsers may force-close on a repeated Escape; put it back.
        if (!dismissible && open) show()
        else onClose()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (dismissible) onClose()
      }}
      onClick={(e) => {
        if (dismissible && e.target === ref.current) onClose()
      }}
      className={`m-auto max-h-[90dvh] overflow-y-auto rounded-card-lg bg-surface p-0 text-ink shadow-2xl outline-none backdrop:bg-ink/40 ${widthClass}`}
    >
      {open && (
        <div className="flex flex-col gap-5 p-6 anim-dialog-pop sm:p-8">
          <h2 id={labelledBy} className="m-0 font-display text-2xl font-semibold">
            {title}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Batal',
  onConfirm,
  onCancel,
  tone = 'primary',
  dismissible = true,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  tone?: 'primary' | 'warn'
  dismissible?: boolean
}) {
  return (
    <Dialog open={open} onClose={onCancel} title={title} dismissible={dismissible}>
      <p className="font-body text-lg text-ink-2">{message}</p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" size="md" onClick={onCancel} autoFocus={dismissible}>
          {cancelLabel}
        </Button>
        <Button variant={tone === 'warn' ? 'warn' : 'primary'} size="md" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}
