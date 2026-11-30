import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import type { Profile } from '../types'
import { AVATARS } from '../lib/colors'
import { sfx } from '../lib/sound'
import { STAGES } from '../lib/stage'
import { Avatar, Button } from './ui'

export interface ProfileInput {
  name: string
  avatar: string
  grade: number
}

/** Name + avatar + grade picker. Used by Pilih Profil and the parent area. */
export function ProfileForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  busy,
  error,
}: {
  initial?: Partial<Profile>
  submitLabel: string
  onSubmit: (p: ProfileInput) => void
  onCancel?: () => void
  busy?: boolean
  error?: string | null
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [avatar, setAvatar] = useState(initial?.avatar ?? AVATARS[0])
  const [grade, setGrade] = useState(initial?.grade ?? 1)
  const valid = name.trim().length > 0 && name.trim().length <= 40

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid && !busy) onSubmit({ name: name.trim(), avatar, grade })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 text-left">
      <label className="flex flex-col gap-2">
        <span className="font-display text-lg font-semibold text-ink">Nama</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          autoFocus
          required
          placeholder="Misalnya: Raka"
          className="h-14 rounded-card bg-surface px-4 font-body text-xl text-ink outline-none ring-line focus:shadow-[inset_0_0_0_2px_var(--ink)]"
        />
      </label>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 font-display text-lg font-semibold text-ink">Avatar</legend>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
          {AVATARS.map((a) => (
            <button
              key={a}
              type="button"
              aria-label={`Avatar ${a}`}
              aria-pressed={avatar === a}
              onClick={() => {
                sfx.select()
                setAvatar(a)
              }}
              className={`flex items-center justify-center rounded-full p-0.5 transition duration-150 hover:scale-110 active:scale-95 ${
                avatar === a ? 'anim-pop-sm' : ''
              }`}
              style={{ boxShadow: avatar === a ? 'inset 0 0 0 3px var(--ink)' : undefined }}
            >
              <Avatar emoji={a} size={44} />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-2 font-display text-lg font-semibold text-ink">Kelas sekarang</legend>
        {STAGES.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2">
            <span className="w-20 shrink-0 font-body text-sm font-bold text-ink-2">{s.title}</span>
            {s.levels.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={grade === g}
                aria-label={`Kelas ${g}`}
                onClick={() => {
                  sfx.tap(g)
                  setGrade(g)
                }}
                className={`flex h-12 min-w-12 items-center justify-center gap-1 rounded-card px-3 font-display text-lg font-semibold transition duration-150 active:scale-95 ${
                  grade === g ? 'bg-ink text-white anim-pop-sm' : 'bg-surface text-ink ring-line hover:bg-surface-2'
                }`}
              >
                {grade === g && <Check aria-hidden className="h-4 w-4" />}
                {g}
              </button>
            ))}
          </div>
        ))}
        <p className="m-0 font-body text-sm text-ink-3">Kelas hanya untuk rekomendasi. Semua level tetap bisa dibuka.</p>
      </fieldset>

      {error && (
        <p role="alert" className="m-0 rounded-card bg-warn-tint px-4 py-3 font-body text-warn-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        {onCancel && (
          <Button type="button" variant="secondary" size="md" onClick={onCancel}>
            Batal
          </Button>
        )}
        <Button type="submit" variant="primary" size="md" disabled={!valid || busy}>
          {busy ? 'Menyimpan…' : submitLabel}
        </Button>
      </div>
    </form>
  )
}
