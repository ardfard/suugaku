import { Check, Delete, RotateCcw, X } from 'lucide-react'
import type { Visual as V } from '../../types'
import type { Response } from '../../lib/answer'
import { sfx } from '../../lib/sound'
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
  layout,
}: {
  options?: string[]
  visualOptions?: V[]
  marks: Mark[]
  onSelect: (i: number) => void
  disabled: boolean
  layout: 'grid' | 'list'
}) {
  const n = options?.length ?? visualOptions?.length ?? 0
  const revealed = marks.includes('reveal-correct')
  return (
    <div
      role="radiogroup"
      aria-label="Pilihan jawaban"
      className={
        layout === 'grid'
          ? 'grid w-full max-w-[640px] grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4'
          : 'flex w-full max-w-[560px] flex-col gap-3'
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
            className={`group relative flex ${layout === 'list' ? 'min-h-[72px]' : 'min-h-(--answer-h)'} w-full items-center gap-4 rounded-card px-4 py-2 text-left transition duration-150 sm:px-5 ${
              disabled ? 'cursor-default' : 'hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.97]'
            } ${mark === 'wrong' ? 'anim-nudge' : mark === 'correct' ? 'anim-celebrate' : mark === 'reveal-correct' ? 'anim-pop-sm' : ''}`}
            style={{ background: s.bg, boxShadow: `inset 0 0 0 3px ${s.ring}` }}
          >
            <span
              key={mark === 'selected' || mark === 'correct' ? `${i}-${mark}` : i}
              aria-hidden
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-lg font-semibold transition-colors ${
                mark === 'selected' || mark === 'correct' ? 'anim-pop-sm' : ''
              }`}
              style={{ background: s.key, color: s.keyText }}
            >
              {LETTERS[i]}
            </span>
            <span className="min-w-0 flex-1 font-body text-(length:--answer-value) leading-tight text-ink">
              {options ? <MathText text={options[i]} /> : <span className="block [&>*]:!justify-start [&>*]:!mx-0"><Visual visual={visualOptions![i]} size="sm" framed={false} /></span>}
            </span>
            {(mark === 'correct' || mark === 'reveal-correct') && (
              <Check aria-hidden className="h-7 w-7 shrink-0 text-success anim-pop" strokeWidth={3} />
            )}
            {mark === 'wrong' && (revealed ? <X aria-hidden className="h-6 w-6 shrink-0 text-warn anim-pop-sm" strokeWidth={3} /> : <RotateCcw aria-hidden className="h-6 w-6 shrink-0 text-warn anim-pop-sm" strokeWidth={2.5} />)}
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------ keypad

/** On-screen number pad. The physical keyboard is handled by ProblemCard. `stacked` = SD Akhir side panel. */
export function Keypad({ onKey, disabled, allowDecimal = true, stacked = false }: { onKey: (k: string) => void; disabled: boolean; allowDecimal?: boolean; stacked?: boolean }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal ? ',' : '', '0', 'back']
  return (
    <div className={`grid w-full grid-cols-3 gap-2.5 ${stacked ? '' : 'max-w-[360px]'}`} aria-label="Papan angka">
      {keys.map((k, i) =>
        k === '' ? (
          <span key={i} />
        ) : (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (k === 'back') sfx.backspace()
              else if (/^\d$/.test(k)) sfx.tap(Number(k))
              else sfx.tap()
              onKey(k)
            }}
            aria-label={k === 'back' ? 'Hapus' : k === ',' ? 'Koma' : k}
            className={`flex items-center justify-center rounded-card bg-surface font-fredoka font-semibold text-ink ring-line transition duration-150 hover:bg-surface-2 active:scale-90 disabled:opacity-50 ${
              stacked ? 'h-14 text-2xl' : 'h-16 text-[30px] md:h-[60px]'
            }`}
          >
            {k === 'back' ? <Delete aria-hidden className={stacked ? 'h-6 w-6' : 'h-7 w-7'} /> : k}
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
  disabled,
  status,
  stacked = false,
}: {
  value: string
  onChange: (v: string) => void
  unit?: string
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
  stacked?: boolean
}) {
  const ring = status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : value ? 'var(--ink)' : 'var(--line)'
  return (
    <div className={`flex w-full flex-col items-center justify-center gap-4 ${stacked ? '' : 'md:flex-row md:gap-10'}`}>
      <div
        aria-live="polite"
        aria-label={`Jawabanmu: ${value || 'kosong'}`}
        className={`flex items-center justify-center gap-3 rounded-card bg-surface px-6 transition-shadow ${stacked ? 'h-(--answer-h) w-full' : 'h-[84px] min-w-[200px]'} ${
          status === 'wrong' ? 'anim-nudge' : status === 'correct' ? 'anim-celebrate' : ''
        }`}
        style={{ boxShadow: `inset 0 0 0 3px ${ring}` }}
      >
        <span key={value} className={`font-fredoka text-(length:--answer-value) font-semibold ${value ? 'text-ink anim-digit-pop' : 'text-ink-3'}`}>
          {value || '?'}
        </span>
        {unit && <span className="font-body text-2xl text-ink-2">{unit}</span>}
      </div>
      <Keypad disabled={disabled} stacked={stacked} onKey={(k) => onChange(applyKey(value, k))} />
    </div>
  )
}

// ------------------------------------------------------------------ fraction

export function FractionAnswer({
  numerator,
  denominator,
  onChange,
  disabled,
  status,
  active,
  setActive,
  stacked = false,
}: {
  numerator: string
  denominator: string
  onChange: (n: string, d: string) => void
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
  active: 'n' | 'd'
  setActive: (a: 'n' | 'd') => void
  stacked?: boolean
}) {
  const ringFor = (v: string, isActive: boolean) =>
    status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : isActive ? 'var(--sky)' : v ? 'var(--ink)' : 'var(--line)'
  const box = (v: string, which: 'n' | 'd', label: string) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (active !== which) sfx.tap()
        setActive(which)
      }}
      aria-label={`${label}: ${v || 'kosong'}`}
      aria-pressed={active === which}
      className="flex h-[72px] w-[120px] items-center justify-center rounded-card bg-surface font-fredoka text-[38px] font-semibold transition duration-150 active:scale-95"
      style={{ boxShadow: `inset 0 0 0 3px ${ringFor(v, active === which)}` }}
    >
      <span key={v} className={v ? 'text-ink anim-digit-pop' : 'text-ink-3'}>
        {v || '?'}
      </span>
    </button>
  )
  return (
    <div className={`flex w-full flex-col items-center justify-center gap-4 ${stacked ? '' : 'md:flex-row md:gap-10'}`}>
      <div
        className={`flex flex-col items-center gap-2 ${status === 'wrong' ? 'anim-nudge' : status === 'correct' ? 'anim-celebrate' : ''}`}
        role="group"
        aria-label="Jawaban pecahan"
      >
        {box(numerator, 'n', 'Pembilang')}
        <div aria-hidden className="h-1 w-[140px] rounded-full bg-ink" />
        {box(denominator, 'd', 'Penyebut')}
      </div>
      <Keypad
        allowDecimal={false}
        disabled={disabled}
        stacked={stacked}
        onKey={(k) => {
          if (active === 'n') onChange(applyKey(numerator, k, 6), denominator)
          else onChange(numerator, applyKey(denominator, k, 6))
        }}
      />
    </div>
  )
}

// ------------------------------------------------------------------ text

export function TextAnswer({
  value,
  onChange,
  disabled,
  status,
}: {
  value: string
  onChange: (v: string) => void
  disabled: boolean
  status: 'none' | 'correct' | 'wrong'
}) {
  const ring = status === 'correct' ? 'var(--success)' : status === 'wrong' ? 'var(--warn)' : value ? 'var(--ink)' : 'var(--line)'
  return (
    <input
      type="text"
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      maxLength={64}
      aria-label="Jawabanmu"
      autoFocus
      disabled={disabled}
      value={value}
      placeholder="Tulis jawabanmu"
      onChange={(e) => onChange(e.target.value)}
      className={`h-[76px] w-full max-w-[480px] rounded-card bg-surface px-6 text-center font-fredoka text-[32px] text-ink outline-none transition-shadow placeholder:text-ink-3 ${
        status === 'wrong' ? 'anim-nudge' : status === 'correct' ? 'anim-celebrate' : ''
      }`}
      style={{ boxShadow: `inset 0 0 0 3px ${ring}` }}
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
