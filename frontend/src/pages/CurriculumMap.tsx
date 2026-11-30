import { useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, Check, CirclePlay } from 'lucide-react'
import type { Stage, UnitSummary } from '../types'
import { useSession } from '../lib/session'
import { domainSwatch, type Swatch } from '../lib/colors'
import { STAGES, stageFromLevel } from '../lib/stage'
import { pct } from '../lib/format'
import { sfx } from '../lib/sound'
import { EmptyState, IconButton, Loading, ThemeScope } from '../components/ui'

type CellState = 'soon' | 'new' | 'progress' | 'mastered'

function cellState(units: UnitSummary[]): CellState {
  if (units.length === 0) return 'soon'
  const lessons = units.reduce((s, u) => s + u.lesson_count, 0)
  const done = units.reduce((s, u) => s + (u.lessons_completed ?? 0), 0)
  const mastery = units.reduce((s, u) => s + u.mastery * u.lesson_count, 0) / Math.max(1, lessons)
  if (lessons > 0 && done >= lessons && mastery >= 2 / 3) return 'mastered'
  if (done > 0 || mastery > 0) return 'progress'
  return 'new'
}

export function CurriculumMap() {
  const { me, curriculum } = useSession()
  const navigate = useNavigate()
  const grade = me.profile.grade
  const [tab, setTab] = useState<Stage>(stageFromLevel(grade))

  if (!curriculum) return <Loading />
  const { domains, units } = curriculum

  return (
    <ThemeScope stage={me.stage}>
      <header className="flex flex-wrap items-center gap-4 px-4 py-5 sm:px-10">
        <IconButton label="Kembali ke beranda" onClick={() => navigate('/')}>
          <ArrowLeft aria-hidden className="h-[26px] w-[26px]" />
        </IconButton>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="m-0 font-display text-[26px] font-semibold text-ink sm:text-[30px]">Peta Kurikulum</h1>
          <p className="m-0 font-body text-base text-ink-2 sm:text-[17px]">Kelas 1 sampai kelas 6. Semua level boleh dicoba!</p>
        </div>
        <Legend />
      </header>

      {/* tabs per stage below lg */}
      <div role="tablist" aria-label="Tahap" className="mx-4 mb-2 flex gap-1 overflow-x-auto rounded-card bg-surface-2 p-1 sm:mx-10 lg:hidden">
        {STAGES.map((s) => (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={tab === s.id}
            onClick={() => {
              if (tab !== s.id) sfx.tap()
              setTab(s.id)
            }}
            className={`flex min-h-12 flex-1 flex-col items-center justify-center rounded-[14px] px-3 py-1 font-display text-base font-semibold whitespace-nowrap transition ${tab === s.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-2'}`}
          >
            {s.title}
            <span className="font-body text-xs font-bold text-ink-3">{s.grades}</span>
          </button>
        ))}
      </div>

      <main className="px-4 pb-10 pt-2 sm:px-10">
        {units.length === 0 ? (
          <EmptyState icon="🗺️" title="Peta masih kosong" message="Belum ada unit pelajaran. Konten akan segera ditambahkan." />
        ) : (
          <div role="table" aria-label="Unit per bidang dan level" className="flex flex-col gap-2">
            {/* stage header (lg) */}
            <div role="row" className="hidden gap-4 lg:flex">
              <div className="w-[210px] shrink-0" />
              {STAGES.map((s) => (
                <div key={s.id} role="columnheader" className="flex flex-1 flex-col gap-1.5 border-b-2 border-line pb-2">
                  <span className="font-display text-lg font-semibold text-ink">{s.title}</span>
                  <span className="font-body text-[13px] font-bold text-ink-2">
                    {s.grades} · {s.competitions}
                  </span>
                </div>
              ))}
            </div>
            {/* level header */}
            <div role="row" className="flex gap-2 lg:gap-4">
              <div className="w-[96px] shrink-0 sm:w-[210px]" />
              {STAGES.map((s) => (
                <div key={s.id} className={`flex-1 gap-2 ${tab === s.id ? 'flex' : 'hidden lg:flex'}`}>
                  {s.levels.map((l) => (
                    <div
                      key={l}
                      role="columnheader"
                      className={`flex h-7 flex-1 items-center justify-center rounded-[8px] font-body text-[13px] font-bold whitespace-nowrap ${l === grade ? 'bg-ink text-white' : 'text-ink-3'}`}
                    >
                      Kelas {l}
                      {l === grade && <span className="hidden sm:inline">&nbsp;· kamu</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {domains.map((d, di) => {
              const sw = domainSwatch(domains, d.id)
              return (
                <div key={d.id} role="row" className="flex items-center gap-2 anim-rise lg:gap-4" style={{ animationDelay: `${di * 40}ms` }}>
                  <div role="rowheader" className="flex w-[96px] shrink-0 items-center gap-2.5 sm:w-[210px]">
                    <span aria-hidden className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-xl sm:flex" style={{ background: sw.tint }}>
                      {d.icon}
                    </span>
                    <span className="font-display text-sm font-semibold leading-[18px] text-ink sm:text-base">{d.title}</span>
                  </div>
                  {STAGES.map((s) => (
                    <div key={s.id} className={`flex-1 gap-2 ${tab === s.id ? 'flex' : 'hidden lg:flex'}`}>
                      {s.levels.map((l) => (
                        <Cell key={l} units={units.filter((u) => u.domain === d.id && u.level === l)} sw={sw} level={l} domainTitle={d.title} />
                      ))}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </main>
    </ThemeScope>
  )
}

function Cell({ units, sw, level, domainTitle }: { units: UnitSummary[]; sw: Swatch; level: number; domainTitle: string }) {
  const state = cellState(units)
  const base = 'flex h-16 min-w-0 flex-1 items-center justify-center rounded-[14px] transition'
  if (state === 'soon') {
    return (
      <div role="cell" aria-label={`${domainTitle} kelas ${level}: segera hadir`} className={base} style={{ background: 'var(--bg)', boxShadow: 'inset 0 0 0 2px var(--line)' }}>
        <span aria-hidden className="font-body text-xs font-bold text-ink-3 opacity-60">
          segera
        </span>
      </div>
    )
  }
  const u = units[0]
  const lessons = units.reduce((s, x) => s + x.lesson_count, 0)
  const mastery = units.reduce((s, x) => s + x.mastery * x.lesson_count, 0) / Math.max(1, lessons)
  const titles = units.map((x) => x.title).join(', ')
  const label =
    state === 'mastered' ? 'dikuasai' : state === 'progress' ? `sedang, ${pct(mastery)}` : 'belum mulai'
  const style =
    state === 'mastered'
      ? { background: sw.main, boxShadow: `inset 0 0 0 2px ${sw.main}`, color: '#fff' }
      : state === 'progress'
        ? { background: sw.tint, boxShadow: `inset 0 0 0 2px ${sw.main}`, color: sw.text }
        : { background: 'var(--surface)', boxShadow: 'inset 0 0 0 2px var(--line)', color: 'var(--ink-2)' }
  return (
    <Link
      role="cell"
      to={`/unit/${u.id}`}
      onClick={() => sfx.tap()}
      title={titles}
      aria-label={`${domainTitle} kelas ${level}: ${titles}, ${label}`}
      className={`${base} relative no-underline duration-150 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-95`}
      style={style}
    >
      {state === 'mastered' ? (
        <Check aria-hidden className="h-6 w-6" strokeWidth={3} />
      ) : state === 'progress' ? (
        <span className="font-body text-sm font-bold">{pct(mastery)}</span>
      ) : (
        <CirclePlay aria-hidden className="h-6 w-6" />
      )}
      {units.length > 1 && (
        <span aria-hidden className="absolute right-1 top-1 rounded-full bg-ink px-1.5 text-[10px] font-bold text-white">
          {units.length}
        </span>
      )}
    </Link>
  )
}

function Legend() {
  const items: [string, CSSProperties][] = [
    ['Belum mulai', { background: '#fff', boxShadow: 'inset 0 0 0 2px var(--line)' }],
    ['Sedang', { background: 'var(--sky-tint)', boxShadow: 'inset 0 0 0 2px var(--sky)' }],
    ['Dikuasai', { background: 'var(--sky)', boxShadow: 'inset 0 0 0 2px var(--sky)' }],
    ['Segera hadir', { background: 'var(--bg)', boxShadow: 'inset 0 0 0 2px var(--line)' }],
  ]
  return (
    <ul className="m-0 hidden list-none flex-wrap items-center gap-4 p-0 md:flex" aria-label="Keterangan">
      {items.map(([t, st]) => (
        <li key={t} className="flex items-center gap-1.5 font-body text-sm font-bold text-ink-2">
          <span aria-hidden className="h-[18px] w-[18px] rounded-[5px]" style={st} />
          {t}
        </li>
      ))}
    </ul>
  )
}
