import { Check, Delete, RotateCcw, X } from 'lucide-react'
import type { Theme, Visual as V } from '../../types'
import type { Response } from '../../lib/answer'
import { MathText } from '../MathText'
import { Visual } from '../Visual'

export type Mark = 'none' | 'selected' | 'correct' | 'wrong' | 'reveal-correct'

const LETTERS = ['A', 'B', 'C', 'D', 'E']

// ------------------------------------------------------------------ choice

export function ChoiceOptions({
  options,
  visualOptions,
  marks,
  onSelect,
  disabled,
  theme,
  layout,
}: {
  options?: string[]
  visualOptions?: V[]
  marks: Mark[]
  onSelect: (i: number) => void
  disabled: boolean
  theme: Theme
  layout: 'grid' | 'list'
}) {
  const n = options?.length ?? visualOptions?.length ?? 0
  const revealed = marks.includes('reveal-correct')
  const remaja = theme === 'remaja'
  return (
    <div
      role="radiogroup"
      aria-label="Pilihan jawaban"
      className={
        layout === 'grid'
          ? `grid w-full grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 ${remaja ? '' : 'max-w-[640px]'}`
          : `flex w-full flex-col gap-3 ${remaja ? '' : 'max-w-[560px]'}`
      }
    >
      {Array.from({ length: n }, (_, i) => {
        const mark = marks[i] ?? 'none'
        const styles: Record<Mark, { bg: string; ring: string; key: string; keyText: string }> = {
          none: { bg: 'var(--surface)', ring: 'var(--line)', key: 'var(--surface-2)', keyText: 'var(--ink-2)' },
          selected: { bg: 'var(--surface)', ring: 'var(--ink)', key: 'var(--ink)', keyText: '#fff' },
          correct: { bg: 'var(--success-tint)', ring: 'var(--success)', key: 'var(--success)', keyText: '#fff' },
          'reveal-correct': { bg: 'var(--success-tint)', ring: 'var(--success)', key: 'var(--success)', keyText: '#fff' },
          wrong: { bg: 'var(--warn-tint)', ring: 'var(--warn)', key: 'var(--warn)', keyText: '#fff' },
        }
        const s = styles[mark]
        const stateLabel =
          mark === 'correct' || mark === 'reveal-correct' ? ' (jawaban benar)' : mark === 'wrong' ? ' (belum tepat)' : ''
        return (
          <button
            key={i}
            type="button"
            role="radio"
            data-choice
            aria-checked={mark === 'selected' || mark === 'correct' || mark === 'wrong'}
            aria-label={`Pilihan ${LETTERS[i]}${options ? `: ${options[i]}` : ''}${stateLabel}`}
            disabled={disabled}
            onClick={() => onSelect(i)}
            className={`group relative flex ${layout === 'list' && !remaja ? 'min-h-[72px]' : 'min-h-(--answer-h)'} w-full items-center gap-4 rounded-card px-4 py-2 text-left transition sm:px-5 ${
              disabled ? 'cursor-default' : 'hover:-translate-y-0.5 hover:shadow-sm'
            } ${mark === 'wrong' ? 'anim-nudge' : ''}`}
            style={{ background: s.bg, boxShadow: `inset 0 0 0 ${remaja ? (mark === 'none' ? 1 : 2) : 3}px ${s.ring}` }}
          >
            <span
              aria-hidden
              className={`flex shrink-0 items-center justify-center rounded-full font-display font-semibold ${remaja ? 'h-8 w-8 text-sm' : 'h-10 w-10 text-lg'}`}
              style={{ background: s.key, color: s.keyText }}
            >
              {LETTERS[i]}
            </span>
            <span className={`min-w-0 flex-1 font-body text-ink ${remaja ? 'text-base' : 'text-(length:--answer-value) leading-tight'}`}>
              {options ? <MathText text={options[i]} /> : <span className="block [&>*]:!justify-start [&>*]:!mx-0"><Visual visual={visualOptions![i]} size="sm" framed={false} /></span>}
            </span>
            {(mark === 'correct' || mark === 'reveal-correct') && (
              <Check aria-hidden className="h-7 w-7 shrink-0 text-success" strokeWidth={3} />
            )}
            {mark === 'wrong' && (revealed ? <X aria-hidden className="h-6 w-6 shrink-0 text-warn" strokeWidth={3} /> : <RotateCcw aria-hidden className="h-6 w-6 shrink-0 text-warn" strokeWidth={2.5} />)}
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------ keypad (sd)

export function Keypad({ onKey, disabled, allowDecimal = true }: { onKey: (k: string) => void; disabled: boolean; allowDecimal?: boolean }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal ? ',' : '', '0', 'back']
  return (
    <div className="grid w-full max-w-[360px] grid-cols-3 gap-2.5" aria-label="Papan angka">
      {keys.map((k, i) =>
        k === '' ? (
          <span key={i} />
        ) : (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() => onKey(k)}
            aria-label={k === 'back' ? 'Hapus' : k === ',' ? 'Koma' : k}
            className="flex h-16 items-center justify-center rounded-card bg-surface font-fredoka text-[30px] md:h-[60px] font-semibold text-ink ring-line transition hover:bg-surface-2 active:scale-95 disabled:opacity-50"
          >
            {k === 'back' ? <Delete aria-hidden className="h-7 w-7" /> : k}
          </button>
        ),
      )}
    </div>
  )
}

export function applyKey(value: string, k: string, max = 12): string {
  if (k === 'back') return value.slice(0, -1)
  if (k === ',' || k === '.') return value.includes(',') ? value : (value || '0') + ','
  if (k === '-') return value.startsWith('-') ? value.slice(1) : '-' + value
  if (/^\d$/.test(k)) return value.length >= max ? value : value === '0' ? k : value + k
  return value
}

// ------------------------------------------------------------------ number

export function NumberAnswer({
  value,
  onChange,
  unit,
  theme,
  disabled,
  status,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  unit?: string
  theme: Theme
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
  autoFocus?: boolean
}) {
  const ring = status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : value ? 'var(--ink)' : 'var(--line)'
  if (theme === 'remaja') {
    return (
      <div className="flex w-full items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label="Jawabanmu"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-14 w-full rounded-[8px] bg-surface px-4 font-inter text-2xl text-ink outline-none"
          style={{ boxShadow: `inset 0 0 0 2px ${ring}` }}
        />
        {unit && <span className="shrink-0 text-lg text-ink-2">{unit}</span>}
      </div>
    )
  }
  return (
    <div className="flex w-full flex-col items-center justify-center gap-4 md:flex-row md:gap-10">
      <div
        aria-live="polite"
        aria-label={`Jawabanmu: ${value || 'kosong'}`}
        className="flex h-[84px] min-w-[200px] items-center justify-center gap-3 rounded-card bg-surface px-6"
        style={{ boxShadow: `inset 0 0 0 3px ${ring}` }}
      >
        <span className={`font-fredoka text-[44px] font-semibold ${value ? 'text-ink' : 'text-ink-3'}`}>{value || '?'}</span>
        {unit && <span className="font-body text-2xl text-ink-2">{unit}</span>}
      </div>
      <Keypad disabled={disabled} onKey={(k) => onChange(applyKey(value, k))} />
    </div>
  )
}

// ------------------------------------------------------------------ fraction

export function FractionAnswer({
  numerator,
  denominator,
  onChange,
  theme,
  disabled,
  status,
  active,
  setActive,
}: {
  numerator: string
  denominator: string
  onChange: (n: string, d: string) => void
  theme: Theme
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
  active: 'n' | 'd'
  setActive: (a: 'n' | 'd') => void
}) {
  const ringFor = (v: string, isActive: boolean) =>
    status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : isActive && theme === 'sd' ? 'var(--sky)' : v ? 'var(--ink)' : 'var(--line)'
  const sd = theme === 'sd'
  const box = (v: string, which: 'n' | 'd', label: string) =>
    sd ? (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setActive(which)}
        aria-label={`${label}: ${v || 'kosong'}`}
        aria-pressed={active === which}
        className="flex h-[72px] w-[120px] items-center justify-center rounded-card bg-surface font-fredoka text-[38px] font-semibold"
        style={{ boxShadow: `inset 0 0 0 3px ${ringFor(v, active === which)}` }}
      >
        <span className={v ? 'text-ink' : 'text-ink-3'}>{v || '?'}</span>
      </button>
    ) : (
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        disabled={disabled}
        value={v}
        autoFocus={which === 'n'}
        onFocus={() => setActive(which)}
        onChange={(e) => (which === 'n' ? onChange(e.target.value, denominator) : onChange(numerator, e.target.value))}
        className="h-12 w-32 rounded-[8px] bg-surface px-3 text-center font-inter text-xl text-ink outline-none"
        style={{ boxShadow: `inset 0 0 0 2px ${ringFor(v, false)}` }}
      />
    )
  return (
    <div className={`flex w-full flex-col items-center justify-center gap-4 ${sd ? 'md:flex-row md:gap-10' : ''}`}>
      <div className="flex flex-col items-center gap-2" role="group" aria-label="Jawaban pecahan">
        {box(numerator, 'n', 'Pembilang')}
        <div aria-hidden className={`h-1 rounded-full bg-ink ${sd ? 'w-[140px]' : 'w-36'}`} />
        {box(denominator, 'd', 'Penyebut')}
      </div>
      {sd && (
        <Keypad
          allowDecimal={false}
          disabled={disabled}
          onKey={(k) => {
            if (active === 'n') onChange(applyKey(numerator, k, 6), denominator)
            else onChange(numerator, applyKey(denominator, k, 6))
          }}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ text

export function TextAnswer({
  value,
  onChange,
  theme,
  disabled,
  status,
}: {
  value: string
  onChange: (v: string) => void
  theme: Theme
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
}) {
  const ring = status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : value ? 'var(--ink)' : 'var(--line)'
  const sd = theme === 'sd'
  return (
    <input
      type="text"
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      aria-label="Jawabanmu"
      autoFocus
      disabled={disabled}
      value={value}
      placeholder={sd ? 'Tulis jawabanmu' : undefined}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full bg-surface text-ink outline-none placeholder:text-ink-3 ${
        sd ? 'h-[76px] max-w-[480px] rounded-card px-6 text-center font-fredoka text-[32px]' : 'h-14 rounded-[8px] px-4 font-inter text-xl'
      }`}
      style={{ boxShadow: `inset 0 0 0 ${sd ? 3 : 2}px ${ring}` }}
    />
  )
}

export function emptyResponse(type: string): Response | null {
  switch (type) {
    case 'number':
      return { type: 'number', value: '' }
    case 'fraction':
      return { type: 'fraction', numerator: '', denominator: '' }
    case 'text':
      return { type: 'text', value: '' }
    default:
      return null
  }
}
