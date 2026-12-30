import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Trophy } from 'lucide-react'
import { api, ApiError } from '../api'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { domainSwatch, swatch } from '../lib/colors'
import { offeredTimeLimit } from '../lib/countdown'
import { competitionLabel } from '../lib/competitions'
import { sfx } from '../lib/sound'
import { Button, EmptyState, ErrorState, IconButton, Loading, Stars, ThemeScope } from '../components/ui'

export function UnitPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { curriculum, me } = useSession()
  const unit = useAsync(() => api.unit(id), [id])

  if (unit.loading) return <Loading />
  if (unit.error || !unit.data) {
    const nf = unit.error instanceof ApiError && unit.error.status === 404
    return (
      <ThemeScope stage={me.stage}>
        <ErrorState
          title={nf ? 'Unit tidak ditemukan' : undefined}
          message={nf ? 'Mungkin unit ini sudah dipindah. Coba pilih dari peta.' : errorMessage(unit.error)}
          onRetry={nf ? undefined : unit.reload}
          action={
            <Button variant="primary" size="md" onClick={() => navigate('/peta')}>
              Buka peta
            </Button>
          }
        />
      </ThemeScope>
    )
  }
  const u = unit.data
  const sw = u.color ? swatch(u.color) : domainSwatch(curriculum?.domains, u.domain)
  const domain = curriculum?.domains.find((d) => d.id === u.domain)
  const currentIdx = u.lessons.findIndex((l) => !l.completed)

  return (
    <ThemeScope stage={u.stage}>
      <header className="flex flex-col gap-4 px-4 pb-8 pt-5 sm:px-10" style={{ background: sw.tint }}>
        <div className="flex items-center gap-4">
          <IconButton label="Kembali" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
            <ArrowLeft aria-hidden className="h-[26px] w-[26px]" />
          </IconButton>
          <nav aria-label="Lokasi" className="flex items-center gap-1.5 font-body text-[17px] font-bold" style={{ color: sw.text }}>
            <Link to="/peta" className="no-underline hover:underline" style={{ color: sw.text }}>
              {u.domain_title ?? domain?.title ?? u.domain}
            </Link>
            <ChevronRight aria-hidden className="h-4 w-4" />
            <span>Level {u.level}</span>
          </nav>
        </div>
        <div className="flex items-center gap-4 sm:gap-6">
          <span aria-hidden className="flex h-20 w-20 shrink-0 items-center justify-center rounded-card-lg text-[40px] anim-pop sm:h-24 sm:w-24 sm:text-[48px]" style={{ background: sw.main }}>
            {domain?.icon ?? '📘'}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 anim-rise">
            <h1 className="m-0 font-display text-[30px] font-semibold leading-tight text-ink sm:text-[40px]">{u.title}</h1>
            <p className="m-0 font-body text-[17px] text-ink-2 sm:text-[19px]">{u.description}</p>
            {u.competitions.length > 0 && (
              <ul className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0" aria-label="Kompetisi terkait">
                {u.competitions.map((c) => (
                  <li key={c} className="rounded-full bg-surface px-2.5 py-1 font-body text-[13px] font-bold text-ink-2">
                    {competitionLabel(c)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </header>

      <main className="flex flex-col gap-4 px-4 py-7 sm:px-10">
        {u.lessons.length === 0 && u.challenges.length === 0 && (
          <EmptyState icon="🌱" title="Pelajaran sedang disiapkan" message="Unit ini belum punya pelajaran. Coba unit lain dulu, ya." />
        )}
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {u.lessons.map((l, i) => {
            const current = i === currentIdx
            return (
              <li key={l.id} className="anim-rise" style={{ animationDelay: `${60 + i * 50}ms` }}>
                <Link
                  to={`/pelajaran/${l.id}`}
                  onClick={() => (current ? sfx.whoosh() : sfx.tap())}
                  aria-label={`Pelajaran ${i + 1}: ${l.title}${l.completed ? `, selesai dengan ${l.stars} bintang` : current ? ', berikutnya' : ''}`}
                  className="group flex items-center gap-4 rounded-card bg-surface p-4 no-underline transition duration-150 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.99] sm:gap-5 sm:p-5"
                  style={{ boxShadow: current ? `inset 0 0 0 3px ${sw.main}` : 'inset 0 0 0 var(--stroke) var(--line)' }}
                >
                  <span
                    aria-hidden
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-display text-2xl font-semibold transition-transform duration-200 group-hover:scale-105"
                    style={
                      l.completed
                        ? { background: sw.main, color: '#fff' }
                        : current
                          ? { background: sw.tint, color: sw.text }
                          : { background: 'var(--surface-2)', color: 'var(--ink-3)' }
                    }
                  >
                    {l.completed ? <Check className="h-7 w-7" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-display text-xl font-semibold text-ink sm:text-2xl">{l.title}</span>
                    <span className="font-body text-base text-ink-2">
                      {l.step_count} langkah · {l.practice_count} soal latihan
                    </span>
                  </span>
                  <span className="hidden sm:inline-flex">
                    <Stars value={l.stars} />
                  </span>
                  {current && (
                    <span
                      aria-hidden
                      className="inline-flex min-h-(--btn-h) items-center gap-2.5 rounded-card px-5 font-display text-xl font-semibold text-white transition group-hover:brightness-110 sm:px-8 sm:text-[22px]"
                      style={{ background: sw.main }}
                    >
                      {u.lessons.some((x) => x.completed) || l.stars > 0 ? 'Lanjut' : 'Mulai'}{' '}
                      <ArrowRight className="h-[22px] w-[22px] transition-transform duration-150 group-hover:translate-x-1" />
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ol>
        {u.challenges.map((c, ci) => (
          <Link
            key={c.id}
            to={`/tantangan/${c.id}`}
            onClick={() => sfx.whoosh()}
            className="group flex items-center gap-4 rounded-card bg-ink p-4 no-underline transition duration-150 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.99] anim-rise sm:gap-5 sm:p-5"
            style={{ animationDelay: `${60 + (u.lessons.length + ci) * 50}ms` }}
          >
            <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-star transition-transform duration-200 group-hover:rotate-6 group-hover:scale-105">
              <Trophy className="h-7 w-7 text-ink" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-display text-xl font-semibold text-white sm:text-2xl">{c.title}</span>
              <span className="font-body text-base text-ink-soft">
                {c.problem_count} soal gaya lomba · maks. {c.max_score} poin
                {offeredTimeLimit(c.time_limit_minutes, u.stage) ? ` · timer opsional ${c.time_limit_minutes} menit` : ''}
              </span>
            </span>
            {c.completed && (
              <span className="hidden sm:inline-flex">
                <Stars value={c.stars} />
              </span>
            )}
            <span aria-hidden className="inline-flex min-h-(--btn-h) items-center gap-2.5 rounded-card bg-white px-5 font-display text-xl font-semibold text-ink sm:px-8 sm:text-[22px]">
              {c.completed ? 'Lagi' : 'Coba'}{' '}
              <ArrowRight className="h-[22px] w-[22px] transition-transform duration-150 group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </main>
    </ThemeScope>
  )
}
