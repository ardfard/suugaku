import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { StickerAlbum, StickerItem } from '../types'
import { NewStickersBanner } from './Home'
import {
  filterStickers,
  groupStickersByCategory,
  StickerAlbumView,
  StickerCard,
  stickerSummaryMessage,
} from './StickersPage'

const SAMPLE_STICKERS: StickerItem[] = [
  {
    id: 'pantang-menyerah-1',
    title: 'Pantang Menyerah',
    description: 'Kamu berhasil menjawab benar setelah sempat salah sekali.',
    emoji: '🌱',
    category: 'effort',
    earned: true,
    progress: 1,
    target: 1,
  },
  {
    id: 'bangkit-lagi',
    title: 'Bangkit Lagi',
    description: 'Kamu mencoba ulang setelah salah dan berhasil benar pada 5 soal berbeda.',
    emoji: '💪',
    category: 'effort',
    earned: false,
    progress: 2,
    target: 5,
  },
  {
    id: 'langkah-pertama',
    title: 'Langkah Pertama',
    description: 'Kamu menyelesaikan pelajaran pertamamu sampai tuntas.',
    emoji: '🚀',
    category: 'mastery',
    earned: true,
    progress: 1,
    target: 1,
  },
  {
    id: 'penguasa-unit',
    title: 'Penguasa Unit',
    description: 'Kamu menguasai 1 unit penuh dengan rata-rata minimal 2 bintang.',
    emoji: '🏅',
    category: 'mastery',
    earned: false,
    progress: 0,
    target: 1,
  },
]

const SAMPLE_ALBUM: StickerAlbum = {
  stickers: SAMPLE_STICKERS,
  earned_count: 2,
  total_count: 4,
}

describe('StickersPage helpers', () => {
  test('filterStickers filters by category or returns all', () => {
    expect(filterStickers(SAMPLE_STICKERS, 'all')).toHaveLength(4)
    expect(filterStickers(SAMPLE_STICKERS, 'effort').map((s) => s.id)).toEqual([
      'pantang-menyerah-1',
      'bangkit-lagi',
    ])
    expect(filterStickers(SAMPLE_STICKERS, 'mastery').map((s) => s.id)).toEqual([
      'langkah-pertama',
      'penguasa-unit',
    ])
  })

  test('groupStickersByCategory splits effort and mastery cleanly', () => {
    const grouped = groupStickersByCategory(SAMPLE_STICKERS)
    expect(grouped.effort).toHaveLength(2)
    expect(grouped.mastery).toHaveLength(2)
  })

  test('stickerSummaryMessage returns warm growth-mindset copy for every state', () => {
    expect(stickerSummaryMessage(0, 0)).toContain('disiapkan')
    expect(stickerSummaryMessage(0, 13)).toContain('coba lagi saat salah')
    expect(stickerSummaryMessage(4, 13)).toContain('Terus semangat')
    expect(stickerSummaryMessage(13, 13)).toContain('Luar biasa')
  })
})

describe('StickerAlbumView & StickerCard rendering', () => {
  test('renders full album with accessible filter group, polite live region, and both sections', () => {
    const html = renderToStaticMarkup(<StickerAlbumView album={SAMPLE_ALBUM} />)
    expect(html).toContain('2 dari 4 stiker terkumpul')
    expect(html).toContain('50%')
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Filter stiker"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('aria-live="polite"')
    expect(html).not.toContain('role="tablist"')
    expect(html).not.toContain('role="tab"')
    expect(html).toContain('Ketekunan')
    expect(html).toContain('Penguasaan')
    expect(html).toContain('Pantang Menyerah')
    expect(html).toContain('Bangkit Lagi')
    expect(html).toContain('Langkah Pertama')
    expect(html).toContain('Penguasa Unit')
    expect(html).toContain('id="cat-effort"')
    expect(html).toContain('id="cat-mastery"')
  })

  test('renders filtered category sections when initialFilter is effort or mastery', () => {
    const effortHtml = renderToStaticMarkup(<StickerAlbumView album={SAMPLE_ALBUM} initialFilter="effort" />)
    expect(effortHtml).toContain('id="cat-effort"')
    expect(effortHtml).not.toContain('id="cat-mastery"')
    expect(effortHtml).toContain('Pantang Menyerah')
    expect(effortHtml).not.toContain('Penguasa Unit')

    const masteryHtml = renderToStaticMarkup(<StickerAlbumView album={SAMPLE_ALBUM} initialFilter="mastery" />)
    expect(masteryHtml).toContain('id="cat-mastery"')
    expect(masteryHtml).not.toContain('id="cat-effort"')
    expect(masteryHtml).toContain('Langkah Pertama')
    expect(masteryHtml).not.toContain('Bangkit Lagi')
  })

  test('renders earned sticker as celebratory button, optional Baru badge, and unearned sticker with progress bar', () => {
    const earnedHtml = renderToStaticMarkup(<StickerCard sticker={SAMPLE_STICKERS[0]} index={0} />)
    expect(earnedHtml).toContain('<button')
    expect(earnedHtml).toContain('Terkumpul')
    expect(earnedHtml).not.toContain('Baru!')
    expect(earnedHtml).toContain('🌱')
    expect(earnedHtml).toContain('1 / 1')
    expect(earnedHtml).not.toContain('role="progressbar"')

    const newEarnedHtml = renderToStaticMarkup(
      <StickerCard sticker={SAMPLE_STICKERS[0]} index={0} isNew />,
    )
    expect(newEarnedHtml).toContain('Baru!')
    expect(newEarnedHtml).toContain('baru terbuka')

    const unearnedHtml = renderToStaticMarkup(<StickerCard sticker={SAMPLE_STICKERS[1]} index={1} />)
    expect(unearnedHtml).toContain('<article')
    expect(unearnedHtml).toContain('Kemajuan')
    expect(unearnedHtml).toContain('2 / 5')
    expect(unearnedHtml).toContain('role="progressbar"')
    expect(unearnedHtml).toContain('aria-valuenow="40"')
    expect(unearnedHtml).not.toContain('Terkumpul')
  })

  test('NewStickersBanner renders single and multiple newly earned stickers cleanly', () => {
    const emptyHtml = renderToStaticMarkup(
      <MemoryRouter>
        <NewStickersBanner stickers={[]} onDismiss={() => undefined} />
      </MemoryRouter>,
    )
    expect(emptyHtml).toBe('')

    const singleHtml = renderToStaticMarkup(
      <MemoryRouter>
        <NewStickersBanner stickers={[SAMPLE_STICKERS[0]]} onDismiss={() => undefined} />
      </MemoryRouter>,
    )
    expect(singleHtml).toContain('Stiker baru terbuka!')
    expect(singleHtml).toContain('Pantang Menyerah')
    expect(singleHtml).toContain('href="/stiker"')

    const multiHtml = renderToStaticMarkup(
      <MemoryRouter>
        <NewStickersBanner stickers={SAMPLE_STICKERS} onDismiss={() => undefined} />
      </MemoryRouter>,
    )
    expect(multiHtml).toContain('4 stiker baru terbuka!')
    expect(multiHtml).toContain('+1 lainnya')
  })
})
