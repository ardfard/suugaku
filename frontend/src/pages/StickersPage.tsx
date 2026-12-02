import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, Award, Check, Sparkles, Sprout } from 'lucide-react'
import { api } from '../api'
import type { StickerAlbum, StickerCategory, StickerItem } from '../types'
import { useSession } from '../lib/session'
import { errorMessage, useAsync } from '../lib/useAsync'
import { sfx } from '../lib/sound'
import { diffNewStickers, markStickersSeen, readSeenStickerIds } from '../lib/stickers'
import { TopBar } from '../components/TopBar'
import { Button, EmptyState, ErrorState, ProgressBar, SkeletonBlock, ThemeScope } from '../components/ui'

export type StickerFilter = 'all' | StickerCategory

export function filterStickers(stickers: StickerItem[], filter: StickerFilter): StickerItem[] {
  if (filter === 'all') return stickers
  return stickers.filter((s) => s.category === filter)
}

export function groupStickersByCategory(stickers: StickerItem[]): {
  effort: StickerItem[]
  mastery: StickerItem[]
} {
  return {
    effort: stickers.filter((s) => s.category === 'effort'),
    mastery: stickers.filter((s) => s.category === 'mastery'),
  }
}

export function stickerSummaryMessage(earned: number, total: number): string {
  if (total <= 0) return 'Album stiker sedang disiapkan.'
  if (earned <= 0) {
    return 'Mulai belajar, berani memakai petunjuk, dan coba lagi saat salah untuk membuka stiker pertamamu!'
  }
  if (earned >= total) {
    return 'Luar biasa! Semua stiker ketekunan dan penguasaan sudah kamu kumpulkan!'
  }
  return 'Terus semangat! Setiap usaha mencoba lagi dan pelajaran yang tuntas membawamu makin dekat.'
}

const CATEGORY_META: Record<
  StickerCategory,
  {
    label: string
    subtitle: string
    accent: string
    tint: string
    text: string
  }
> = {
  effort: {
    label: 'Ketekunan',
    subtitle: 'Untuk keberanian mencoba lagi setelah salah, memakai petunjuk dengan cerdas, dan rajin berlatih.',
    accent: 'var(--amber)',
    tint: 'var(--star-tint)',
    text: 'var(--star-ink)',
  },
  mastery: {
    label: 'Penguasaan',
    subtitle: 'Untuk pelajaran, unit, bidang matematika, tantangan, dan simulasi yang kamu taklukkan.',
    accent: 'var(--teal)',
    tint: 'var(--teal-tint)',
    text: 'var(--ink)',
  },
}

export function StickersPage() {
  const { me } = useSession()
  const navigate = useNavigate()
  const album = useAsync(() => api.stickers(), [])
  const [newStickerIds, setNewStickerIds] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    const data = album.data
    if (!data) return
    const seen = readSeenStickerIds(me.profile.id)
    const fresh = diffNewStickers(seen, data.stickers)
    if (fresh.length > 0) {
      setNewStickerIds(new Set(fresh.map((s) => s.id)))
    }
    markStickersSeen(me.profile.id, data.stickers)
  }, [album.data, me.profile.id])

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
            <span className="flex items-center gap-2 font-body text-[14px] font-bold uppercase tracking-[1.4px] text-star-ink">
              <Sparkles aria-hidden className="h-4 w-4 text-star" /> ALBUM STIKER
            </span>
            <h1 className="m-0 font-display text-[30px] font-semibold text-ink sm:text-[36px]">
              Album Stiker {me.profile.name}
            </h1>
            <p className="m-0 max-w-[680px] font-body text-[18px] text-ink-2">
              Stiker diraih dari ketekunan mencoba lagi dan penguasaan materi — bukan dari kecepatan atau hitungan hari berturut-turut.
            </p>
          </div>
        </div>

        {album.loading ? (
          <div className="flex flex-col gap-6">
            <SkeletonBlock className="h-[132px]" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <SkeletonBlock key={i} className="h-[208px]" />
              ))}
            </div>
          </div>
        ) : album.error ? (
          <ErrorState
            full={false}
            message={errorMessage(album.error)}
            onRetry={album.reload}
            action={
              <Button variant="secondary" size="md" onClick={() => navigate('/')}>
                Ke beranda
              </Button>
            }
          />
        ) : !album.data || album.data.stickers.length === 0 ? (
          <EmptyState
            icon="✨"
            title="Belum ada stiker"
            message="Album stiker sedang disiapkan. Ayo berlatih lewat pelajaran dulu!"
            action={
              <Button variant="primary" size="md" onClick={() => navigate('/peta')}>
                Buka peta
              </Button>
            }
          />
        ) : (
          <StickerAlbumView album={album.data} newStickerIds={newStickerIds} />
        )}
      </main>
    </ThemeScope>
  )
}

export function StickerAlbumView({
  album,
  initialFilter = 'all',
  newStickerIds,
}: {
  album: StickerAlbum
  initialFilter?: StickerFilter
  newStickerIds?: ReadonlySet<string>
}) {
  const [filter, setFilter] = useState<StickerFilter>(initialFilter)
  const [poppedId, setPoppedId] = useState<string | null>(null)

  const grouped = groupStickersByCategory(album.stickers)
  const effortEarned = grouped.effort.filter((s) => s.earned).length
  const masteryEarned = grouped.mastery.filter((s) => s.earned).length
  const ratio = album.total_count > 0 ? album.earned_count / album.total_count : 0

  const handleCelebrate = (sticker: StickerItem, idx: number) => {
    if (!sticker.earned) return
    sfx.star(idx % 3)
    setPoppedId(null)
    requestAnimationFrame(() => setPoppedId(sticker.id))
  }

  const tabs: { id: StickerFilter; label: string; count: string }[] = [
    { id: 'all', label: 'Semua', count: `${album.earned_count}/${album.total_count}` },
    { id: 'effort', label: 'Ketekunan', count: `${effortEarned}/${grouped.effort.length}` },
    { id: 'mastery', label: 'Penguasaan', count: `${masteryEarned}/${grouped.mastery.length}` },
  ]

  const sectionsToRender: StickerCategory[] =
    filter === 'all' ? ['effort', 'mastery'] : [filter]

  return (
    <div className="flex flex-col gap-7">
      <section
        aria-label="Ringkasan album stiker"
        className="flex flex-col gap-4 rounded-[24px] bg-star-tint p-6 anim-rise sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-surface text-star shadow-xs"
            >
              <Award className="h-7 w-7" />
            </span>
            <div>
              <p className="m-0 font-display text-[22px] font-semibold text-ink sm:text-[26px]">
                {album.earned_count} dari {album.total_count} stiker terkumpul
              </p>
              <p className="m-0 font-body text-base text-star-ink">
                {stickerSummaryMessage(album.earned_count, album.total_count)}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-surface px-4 py-1.5 font-display text-lg font-semibold text-ink shadow-xs">
            {Math.round(ratio * 100)}%
          </span>
        </div>
        <ProgressBar
          value={ratio}
          color="var(--star)"
          track="var(--surface)"
          height={12}
          label={`${album.earned_count} dari ${album.total_count} stiker terkumpul`}
        />
      </section>

      <div role="group" aria-label="Filter stiker" className="flex flex-wrap gap-2.5">
        {tabs.map((t) => {
          const active = filter === t.id
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                sfx.tap()
                setFilter(t.id)
              }}
              className={`inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-display text-base font-semibold transition duration-150 active:scale-[0.97] sm:text-lg ${
                active
                  ? 'bg-ink text-white shadow-xs'
                  : 'bg-surface text-ink-2 ring-line hover:bg-surface-2 hover:text-ink'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 font-body text-xs font-bold ${
                  active ? 'bg-white/20 text-white' : 'bg-surface-2 text-ink-2'
                }`}
              >
                {t.count}
              </span>
            </button>
          )
        })}
      </div>

      <div aria-live="polite" className="flex flex-col gap-7">
        {sectionsToRender.map((category) => {
          const meta = CATEGORY_META[category]
          const items = filterStickers(album.stickers, category)
          return (
            <section key={category} aria-labelledby={`cat-${category}`} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full"
                    style={{ background: meta.tint, color: meta.accent }}
                  >
                    {category === 'effort' ? <Sprout className="h-4 w-4" /> : <Award className="h-4 w-4" />}
                  </span>
                  <h2 id={`cat-${category}`} className="m-0 font-display text-[24px] font-semibold text-ink">
                    {meta.label}
                  </h2>
                </div>
                <p className="m-0 font-body text-base text-ink-2">{meta.subtitle}</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((sticker, idx) => (
                  <StickerCard
                    key={sticker.id}
                    sticker={sticker}
                    index={idx}
                    isNew={Boolean(newStickerIds?.has(sticker.id))}
                    popped={poppedId === sticker.id}
                    onCelebrate={() => handleCelebrate(sticker, idx)}
                    onCelebrateEnd={() => setPoppedId((cur) => (cur === sticker.id ? null : cur))}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function StickerCard({
  sticker,
  index,
  isNew = false,
  popped = false,
  onCelebrate,
  onCelebrateEnd,
}: {
  sticker: StickerItem
  index: number
  isNew?: boolean
  popped?: boolean
  onCelebrate?: () => void
  onCelebrateEnd?: () => void
}) {
  const meta = CATEGORY_META[sticker.category]
  const ratio = sticker.target > 0 ? sticker.progress / sticker.target : 0

  if (sticker.earned) {
    return (
      <button
        type="button"
        onClick={onCelebrate}
        onAnimationEnd={popped ? onCelebrateEnd : undefined}
        aria-label={`Stiker ${sticker.title}, sudah terkumpul${isNew ? ', baru terbuka' : ''}. Ketuk untuk merayakan.`}
        className={`group flex flex-col justify-between gap-4 rounded-[24px] p-5 text-left transition duration-200 hover:-translate-y-1 hover:shadow-md active:scale-[0.98] ${
          popped ? 'anim-celebrate' : 'anim-rise'
        }`}
        style={{
          background: meta.tint,
          boxShadow: `inset 0 0 0 2px color-mix(in srgb, ${meta.accent} 45%, transparent)`,
          animationDelay: popped ? undefined : `${60 + index * 45}ms`,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            aria-hidden
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface text-[34px] shadow-xs transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110"
          >
            {sticker.emoji}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {isNew && (
              <span className="inline-flex items-center gap-1 rounded-full bg-star px-2.5 py-1 font-body text-xs font-bold text-ink">
                <Sparkles aria-hidden className="h-3 w-3" />
                Baru!
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-3 py-1 font-body text-xs font-bold text-success-ink">
              <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />
              Terkumpul
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <h3 className="m-0 font-display text-[21px] font-semibold leading-snug text-ink">
            {sticker.title}
          </h3>
          <p className="m-0 font-body text-[15px] leading-relaxed text-ink-2">
            {sticker.description}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 font-body text-sm font-bold" style={{ color: meta.text }}>
          <span>{meta.label}</span>
          <span>
            {sticker.progress} / {sticker.target}
          </span>
        </div>
      </button>
    )
  }

  return (
    <article
      aria-label={`Stiker ${sticker.title}, kemajuan ${sticker.progress} dari ${sticker.target}`}
      className="flex flex-col justify-between gap-4 rounded-[24px] bg-surface p-5 ring-line anim-rise"
      style={{ animationDelay: `${60 + index * 45}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[32px] opacity-65 saturate-50"
        >
          {sticker.emoji}
        </span>
        <span className="rounded-full bg-surface-2 px-3 py-1 font-body text-xs font-bold text-ink-2">
          {meta.label}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="m-0 font-display text-[21px] font-semibold leading-snug text-ink">
          {sticker.title}
        </h3>
        <p className="m-0 font-body text-[15px] leading-relaxed text-ink-2">
          {sticker.description}
        </p>
      </div>

      <div className="flex flex-col gap-1.5 pt-1">
        <div className="flex items-center justify-between font-body text-sm font-bold text-ink-2">
          <span>Kemajuan</span>
          <span>
            {sticker.progress} / {sticker.target}
          </span>
        </div>
        <ProgressBar
          value={ratio}
          color={meta.accent}
          track="var(--surface-2)"
          height={8}
          label={`Kemajuan ${sticker.title}: ${sticker.progress} dari ${sticker.target}`}
        />
      </div>
    </article>
  )
}
