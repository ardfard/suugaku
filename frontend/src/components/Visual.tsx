import { useMemo, useRef, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Visual as V } from '../types'
import {
  dotKey,
  emojiGridKey,
  emojiRowKey,
  isCountableCell,
  isCountableVisual,
  isMissingItem,
  isNumberishItem,
  toggleMarkedKey,
  visualResetToken,
} from '../lib/counting'
import { sanitizeSvg } from '../lib/sanitize'
import { sfx } from '../lib/sound'
import { MathText } from './MathText'

type Size = 'md' | 'sm'
type CountableV = Extract<V, { kind: 'emoji_row' | 'emoji_grid' | 'dots' }>

/** Renders any `visual.kind` from DESIGN.md §5. */
export function Visual({
  visual,
  size = 'md',
  framed = true,
  interactive = false,
  resetKey,
}: {
  visual: V | null | undefined
  size?: Size
  framed?: boolean
  interactive?: boolean
  resetKey?: string | number
}) {
  if (!visual) return null
  const canCount = interactive && isCountableVisual(visual)
  const body = canCount ? (
    <CountableVisual key={visualResetToken(visual, resetKey)} visual={visual} size={size} />
  ) : (
    renderBody(visual, size)
  )
  if (!framed) return body
  return (
    <div
      className={`max-w-full overflow-x-auto rounded-card-lg bg-surface ring-line ${
        canCount ? 'px-4 pb-3 pt-4 sm:px-9 sm:pb-4 sm:pt-6' : 'px-5 py-5 sm:px-10 sm:py-7'
      }`}
    >
      {body}
    </div>
  )
}

function CountableVisual({ visual, size }: { visual: CountableV; size: Size }) {
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => new Set())
  const markedRef = useRef<ReadonlySet<string>>(marked)

  const handleToggle = (key: string) => {
    const { next, markedNow } = toggleMarkedKey(markedRef.current, key)
    markedRef.current = next
    setMarked(next)
    if (markedNow) sfx.tap()
    else sfx.backspace()
  }

  const handleReset = () => {
    const empty = new Set<string>()
    markedRef.current = empty
    setMarked(empty)
    sfx.backspace()
  }

  const hasMarks = marked.size > 0
  const hintLabel = visual.kind === 'dots' ? 'Ketuk titik untuk menandai' : 'Ketuk gambar untuk menandai'

  let content: ReactNode
  if (visual.kind === 'emoji_row') {
    content = <EmojiRow items={visual.items} size={size} marked={marked} onToggle={handleToggle} />
  } else if (visual.kind === 'emoji_grid') {
    content = <EmojiGrid rows={visual.rows} size={size} marked={marked} onToggle={handleToggle} />
  } else {
    content = <Dots groups={visual.groups} size={size} marked={marked} onToggle={handleToggle} />
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="max-w-full overflow-x-auto p-1.5">{content}</div>
      <div className="flex min-h-11 items-center justify-center">
        {hasMarks ? (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-0 bg-surface-2 px-4 py-1.5 font-body text-sm font-medium text-ink-2 transition hover:bg-line/70 hover:text-ink active:scale-95 anim-pop-sm touch-manipulation"
          >
            <RotateCcw aria-hidden className="h-4 w-4 shrink-0" />
            Ulang tanda
          </button>
        ) : (
          <span className="select-none font-body text-xs text-ink-3 sm:text-sm">{hintLabel}</span>
        )}
      </div>
    </div>
  )
}

function CrossSlash({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 36"
      className={
        compact
          ? 'pointer-events-none absolute -inset-[3px] z-[2] h-[calc(100%+6px)] w-[calc(100%+6px)] overflow-visible'
          : 'pointer-events-none absolute inset-0 m-auto h-[78%] w-[78%] overflow-visible'
      }
    >
      <line
        x1={6}
        y1={30}
        x2={30}
        y2={6}
        pathLength={1}
        stroke="var(--surface)"
        strokeWidth={8}
        strokeLinecap="round"
        className="anim-slash-draw"
      />
      <line
        x1={6}
        y1={30}
        x2={30}
        y2={6}
        pathLength={1}
        stroke="var(--coral)"
        strokeWidth={4.5}
        strokeLinecap="round"
        className="anim-slash-draw"
      />
    </svg>
  )
}

function renderBody(v: V, size: Size): ReactNode {
  switch (v.kind) {
    case 'emoji_row':
      return <EmojiRow items={v.items} size={size} />
    case 'emoji_grid':
      return <EmojiGrid rows={v.rows} size={size} />
    case 'dots':
      return <Dots groups={v.groups} size={size} />
    case 'ten_frame':
      return <TenFrame filled={v.filled} total={v.total} size={size} />
    case 'number_line':
      return <NumberLine from={v.from} to={v.to} marks={v.marks ?? []} jumps={v.jumps ?? []} />
    case 'base_ten':
      return <BaseTen hundreds={v.hundreds ?? 0} tens={v.tens} ones={v.ones} size={size} />
    case 'balance':
      return <Balance left={v.left} right={v.right} tilt={v.tilt} />
    case 'clock':
      return <Clock hour={v.hour} minute={v.minute} size={size} />
    case 'coins':
      return <Coins items={v.items} size={size} />
    case 'table':
      return <Table header={v.header} rows={v.rows} />
    case 'svg':
      return <SvgVisual svg={v.svg} size={size} />
    default:
      return null
  }
}

// ---------------------------------------------------------------- items

function Item({ s, size }: { s: string; size: Size }) {
  const sm = size === 'sm'
  if (isMissingItem(s)) {
    return (
      <span
        aria-label="yang dicari"
        className={`inline-flex shrink-0 items-center justify-center rounded-card bg-violet-tint font-fredoka font-bold text-violet anim-float ${
          sm ? 'h-10 w-10 text-2xl' : 'h-[60px] w-[60px] text-[32px] sm:h-[76px] sm:w-[76px] sm:text-[40px]'
        }`}
        style={{ boxShadow: 'inset 0 0 0 3px var(--violet)' }}
      >
        ?
      </span>
    )
  }
  if (isNumberishItem(s)) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-card bg-surface-2 font-fredoka font-semibold text-ink ${
          sm ? 'h-10 min-w-10 px-2 text-xl' : 'h-[64px] min-w-[64px] px-3 text-[30px] sm:h-[84px] sm:min-w-[84px] sm:text-[38px]'
        }`}
      >
        {s}
      </span>
    )
  }
  return (
    <span className={`inline-flex shrink-0 items-center justify-center leading-none ${sm ? 'text-[32px]' : 'text-[40px] sm:text-[52px]'}`}>
      <MathText text={s} />
    </span>
  )
}

function CountableItem({
  s,
  size,
  marked,
  label,
  onToggle,
}: {
  s: string
  size: Size
  marked: boolean
  label: string
  onToggle: () => void
}) {
  const sm = size === 'sm'
  return (
    <button
      type="button"
      data-ink-pen-through=""
      onClick={onToggle}
      aria-pressed={marked}
      aria-label={label}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-2xl border-0 p-1.5 select-none touch-manipulation transition duration-150 active:scale-90 ${
        sm ? 'min-h-10 min-w-10' : 'min-h-[52px] min-w-[52px] sm:min-h-[64px] sm:min-w-[64px]'
      } ${marked ? 'bg-surface-2/80' : 'bg-transparent hover:bg-surface-2/70'}`}
    >
      <span className={`inline-flex items-center justify-center transition duration-150 ${marked ? 'scale-90 opacity-35' : ''}`}>
        <Item s={s} size={size} />
      </span>
      {marked && <CrossSlash />}
    </button>
  )
}

function EmojiRow({
  items,
  size,
  marked,
  onToggle,
}: {
  items: string[]
  size: Size
  marked?: ReadonlySet<string>
  onToggle?: (key: string) => void
}) {
  const interactive = Boolean(marked && onToggle)
  return (
    <div
      role={interactive ? 'group' : 'img'}
      aria-label={
        interactive
          ? 'Barisan gambar, ketuk untuk menandai'
          : `Barisan: ${items.map((s) => (isMissingItem(s) ? 'tanda tanya' : s)).join(', ')}`
      }
      className={`flex flex-wrap items-center justify-center ${
        size === 'sm' ? 'gap-2' : interactive ? 'gap-1.5 sm:gap-2.5' : 'gap-3 sm:gap-[18px]'
      }`}
    >
      {items.map((s, i) => {
        if (interactive && isCountableCell(s)) {
          const k = emojiRowKey(i)
          return (
            <CountableItem
              key={i}
              s={s}
              size={size}
              marked={marked!.has(k)}
              label={`${s}, urutan ${i + 1}`}
              onToggle={() => onToggle!(k)}
            />
          )
        }
        return <Item key={i} s={s} size={size} />
      })}
    </div>
  )
}

function EmojiGrid({
  rows,
  size,
  marked,
  onToggle,
}: {
  rows: string[][]
  size: Size
  marked?: ReadonlySet<string>
  onToggle?: (key: string) => void
}) {
  const interactive = Boolean(marked && onToggle)
  const cols = Math.max(1, ...rows.map((r) => r.length))
  return (
    <div
      role={interactive ? 'group' : 'img'}
      aria-label={
        interactive
          ? `Kisi ${rows.length} baris ${cols} kolom, ketuk untuk menandai`
          : `Kisi ${rows.length} baris ${cols} kolom`
      }
      className={`mx-auto grid w-fit ${size === 'sm' ? 'gap-1.5' : interactive ? 'gap-1 sm:gap-1.5' : 'gap-2 sm:gap-3'}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, auto))` }}
    >
      {rows.flatMap((r, ri) =>
        Array.from({ length: cols }, (_, ci) => {
          const cell = r[ci]
          const hasCell = cell !== undefined && cell !== ''
          const k = emojiGridKey(ri, ci)
          return (
            <span key={`${ri}-${ci}`} className="flex items-center justify-center">
              {hasCell ? (
                interactive && isCountableCell(cell) ? (
                  <CountableItem
                    s={cell}
                    size={size}
                    marked={marked!.has(k)}
                    label={`${cell}, baris ${ri + 1} kolom ${ci + 1}`}
                    onToggle={() => onToggle!(k)}
                  />
                ) : (
                  <Item s={cell} size={size} />
                )
              ) : null}
            </span>
          )
        }),
      )}
    </div>
  )
}

// ---------------------------------------------------------------- dots

function Dots({
  groups,
  size,
  marked,
  onToggle,
}: {
  groups: number[]
  size: Size
  marked?: ReadonlySet<string>
  onToggle?: (key: string) => void
}) {
  const interactive = Boolean(marked && onToggle)
  const d = size === 'sm' ? 12 : 22
  const gap = size === 'sm' ? 4 : interactive ? 10 : 8
  return (
    <div
      role={interactive ? 'group' : 'img'}
      aria-label={interactive ? 'Kelompok titik, ketuk untuk menandai' : `Kelompok titik: ${groups.join(', ')}`}
      className={`flex flex-wrap items-center justify-center ${size === 'sm' ? 'gap-2' : 'gap-4'}`}
    >
      {groups.map((rawN, gi) => {
        const n = Math.max(0, Math.floor(rawN))
        const cols = n <= 4 ? 2 : n <= 9 ? 3 : 5
        return (
          <div
            key={gi}
            className="rounded-card bg-surface-2 p-3"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.min(cols, Math.max(1, n))}, ${d}px)`,
              gap,
            }}
          >
            {Array.from({ length: n }, (_, i) => {
              const delay = `${Math.min(260, (gi * 4 + i) * 18)}ms`
              if (!interactive) {
                return (
                  <span
                    key={i}
                    className="rounded-full anim-pop"
                    style={{ width: d, height: d, background: 'var(--ink)', animationDelay: delay }}
                  />
                )
              }
              const k = dotKey(gi, i)
              const isMarked = marked!.has(k)
              return (
                <button
                  key={i}
                  type="button"
                  data-ink-pen-through=""
                  onClick={() => onToggle!(k)}
                  aria-pressed={isMarked}
                  aria-label={`Titik ${i + 1}, kelompok ${gi + 1}`}
                  className={`relative flex items-center justify-center rounded-full border-0 bg-transparent p-0 select-none touch-manipulation transition duration-150 active:scale-90 before:content-[''] before:absolute before:rounded-full before:transition before:duration-150 ${
                    size === 'sm' ? 'before:-inset-1' : 'before:-inset-[5px]'
                  } ${isMarked ? 'before:bg-surface/65' : 'hover:before:bg-surface/65'}`}
                  style={{ width: d, height: d }}
                >
                  <span className="relative z-[1] inline-flex items-center justify-center anim-pop" style={{ animationDelay: delay }}>
                    <span
                      className={`block rounded-full transition duration-150 ${isMarked ? 'scale-90 opacity-30' : ''}`}
                      style={{ width: d, height: d, background: 'var(--ink)' }}
                    />
                  </span>
                  {isMarked && <CrossSlash compact />}
                </button>
              )
            })}
            {n === 0 && <span style={{ width: d, height: d }} />}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- ten frame

function TenFrame({ filled, total, size }: { filled: number; total: number; size: Size }) {
  const frames = total > 10 ? 2 : 1
  const cell = size === 'sm' ? 26 : 52
  return (
    <div role="img" aria-label={`Bingkai sepuluh: ${filled} dari ${frames * 10} terisi`} className="flex flex-wrap justify-center gap-4">
      {Array.from({ length: frames }, (_, f) => (
        <div key={f} className="grid grid-cols-5 overflow-hidden rounded-[10px] bg-ink" style={{ gap: 3, padding: 3 }}>
          {Array.from({ length: 10 }, (_, i) => {
            const idx = f * 10 + i
            return (
              <span key={i} className="flex items-center justify-center bg-surface" style={{ width: cell, height: cell, borderRadius: 6 }}>
                {idx < filled && (
                  <span
                    className="rounded-full anim-pop"
                    style={{ width: cell * 0.68, height: cell * 0.68, background: 'var(--coral)', animationDelay: `${idx * 24}ms` }}
                  />
                )}
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- number line

function NumberLine({ from, to, marks, jumps }: { from: number; to: number; marks: number[]; jumps: [number, number][] }) {
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  const span = Math.max(1, hi - lo)
  const W = 640
  const pad = 30
  const y = 110
  const x = (n: number) => pad + ((n - lo) / span) * (W - pad * 2)
  const step = span <= 20 ? 1 : span <= 50 ? 5 : span <= 100 ? 10 : Math.ceil(span / 10)
  const minor = span <= 40 ? 1 : step
  const ticks: number[] = []
  for (let n = lo; n <= hi; n += minor) ticks.push(n)
  const majorTicks = new Set(ticks.filter((n) => (n - lo) % step === 0))
  return (
    <svg
      role="img"
      aria-label={`Garis bilangan dari ${lo} sampai ${hi}${marks.length ? `, ditandai ${marks.join(', ')}` : ''}${jumps.length ? `, lompatan ${jumps.map(([a, b]) => `${a} ke ${b}`).join(', ')}` : ''}`}
      viewBox={`0 0 ${W} 150`}
      className="mx-auto block h-auto max-w-full"
      style={{ width: 640 }}
    >
      <defs>
        <marker id="nl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--violet)" />
        </marker>
      </defs>
      <line x1={pad - 14} y1={y} x2={W - pad + 14} y2={y} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
      {ticks.map((n) => {
        const major = (n - lo) % step === 0
        return (
          <g key={n}>
            <line x1={x(n)} y1={y - (major ? 10 : 6)} x2={x(n)} y2={y + (major ? 10 : 6)} stroke="var(--ink)" strokeWidth={major ? 2.5 : 1.5} />
            {major && (
              <text x={x(n)} y={y + 32} textAnchor="middle" fontSize="18" fontFamily="Fredoka, sans-serif" fontWeight={600} fill="var(--ink)">
                {n}
              </text>
            )}
          </g>
        )
      })}
      {jumps.map(([a, b], i) => {
        const x1 = x(a)
        const x2 = x(b)
        const h = Math.min(70, 24 + Math.abs(x2 - x1) * 0.35)
        const mid = (x1 + x2) / 2
        const d = b - a
        return (
          <g key={i}>
            <path
              d={`M${x1},${y - 6} Q${mid},${y - 6 - h * 1.6} ${x2},${y - 6}`}
              pathLength={1}
              fill="none"
              stroke="var(--violet)"
              strokeWidth={2.5}
              markerEnd="url(#nl-arrow)"
              className="anim-jump-draw"
              style={{ animationDelay: `${i * 180}ms` }}
            />
            <rect
              x={mid - 20}
              y={y - 12 - h * 0.8 - 22}
              width={40}
              height={22}
              rx={11}
              fill="var(--violet-tint)"
              className="anim-fade"
              style={{ animationDelay: `${i * 180 + 180}ms` }}
            />
            <text
              x={mid}
              y={y - 12 - h * 0.8 - 6}
              textAnchor="middle"
              fontSize="14"
              fontWeight={700}
              fontFamily="Andika, sans-serif"
              fill="var(--violet)"
              className="anim-fade"
              style={{ animationDelay: `${i * 180 + 180}ms` }}
            >
              {d >= 0 ? `+${d}` : d}
            </text>
          </g>
        )
      })}
      {marks.map((m, i) => (
        <g key={i}>
          <circle cx={x(m)} cy={y} r={8} fill="var(--sky)" stroke="#fff" strokeWidth={2.5} />
          {!majorTicks.has(m) && (
            <text
              x={x(m)}
              y={y - 16}
              textAnchor="middle"
              fontSize="14"
              fontFamily="Fredoka, sans-serif"
              fontWeight={600}
              fill="var(--sky)"
              stroke="var(--surface)"
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {m}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

// ---------------------------------------------------------------- base ten

function BaseTen({ hundreds, tens, ones, size }: { hundreds: number; tens: number; ones: number; size: Size }) {
  const u = size === 'sm' ? 7 : 13 // unit cube size
  const g = 1.5
  const flat = 10 * u
  const blocks: ReactNode[] = []
  let cx = 0
  const H = flat
  for (let h = 0; h < hundreds; h++) {
    blocks.push(
      <g key={`h${h}`} transform={`translate(${cx},0)`}>
        <rect width={flat} height={flat} rx={3} fill="var(--sky-tint)" stroke="var(--sky)" strokeWidth={2} />
        {Array.from({ length: 9 }, (_, i) => (
          <g key={i}>
            <line x1={(i + 1) * u} y1={0} x2={(i + 1) * u} y2={flat} stroke="var(--sky)" strokeWidth={0.8} />
            <line x1={0} y1={(i + 1) * u} x2={flat} y2={(i + 1) * u} stroke="var(--sky)" strokeWidth={0.8} />
          </g>
        ))}
      </g>,
    )
    cx += flat + u
  }
  for (let t = 0; t < tens; t++) {
    blocks.push(
      <g key={`t${t}`} transform={`translate(${cx},0)`}>
        <rect width={u} height={flat} rx={2} fill="var(--teal-tint)" stroke="var(--teal)" strokeWidth={2} />
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={0} y1={(i + 1) * u} x2={u} y2={(i + 1) * u} stroke="var(--teal)" strokeWidth={0.8} />
        ))}
      </g>,
    )
    cx += u + g * 3
  }
  if (tens > 0) cx += u
  const perCol = 5
  for (let o = 0; o < ones; o++) {
    const col = Math.floor(o / perCol)
    const row = o % perCol
    blocks.push(<rect key={`o${o}`} x={cx + col * (u + 4)} y={H - (row + 1) * (u + 4) + 4} width={u} height={u} rx={2} fill="var(--amber-tint)" stroke="var(--amber)" strokeWidth={2} />)
  }
  const width = cx + Math.ceil(ones / perCol) * (u + 4) + 4
  return (
    <svg role="img" aria-label={`Balok basis sepuluh: ${hundreds ? `${hundreds} ratusan, ` : ''}${tens} puluhan, ${ones} satuan`} viewBox={`-3 -3 ${Math.max(width, 10) + 6} ${H + 6}`} className="mx-auto block h-auto max-w-full" style={{ width: Math.max(width, 10) + 6 }}>
      {blocks}
    </svg>
  )
}

// ---------------------------------------------------------------- balance

function Balance({ left, right, tilt }: { left: string[]; right: string[]; tilt: 'left' | 'right' | 'even' }) {
  const angle = tilt === 'left' ? -9 : tilt === 'right' ? 9 : 0
  const W = 520
  const cx = W / 2
  const beamY = 70
  const arm = 180
  const rad = (angle * Math.PI) / 180
  const lx = cx - arm * Math.cos(rad)
  const ly = beamY - arm * Math.sin(rad)
  const rx = cx + arm * Math.cos(rad)
  const ry = beamY + arm * Math.sin(rad)
  const pan = (px: number, py: number, items: string[], key: string) => (
    <g key={key}>
      <line x1={px} y1={py} x2={px - 60} y2={py + 60} stroke="var(--ink-3)" strokeWidth={2} />
      <line x1={px} y1={py} x2={px + 60} y2={py + 60} stroke="var(--ink-3)" strokeWidth={2} />
      <path d={`M${px - 80},${py + 60} Q${px},${py + 92} ${px + 80},${py + 60} Z`} fill="var(--surface-2)" stroke="var(--ink)" strokeWidth={3} strokeLinejoin="round" />
      <foreignObject x={px - 90} y={py + 6} width={180} height={56}>
        <div className="flex h-full flex-wrap items-end justify-center gap-0.5 text-[26px] leading-none">
          {items.map((s, i) => (
            <span key={i}>{s}</span>
          ))}
        </div>
      </foreignObject>
    </g>
  )
  const desc = tilt === 'even' ? 'seimbang' : tilt === 'left' ? 'lebih berat di kiri' : 'lebih berat di kanan'
  return (
    <svg role="img" aria-label={`Timbangan ${desc}. Kiri: ${left.join(' ')}. Kanan: ${right.join(' ')}.`} viewBox={`0 0 ${W} 250`} className="mx-auto block h-auto max-w-full" style={{ width: 520 }}>
      <path d={`M${cx},${beamY} L${cx - 40},230 L${cx + 40},230 Z`} fill="var(--surface-2)" stroke="var(--ink)" strokeWidth={3} strokeLinejoin="round" />
      <line x1={cx - 90} y1={232} x2={cx + 90} y2={232} stroke="var(--ink)" strokeWidth={4} strokeLinecap="round" />
      <g className="anim-balance">
        <line x1={lx} y1={ly} x2={rx} y2={ry} stroke="var(--ink)" strokeWidth={6} strokeLinecap="round" />
        <circle cx={cx} cy={beamY} r={9} fill="var(--star)" stroke="var(--ink)" strokeWidth={3} />
        {pan(lx, ly, left, 'l')}
        {pan(rx, ry, right, 'r')}
      </g>
    </svg>
  )
}

// ---------------------------------------------------------------- clock

function Clock({ hour, minute, size }: { hour: number; minute: number; size: Size }) {
  const R = 100
  const hAngle = (((hour % 12) + minute / 60) / 12) * 360
  const mAngle = (minute / 60) * 360
  const hand = (deg: number, len: number) => {
    const r = ((deg - 90) * Math.PI) / 180
    return { x: R + len * Math.cos(r), y: R + len * Math.sin(r) }
  }
  const h = hand(hAngle, 50)
  const m = hand(mAngle, 76)
  const px = size === 'sm' ? 110 : 220
  return (
    <svg role="img" aria-label={`Jam menunjukkan pukul ${hour}.${String(minute).padStart(2, '0')}`} viewBox="-6 -6 212 212" width={px} height={px} className="mx-auto block max-w-full">
      <circle cx={R} cy={R} r={R} fill="var(--surface)" stroke="var(--ink)" strokeWidth={6} />
      {Array.from({ length: 60 }, (_, i) => {
        const a = ((i * 6 - 90) * Math.PI) / 180
        const major = i % 5 === 0
        const r1 = major ? 84 : 89
        return <line key={i} x1={R + r1 * Math.cos(a)} y1={R + r1 * Math.sin(a)} x2={R + 94 * Math.cos(a)} y2={R + 94 * Math.sin(a)} stroke={major ? 'var(--ink)' : 'var(--ink-3)'} strokeWidth={major ? 3 : 1.2} strokeLinecap="round" />
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const n = i + 1
        const a = ((n * 30 - 90) * Math.PI) / 180
        return (
          <text key={n} x={R + 68 * Math.cos(a)} y={R + 68 * Math.sin(a) + 7} textAnchor="middle" fontSize="20" fontWeight={600} fontFamily="Fredoka, sans-serif" fill="var(--ink)">
            {n}
          </text>
        )
      })}
      <line x1={R} y1={R} x2={h.x} y2={h.y} stroke="var(--ink)" strokeWidth={8} strokeLinecap="round" />
      <line x1={R} y1={R} x2={m.x} y2={m.y} stroke="var(--coral)" strokeWidth={5} strokeLinecap="round" />
      <circle cx={R} cy={R} r={7} fill="var(--ink)" />
    </svg>
  )
}

// ---------------------------------------------------------------- coins

const NOTE_COLORS: Record<number, [string, string]> = {
  1000: ['#EAF5DF', '#5FA82E'],
  2000: ['#EEE9FC', '#7A5BE0'],
  5000: ['#FDF1D9', '#B07A10'],
  10000: ['#FBE6F0', '#D9518F'],
  20000: ['#EAF5DF', '#3F8A2A'],
  50000: ['#E1EFFC', '#2F86D8'],
  100000: ['#FDE9E5', '#E8604F'],
}

function rupiah(n: number) {
  return `Rp${n.toLocaleString('id-ID')}`
}

function Coins({ items, size }: { items: number[]; size: Size }) {
  const sm = size === 'sm'
  return (
    <div role="img" aria-label={`Uang: ${items.map(rupiah).join(', ')}`} className={`flex flex-wrap items-center justify-center ${sm ? 'gap-1.5' : 'gap-3'}`}>
      {items.map((v, i) => {
        const note = v >= 2000 || (v >= 1000 && items.some((x) => x >= 2000))
        if (!note) {
          const d = (sm ? 40 : 64) + Math.min(v, 1000) / (sm ? 60 : 40)
          const gold = v === 500 || v === 1000
          return (
            <span
              key={i}
              className="inline-flex items-center justify-center rounded-full font-fredoka font-semibold anim-pop"
              style={{
                width: d,
                height: d,
                background: gold ? '#FBE7B5' : '#ECEAE6',
                boxShadow: `inset 0 0 0 3px ${gold ? '#C99A2E' : '#A7A9AE'}, inset 0 0 0 6px ${gold ? '#FBE7B5' : '#ECEAE6'}, inset 0 0 0 7px ${gold ? '#E3C27A' : '#C9CBD0'}`,
                color: gold ? '#7A5800' : '#4A4F5A',
                fontSize: sm ? 12 : 16,
                animationDelay: `${Math.min(260, i * 40)}ms`,
              }}
            >
              {v}
            </span>
          )
        }
        const [bg, fg] = NOTE_COLORS[v] ?? ['#F4EEE3', '#5A6378']
        return (
          <span
            key={i}
            className="inline-flex flex-col items-center justify-center rounded-lg font-fredoka font-semibold anim-pop"
            style={{
              width: sm ? 72 : 120,
              height: sm ? 38 : 60,
              background: bg,
              color: fg,
              boxShadow: `inset 0 0 0 2px ${fg}`,
              fontSize: sm ? 12 : 18,
              animationDelay: `${Math.min(260, i * 40)}ms`,
            }}
          >
            {rupiah(v)}
          </span>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- table

function Table({ header, rows }: { header: string[]; rows: string[][] }) {
  return (
    <table className="mx-auto border-separate border-spacing-0 overflow-hidden rounded-card text-center font-body text-[length:var(--body-size)] ring-line">
      {header.length > 0 && (
        <thead>
          <tr>
            {header.map((h, i) => (
              <th key={i} scope="col" className="border-b-2 border-line bg-surface-2 px-4 py-2 font-display font-semibold text-ink">
                <MathText text={h} />
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, ci) => (
              <td key={ci} className={`px-4 py-2 text-ink ${ri < rows.length - 1 ? 'border-b border-line' : ''} ${ci > 0 ? 'border-l border-line' : ''}`}>
                <MathText text={c} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------- svg

function SvgVisual({ svg, size }: { svg: string; size: Size }) {
  const clean = useMemo(() => sanitizeSvg(svg), [svg])
  return (
    <div
      role="img"
      aria-label="Gambar"
      className="svg-visual mx-auto flex items-center justify-center text-ink"
      style={{ width: size === 'sm' ? 120 : 360, maxWidth: '100%', aspectRatio: '5 / 4' }}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}
