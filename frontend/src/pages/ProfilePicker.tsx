import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Lock, Plus } from 'lucide-react'
import { api } from '../api'
import type { Profile } from '../types'
import { avatarColors } from '../lib/colors'
import { sfx } from '../lib/sound'
import { errorMessage, useAsync } from '../lib/useAsync'
import { Dialog, ErrorState, Logo, SkeletonBlock, ThemeScope } from '../components/ui'
import { ProfileForm } from '../components/ProfileForm'
import { UnlockPin } from '../components/PinGate'

export function ProfilePicker() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const profiles = useAsync(() => api.profiles(), [])
  const status = useAsync(() => api.parentStatus(), [])
  const [choosing, setChoosing] = useState<string | null>(null)
  const [chooseError, setChooseError] = useState<string | null>(null)
  const [adding, setAdding] = useState<'closed' | 'pin' | 'form'>('closed')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const choose = async (p: Profile) => {
    sfx.whoosh()
    setChoosing(p.id)
    setChooseError(null)
    try {
      await api.selectProfile(p.id)
      navigate(from && from !== '/profil' ? from : '/', { replace: true })
    } catch (e) {
      sfx.retry()
      setChooseError(errorMessage(e))
      setChoosing(null)
    }
  }

  const startAdd = () => {
    sfx.tap()
    setFormError(null)
    setAdding(status.data?.pin_set && !status.data.unlocked ? 'pin' : 'form')
  }

  const create = async (input: { name: string; avatar: string; grade: number }) => {
    setSaving(true)
    setFormError(null)
    try {
      const p = await api.createProfile(input)
      setAdding('closed')
      await choose(p)
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const list = profiles.data ?? []
  const pinSet = !!status.data?.pin_set

  return (
    <ThemeScope stage="sd-awal">
      <main className="flex min-h-dvh flex-col items-center justify-center gap-10 px-4 py-12 sm:gap-12">
        <Logo size="lg" />
        {profiles.error ? (
          <ErrorState full={false} message={errorMessage(profiles.error)} onRetry={profiles.reload} />
        ) : profiles.loading ? (
          <>
            <SkeletonBlock className="h-12 w-[min(90vw,520px)]" />
            <div className="flex gap-8">
              {[0, 1].map((i) => (
                <SkeletonBlock key={i} className="h-[168px] w-[168px] !rounded-full" />
              ))}
            </div>
          </>
        ) : list.length === 0 ? (
          <section className="flex w-full max-w-[560px] flex-col gap-6 text-center">
            <h1 className="m-0 font-display text-[32px] font-semibold text-ink sm:text-[40px]">Tambahkan profil anak pertama</h1>
            <p className="m-0 font-body text-xl text-ink-2">Akun keluarga sudah siap. Setiap anak punya profil sendiri untuk menyimpan bintang dan kemajuannya.</p>
            <div className="rounded-card-lg bg-surface p-6 ring-line sm:p-8">
              {pinSet && !status.data?.unlocked ? (
                <UnlockPin onUnlocked={status.reload} />
              ) : (
                <ProfileForm submitLabel="Buat profil" onSubmit={create} busy={saving} error={formError} />
              )}
            </div>
          </section>
        ) : (
          <>
            <h1 className="m-0 text-center font-display text-[30px] font-semibold text-ink anim-rise sm:text-[40px]">Siapa yang belajar hari ini?</h1>
            <ul className="m-0 flex list-none flex-wrap justify-center gap-6 p-0 sm:gap-8">
              {list.map((p, idx) => {
                const c = avatarColors(p.avatar)
                return (
                  <li key={p.id} className="anim-pop" style={{ animationDelay: `${80 + idx * 70}ms` }}>
                    <button
                      type="button"
                      onClick={() => choose(p)}
                      disabled={!!choosing}
                      aria-label={`${p.name}, kelas ${p.grade}`}
                      className="group flex w-[150px] flex-col items-center gap-3.5 rounded-card-lg p-1 transition active:scale-95 sm:w-[200px]"
                    >
                      <span
                        aria-hidden
                        className="flex h-[132px] w-[132px] items-center justify-center rounded-full text-[64px] transition duration-200 group-hover:-translate-y-1 group-hover:scale-105 group-hover:shadow-[inset_0_0_0_6px_var(--ring)] group-focus-visible:shadow-[inset_0_0_0_6px_var(--ring)] sm:h-[168px] sm:w-[168px] sm:text-[84px]"
                        style={{ background: c.tint, ['--ring' as string]: c.ring, opacity: choosing && choosing !== p.id ? 0.5 : 1 }}
                      >
                        <span className="transition-transform duration-200 group-hover:scale-110">{p.avatar}</span>
                      </span>
                      <span className="font-display text-[26px] font-semibold text-ink">{p.name}</span>
                      <span className="font-body text-[17px] font-bold text-ink-2">{choosing === p.id ? 'Membuka…' : `Kelas ${p.grade}`}</span>
                    </button>
                  </li>
                )
              })}
              <li className="anim-pop" style={{ animationDelay: `${80 + list.length * 70}ms` }}>
                <button type="button" onClick={startAdd} className="group flex w-[150px] flex-col items-center gap-3.5 rounded-card-lg p-1 transition active:scale-95 sm:w-[200px]">
                  <span className="flex h-[132px] w-[132px] items-center justify-center rounded-full transition duration-200 group-hover:-translate-y-1 group-hover:bg-surface sm:h-[168px] sm:w-[168px]" style={{ boxShadow: 'inset 0 0 0 3px var(--line)' }}>
                    <Plus aria-hidden className="h-12 w-12 text-ink-3 transition-transform duration-200 group-hover:rotate-90" />
                  </span>
                  <span className="font-display text-[26px] font-semibold text-ink-3">Tambah</span>
                  <span className="font-body text-[15px] text-ink-2">{pinSet ? 'perlu PIN orang tua' : 'profil baru'}</span>
                </button>
              </li>
            </ul>
            {chooseError && (
              <p role="alert" className="m-0 rounded-card bg-warn-tint px-4 py-3 font-body text-warn-ink">
                {chooseError}
              </p>
            )}
          </>
        )}
        <Link
          to="/orang-tua"
          className="flex min-h-11 items-center gap-2 rounded-full px-4 py-2.5 font-body text-base font-bold text-ink-2 no-underline transition hover:bg-surface"
          style={{ boxShadow: 'inset 0 0 0 2px var(--line)' }}
        >
          <Lock aria-hidden className="h-[18px] w-[18px]" /> Area orang tua
        </Link>
      </main>

      <Dialog open={adding !== 'closed'} onClose={() => setAdding('closed')} title={adding === 'pin' ? 'Minta bantuan orang tua' : 'Profil baru'}>
        {adding === 'pin' ? (
          <UnlockPin
            onUnlocked={() => {
              status.reload()
              setAdding('form')
            }}
          />
        ) : (
          <ProfileForm submitLabel="Buat profil" onSubmit={create} onCancel={() => setAdding('closed')} busy={saving} error={formError} />
        )}
      </Dialog>
    </ThemeScope>
  )
}
