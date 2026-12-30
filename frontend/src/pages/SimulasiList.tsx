import { Link, useNavigate } from 'react-router'
import { ArrowLeft, ArrowRight, Clock, Layers, Trophy } from 'lucide-react'
import { api } from '../api'
import type { SimulasiSummary } from '../types'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { offeredTimeLimit } from '../lib/countdown'
import { levelsLabel } from '../lib/format'
import { sfx } from '../lib/sound'
import { TopBar } from '../components/TopBar'
import { Button, EmptyState, ErrorState, SkeletonBlock, Stars, ThemeScope } from '../components/ui'

export function SimulasiList() {
  const { me } = useSession()
  const navigate = useNavigate()
  const simulasi = useAsync(() => api.simulasiList(), [])

  return (
    <ThemeScope stage={me.stage}>
      <TopBar me={me} />
      <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-7 px-4 pb-12 pt-2 sm:px-10">
        <div className="flex flex-col gap-3">
          <Link
            to="/"
            onClick={() => sfx.tap()}
            className="inline-flex w-fit items-center gap-2 font-display text-lg font-medium text-ink-2 no-underline hover:text-ink"
          >
            <ArrowLeft aria-hidden className="h-5 w-5" /> Kembali ke beranda
          </Link>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 font-body text-[14px] font-bold uppercase tracking-[1.4px] text-violet">
              <Trophy aria-hidden className="h-4 w-4" /> SIMULASI CAMPURAN
            </span>
            <h1 className="m-0 font-display text-[30px] font-semibold text-ink sm:text-[36px]">
              Simulasi Gaya Lomba
            </h1>
            <p className="m-0 max-w-[680px] font-body text-[18px] text-ink-2">
              Kumpulan soal campuran dari berbagai bidang dengan bobot poin bertingkat (3, 4, dan 5 poin). Kerjakan santai dan kumpulkan poin sebanyak mungkin!
            </p>
          </div>
        </div>

        {simulasi.loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {[0, 1].map((i) => (
              <SkeletonBlock key={i} className="h-[240px]" />
            ))}
          </div>
        ) : simulasi.error ? (
          <ErrorState
            full={false}
            message={errorMessage(simulasi.error)}
            onRetry={simulasi.reload}
            action={
              <Button variant="secondary" size="md" onClick={() => navigate('/')}>
                Ke beranda
              </Button>
            }
          />
        ) : !simulasi.data || simulasi.data.length === 0 ? (
          <EmptyState
            icon="🏆"
            title="Belum ada simulasi"
            message="Paket simulasi sedang disiapkan. Ayo berlatih lewat pelajaran dulu!"
            action={
              <Button variant="primary" size="md" onClick={() => navigate('/peta')}>
                Buka peta
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {simulasi.data.map((s, idx) => (
              <SimulasiCard key={s.id} item={s} index={idx} />
            ))}
          </div>
        )}
      </main>
    </ThemeScope>
  )
}

function SimulasiCard({ item, index }: { item: SimulasiSummary; index: number }) {
  const timeLimit = offeredTimeLimit(item.time_limit_minutes, item.stage)
  const bestTotal = item.best_total ?? item.max_points
  return (
    <Link
      to={`/simulasi/${item.id}`}
      onClick={() => sfx.whoosh()}
      className="group flex flex-col justify-between gap-5 rounded-[24px] bg-surface p-6 no-underline ring-line transition duration-200 hover:-translate-y-1 hover:shadow-md active:translate-y-0 active:scale-[0.99] anim-rise"
      style={{ animationDelay: `${80 + index * 60}ms` }}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-violet-tint px-3 py-1 font-body text-sm font-bold text-violet">
              {levelsLabel(item.levels)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 font-body text-sm font-bold text-ink-2">
              <Clock aria-hidden className="h-3.5 w-3.5" />
              {timeLimit ? `Timer opsional ${timeLimit} menit` : 'Tanpa batas waktu'}
            </span>
          </div>
          {item.completed && <Stars value={item.stars} size={20} />}
        </div>

        <div className="flex flex-col gap-1">
          <h2 className="m-0 font-display text-[24px] font-semibold leading-snug text-ink">
            {item.title}
          </h2>
          <p className="m-0 font-body text-base leading-relaxed text-ink-2">
            {item.description}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {item.sections.map((sec) => (
            <span
              key={sec.title}
              className="rounded-full bg-surface-2 px-3 py-1 font-body text-sm font-semibold text-ink-2"
            >
              {sec.title} · {sec.problem_count} soal
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex items-center gap-2 font-body text-sm font-bold text-ink-2">
          <Layers aria-hidden className="h-4 w-4 text-violet" />
          <span>
            {item.problem_count} soal · {item.max_points} poin
          </span>
          {item.completed && item.best_score != null && (
            <span className="text-success-ink">
              · Terbaik {item.best_score}/{bestTotal}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 font-display text-base font-semibold text-violet transition group-hover:translate-x-0.5">
          {item.completed ? 'Coba lagi' : 'Mulai'} <ArrowRight aria-hidden className="h-5 w-5" />
        </span>
      </div>
    </Link>
  )
}
