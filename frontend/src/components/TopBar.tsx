import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Flame, Lock, Star, Users } from 'lucide-react'
import { api } from '../api'
import type { Me } from '../types'
import { sfx } from '../lib/sound'
import { SoundToggle } from './Effects'
import { Avatar, Logo } from './ui'

export function TopBar({ me }: { me: Me }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const switchProfile = async () => {
    try {
      await api.leaveProfile()
    } finally {
      navigate('/profil')
    }
  }

  return (
    <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-10 sm:py-5">
      <Link to="/" className="no-underline" aria-label="Suugaku, beranda">
        <Logo />
      </Link>
      <div className="flex items-center gap-2 sm:gap-4">
        <span className="flex items-center gap-2 rounded-full bg-star-tint px-3 py-2.5 font-display text-lg font-semibold text-star-ink sm:px-4" title="Hari berturut-turut belajar">
          <Flame aria-hidden className={`h-[22px] w-[22px] ${me.streak > 0 ? 'anim-flame' : ''}`} style={{ color: 'var(--amber)' }} />
          <span>
            {me.streak} <span className="hidden sm:inline">hari</span>
            <span className="sr-only"> hari berturut-turut</span>
          </span>
        </span>
        <span className="flex items-center gap-2 rounded-full bg-surface px-3 py-2.5 font-display text-lg font-semibold text-ink ring-line sm:px-4" title="Bintang terkumpul">
          <Star aria-hidden className="h-[22px] w-[22px] text-star" fill="var(--star)" />
          {me.stars_total}
          <span className="sr-only"> bintang</span>
        </span>
        <SoundToggle size={48} />
        <div className="relative" ref={ref}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={`Profil ${me.profile.name}`}
            onClick={() => {
              sfx.tap()
              setOpen((o) => !o)
            }}
            className="rounded-full p-0 transition-transform duration-150 hover:scale-105 active:scale-95"
          >
            <Avatar emoji={me.profile.avatar} size={52} ring />
          </button>
          {open && (
            <div role="menu" className="absolute right-0 top-[60px] z-20 flex w-56 flex-col gap-1 rounded-card bg-surface p-2 shadow-xl ring-line anim-menu-pop">
              <p className="m-0 px-3 py-2 font-display text-base font-semibold text-ink">
                {me.profile.name} · Kelas {me.profile.grade}
              </p>
              <button role="menuitem" type="button" onClick={switchProfile} className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-left font-body text-base text-ink hover:bg-surface-2">
                <Users aria-hidden className="h-5 w-5" /> Ganti profil
              </button>
              <Link role="menuitem" to="/orang-tua" className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 font-body text-base text-ink no-underline hover:bg-surface-2">
                <Lock aria-hidden className="h-5 w-5" /> Area orang tua
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
