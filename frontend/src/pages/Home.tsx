import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Map, Play, Sparkles, Sun, Trophy, X } from 'lucide-react'
import { api } from '../api'
import type { Domain, SimulasiSummary, StickerItem, UnitSummary } from '../types'
import { useSession } from '../lib/session'
import { useAsync } from '../lib/useAsync'
import { domainSwatch } from '../lib/colors'
import { sfx } from '../lib/sound'
import {
  diffNewStickers,
  markStickersSeen,
  readSeenStickerIds,
  shouldCheckNewStickers,
  writeSeenStickerIds,
} from '../lib/stickers'
import { TopBar } from '../components/TopBar'
import { Button, EmptyState, ProgressBar, SkeletonBlock, Stars, ThemeScope } from '../components/ui'
import { levelsLabel } from '../lib/format'

/** Pick a simulasi relevant to the child's grade (never push L1–L2 sets onto much older grades). */
export function pickFeaturedSimulasi(simList: SimulasiSummary[], grade: number): SimulasiSummary | null {
  const exact = simList.find((s) => s.levels.includes(grade))
  if (exact) return exact
  const nearby = simList.find((s) => s.levels.length > 0 && grade <= Math.max(...s.levels) + 1)
  return nearby ?? null
}

/** Units for the "Untukmu" row: level = grade (and one above), unfinished first. */
export function recommendUnits(units: UnitSummary[], grade: number, n = 4): UnitSummary[] {
  const score = (u: UnitSummary) => {
    const dist = u.level === grade ? 0 : u.level === grade + 1 ? 1 : 2 + Math.abs(u.level - grade) * 2
    const done = u.lesson_count > 0 && (u.lessons_completed ?? 0) >= u.lesson_count ? 1 : 0
    return dist * 10 + done * 5
  }
  return [...units].sort((a, b) => score(a) - score(b)).slice(0, n)
}

export function Home() {
  const { me, curriculum } = useSession()
  const navigate = useNavigate()
  const daily = useAsync(() => api.daily(), [])
  const simulasi = useAsync(() => api.simulasiList().catch(() => [] as SimulasiSummary[]), [])
  const [newStickers, setNewStickers] = useState<StickerItem[]>([])
  const [allStickersSnapshot, setAllStickersSnapshot] = useState<StickerItem[] | null>(null)
  const grade = me.profile.grade
  const profileId = me.profile.id
  const earnedCount = me.stickers_earned ?? 0

  useEffect(() => {
    let cancelled = false
    const seen = readSeenStickerIds(profileId)
    if (seen === null && earnedCount === 0) {
      writeSeenStickerIds(profileId, [])
      setNewStickers([])
      return
    }
    if (!shouldCheckNewStickers(seen, earnedCount)) {
      setNewStickers([])
      return
    }
    void api
      .stickers()
      .then((res) => {
        if (cancelled) return
        if (seen === null) {
          // First visit for a profile with retroactive stickers: record baseline cleanly without spam.
          markStickersSeen(profileId, res.stickers)
          setNewStickers([])
          return
        }
        const fresh = diffNewStickers(seen, res.stickers)
        setAllStickersSnapshot(res.stickers)
        setNewStickers(fresh)
        if (fresh.length === 0) {
          markStickersSeen(profileId, res.stickers)
        }
      })
      .catch(() => {
        // non-critical celebration banner
      })
    return () => {
      cancelled = true
    }
  }, [profileId, earnedCount])

  const dismissNewStickers = () => {
    sfx.tap()
    if (allStickersSnapshot) {
      markStickersSeen(profileId, allStickersSnapshot)
    }
    setNewStickers([])
  }
  const domains = curriculum?.domains ?? []
  const recs = curriculum ? recommendUnits(curriculum.units, grade) : []
  const simList = simulasi.data ?? []
  const featuredSim = pickFeaturedSimulasi(simList, grade)
  const last = me.last_lesson
  const lastUnit = curriculum?.units.find((u) => u.id === last?.unit_id)
  const lastSw = domainSwatch(domains, last?.domain)

  const d = daily.data
  const n = d?.problems.length ?? 0
  const reviews = d?.review_count ?? d?.problems.filter((p) => p.reason === 'review').length ?? 0
  const fresh = n - reviews
  const minutes = Math.max(5, n)

  return (
    <ThemeScope stage={me.stage}>
      <TopBar me={me} />
      <main className="flex flex-col gap-7 px-4 pb-10 pt-2 sm:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3 anim-rise">
          <h1 className="m-0 font-display text-[28px] font-semibold text-ink sm:text-[34px]">
            Halo, {me.profile.name}! Siap berpetualang hari ini?
          </h1>
          <Link
            to="/stiker"
            onClick={() => sfx.tap()}
            className="group inline-flex min-h-12 items-center gap-2.5 rounded-full bg-star-tint px-4 py-2 font-display text-base font-semibold text-star-ink no-underline shadow-xs transition duration-150 hover:-translate-y-0.5 hover:shadow-sm active:scale-[0.98] sm:text-lg"
          >
            <Sparkles aria-hidden className="h-5 w-5 text-star transition-transform duration-200 group-hover:rotate-12" />
            <span>Album Stiker</span>
            {me.stickers_total != null && (
              <span className="rounded-full bg-surface px-2.5 py-0.5 font-body text-sm font-bold text-ink">
                {me.stickers_earned ?? 0}/{me.stickers_total}
              </span>
            )}
            <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        {newStickers.length > 0 && (
          <NewStickersBanner stickers={newStickers} onDismiss={dismissNewStickers} />
        )}

        <section className="flex flex-col gap-6 lg:flex-row">
          <div className="flex min-h-[260px] flex-1 flex-col justify-between gap-6 rounded-card-lg bg-ink p-7 text-white anim-rise sm:p-9" style={{ animationDelay: '60ms' }}>
            <div className="flex flex-col gap-2.5">
              <span className="flex items-center gap-2 font-body text-[15px] font-bold tracking-[1.5px] text-ink-soft">
                <Sun aria-hidden className="h-5 w-5 text-star anim-sun-spin" /> LATIHAN HARIAN
              </span>
              {daily.loading ? (
                <SkeletonBlock className="h-11 w-3/4 !bg-white/10" />
              ) : daily.error ? (
                <h2 className="m-0 font-display text-[28px] font-semibold sm:text-[38px]">Latihan harian belum bisa dimuat</h2>
              ) : n === 0 ? (
                <>
                  <h2 className="m-0 font-display text-[28px] font-semibold sm:text-[38px]">Mulai satu pelajaran dulu</h2>
                  <p className="m-0 font-body text-[19px] text-ink-soft">Setelah kamu belajar, soal harian akan muncul di sini.</p>
                </>
              ) : (
                <>
                  <h2 className="m-0 font-display text-[28px] font-semibold sm:text-[38px]">{n} soal seru menunggumu</h2>
                  <p className="m-0 font-body text-[19px] text-ink-soft">
                    {reviews > 0 ? `${reviews} soal ulangan + ${fresh} soal baru` : `${n} soal latihan`} · ±{minutes} menit
                  </p>
                </>
              )}
            </div>
            <div>
              {daily.error ? (
                <Button variant="star" onClick={daily.reload}>
                  Coba lagi
                </Button>
              ) : n === 0 && !daily.loading ? (
                <Button
                  variant="star"
                  onClick={() => {
                    sfx.whoosh()
                    navigate(recs[0] ? `/unit/${recs[0].id}` : '/peta')
                  }}
                >
                  Pilih pelajaran <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
                </Button>
              ) : (
                <Button
                  variant="star"
                  disabled={daily.loading}
                  onClick={() => {
                    sfx.whoosh()
                    navigate('/latihan-harian')
                  }}
                >
                  Mulai <Play aria-hidden className="h-[22px] w-[22px]" />
                </Button>
              )}
            </div>
          </div>

          {last && (
            <Link
              to={last.completed ? `/unit/${last.unit_id}` : `/pelajaran/${last.id}`}
              onClick={() => sfx.whoosh()}
              className="group flex min-h-[220px] flex-col justify-between gap-4 rounded-card-lg p-7 no-underline transition duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] anim-rise lg:w-[360px]"
              style={{ background: lastSw.tint, animationDelay: '120ms' }}
            >
              <div className="flex flex-col gap-2.5">
                <span className="font-body text-[15px] font-bold tracking-[1.5px]" style={{ color: lastSw.text }}>
                  LANJUTKAN
                </span>
                <span className="font-display text-[30px] font-semibold leading-tight text-ink">{last.title}</span>
                <span className="font-body text-[17px] text-ink-2">
                  Level {last.level}
                  {last.unit_title ? ` · ${last.unit_title}` : ''}
                  {lastUnit ? ` · ${lastUnit.lessons_completed ?? 0} dari ${lastUnit.lesson_count} selesai` : ''}
                </span>
              </div>
              <div className="flex items-center gap-3.5">
                <ProgressBar
                  value={lastUnit ? (lastUnit.lessons_completed ?? 0) / Math.max(1, lastUnit.lesson_count) : 0}
                  color={lastSw.main}
                  track="var(--surface-2)"
                  label="Kemajuan unit"
                />
                <span aria-hidden className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full text-white transition group-hover:translate-x-0.5" style={{ background: lastSw.main }}>
                  <ArrowRight className="h-6 w-6" />
                </span>
              </div>
            </Link>
          )}
        </section>

        <section className="flex flex-col gap-5" aria-labelledby="untukmu">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="untukmu" className="m-0 font-display text-[26px] font-semibold text-ink">
                Untukmu · Kelas {grade}
              </h2>
              <p className="m-0 font-body text-[17px] text-ink-2">Pilih petualangan berikutnya</p>
            </div>
            <Link to="/peta" className="flex min-h-11 items-center gap-1.5 font-display text-lg font-medium text-sky no-underline hover:underline">
              Lihat peta semua level <Map aria-hidden className="h-5 w-5" />
            </Link>
          </div>
          {!curriculum ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <SkeletonBlock key={i} className="h-[196px]" />
              ))}
            </div>
          ) : recs.length === 0 ? (
            <EmptyState icon="🗺️" title="Belum ada unit" message="Konten untuk kelas ini sedang disiapkan. Coba level lain di peta, ya." />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {recs.map((u, idx) => (
                <UnitCard key={u.id} unit={u} domains={domains} index={idx} />
              ))}
            </div>
          )}
        </section>

        {featuredSim ? (
          <section className="flex flex-col gap-4" aria-labelledby="simulasi-heading">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 id="simulasi-heading" className="m-0 font-display text-[26px] font-semibold text-ink">
                  Simulasi Campuran
                </h2>
                <p className="m-0 font-body text-[17px] text-ink-2">
                  Uji semua bidang sekaligus dengan bobot poin gaya lomba
                </p>
              </div>
              <Link
                to="/simulasi"
                onClick={() => sfx.tap()}
                className="flex min-h-11 items-center gap-1.5 font-display text-lg font-medium text-violet no-underline hover:underline"
              >
                Lihat semua simulasi <ArrowRight aria-hidden className="h-5 w-5" />
              </Link>
            </div>
            <Link
              to={`/simulasi/${featuredSim.id}`}
              onClick={() => sfx.whoosh()}
              className="group flex flex-col justify-between gap-4 rounded-[24px] bg-violet-tint p-6 no-underline transition duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] sm:flex-row sm:items-center sm:p-7"
            >
              <div className="flex items-start gap-4">
                <span
                  aria-hidden
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-surface text-violet shadow-xs transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-105"
                >
                  <Trophy className="h-7 w-7" />
                </span>
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-body text-sm font-bold uppercase tracking-[1.2px] text-violet">
                      {levelsLabel(featuredSim.levels)} · {featuredSim.problem_count} soal · {featuredSim.max_points} poin
                    </span>
                    {featuredSim.completed && <Stars value={featuredSim.stars} size={18} />}
                  </div>
                  <span className="font-display text-[24px] font-semibold leading-snug text-ink">
                    {featuredSim.title}
                  </span>
                  <span className="font-body text-base text-ink-2">
                    {featuredSim.sections.map((sec) => sec.title).join(' · ')}
                    {featuredSim.completed && featuredSim.best_score != null
                      ? ` · Skor terbaik ${featuredSim.best_score}/${featuredSim.best_total ?? featuredSim.max_points}`
                      : ''}
                  </span>
                </div>
              </div>
              <span
                aria-hidden
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-violet px-5 font-display text-base font-semibold text-white transition group-hover:translate-x-0.5 sm:self-center"
              >
                {featuredSim.completed ? 'Coba lagi' : 'Mulai'} <ArrowRight className="h-5 w-5" />
              </span>
            </Link>
          </section>
        ) : simList.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface px-5 py-4 ring-line">
            <span className="flex items-center gap-2.5 font-body text-base text-ink-2">
              <Trophy aria-hidden className="h-5 w-5 shrink-0 text-violet" />
              Simulasi campuran untuk kelas lain tersedia di halaman simulasi.
            </span>
            <Link
              to="/simulasi"
              onClick={() => sfx.tap()}
              className="flex min-h-10 items-center gap-1.5 font-display text-base font-medium text-violet no-underline hover:underline"
            >
              Lihat simulasi <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
        ) : null}
      </main>
    </ThemeScope>
  )
}

export function NewStickersBanner({
  stickers,
  onDismiss,
}: {
  stickers: StickerItem[]
  onDismiss: () => void
}) {
  if (stickers.length === 0) return null
  const preview = stickers.slice(0, 3)
  const extra = stickers.length - preview.length
  return (
    <section
      aria-label="Stiker baru terbuka"
      className="flex flex-col justify-between gap-4 rounded-[24px] bg-star-tint p-5 anim-rise sm:flex-row sm:items-center sm:p-6"
      style={{ boxShadow: 'inset 0 0 0 2px color-mix(in srgb, var(--star) 55%, transparent)' }}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 font-display text-xl font-semibold text-ink sm:text-[22px]">
          <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-star" />
          <span>
            {stickers.length === 1 ? 'Stiker baru terbuka!' : `${stickers.length} stiker baru terbuka!`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {preview.map((s) => (
            <span
              key={s.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-body text-sm font-bold text-ink shadow-xs"
            >
              <span aria-hidden>{s.emoji}</span>
              <span>{s.title}</span>
            </span>
          ))}
          {extra > 0 && (
            <span className="rounded-full bg-surface px-3 py-1 font-body text-sm font-bold text-star-ink">
              +{extra} lainnya
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/stiker"
          onClick={() => sfx.star(1)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 font-display text-base font-semibold text-white no-underline transition hover:brightness-125 active:scale-[0.97]"
        >
          Lihat album <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pemberitahuan stiker baru"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink-2 transition hover:bg-surface-2 hover:text-ink active:scale-95"
        >
          <X aria-hidden className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}

function UnitCard({ unit, domains, index }: { unit: UnitSummary; domains: Domain[]; index: number }) {
  const d = domains.find((x) => x.id === unit.domain)
  const sw = domainSwatch(domains, unit.domain)
  const done = unit.lessons_completed ?? 0
  return (
    <Link
      to={`/unit/${unit.id}`}
      onClick={() => sfx.tap()}
      className="group flex min-h-[196px] flex-col justify-between gap-4 rounded-[24px] bg-surface p-[22px] no-underline ring-line transition duration-200 hover:-translate-y-1 hover:shadow-md active:translate-y-0 active:scale-[0.98] anim-rise"
      style={{ animationDelay: `${160 + index * 55}ms` }}
    >
      <div className="flex items-start justify-between">
        <span
          aria-hidden
          className="flex h-14 w-14 items-center justify-center rounded-[16px] text-[28px] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110"
          style={{ background: sw.tint }}
        >
          {d?.icon ?? '📘'}
        </span>
        <span className="rounded-full bg-surface-2 px-2.5 py-1 font-body text-sm font-bold text-ink-2">Level {unit.level}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-body text-[13px] font-bold uppercase tracking-[1.2px]" style={{ color: sw.text }}>
          {d?.title ?? unit.domain}
        </span>
        <span className="font-display text-[21px] font-semibold leading-6 text-ink">{unit.title}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <ProgressBar value={done / Math.max(1, unit.lesson_count)} color={sw.main} height={8} label={`${done} dari ${unit.lesson_count} pelajaran selesai`} />
        <span className="shrink-0 font-body text-sm font-bold text-ink-2">
          {done}/{unit.lesson_count}
        </span>
      </div>
    </Link>
  )
}
