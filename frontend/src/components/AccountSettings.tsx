// "Akun" tab of the parent area (design/screens/14-orang-tua-akun.png).
import { useRef, useState, type FormEvent } from 'react'
import { KeyRound, Lock, LogOut } from 'lucide-react'
import { api, ApiError } from '../api'
import { useAuth } from '../lib/account'
import { authErrorMessage, checkPassword, PASSWORD_MIN } from '../lib/auth'
import { FormAlert, PasswordField, Spinner } from './AuthFields'

export function AccountSettings() {
  const { user } = useAuth()
  return (
    <section className="flex max-w-[760px] flex-col gap-5" aria-label="Akun">
      <div className="flex flex-col gap-[18px] rounded-card bg-surface p-6 ring-line">
        <h2 className="m-0 text-lg font-bold text-ink">Akun</h2>
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-ink-2">Email</span>
          <span className="break-all text-base text-ink">{user?.email ?? '—'}</span>
        </div>
        <div aria-hidden className="h-px w-full bg-line" />
        <ChangePassword email={user?.email ?? ''} />
      </div>
      <Logout />
    </section>
  )
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [errors, setErrors] = useState<{ current?: string | null; next?: string | null }>({})
  const [serverError, setServerError] = useState<{ code: string | null; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const currentRef = useRef<HTMLInputElement>(null)
  const nextRef = useRef<HTMLInputElement>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const errs = {
      current: checkPassword(current, { forLogin: true }),
      next: checkPassword(next) ?? (next === current ? 'Kata sandi baru sama dengan yang sekarang.' : null),
    }
    setErrors(errs)
    setDone(false)
    if (errs.current) return currentRef.current?.focus()
    if (errs.next) return nextRef.current?.focus()
    setBusy(true)
    setServerError(null)
    try {
      await api.auth.password(current, next)
      setCurrent('')
      setNext('')
      setDone(true)
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null
      setServerError({
        code,
        message: code === 'invalid_credentials' ? 'Kata sandi sekarang salah.' : authErrorMessage(err),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-[18px]" aria-labelledby="pw-title">
      <h3 id="pw-title" className="m-0 text-[15px] font-semibold text-ink">
        Ganti kata sandi
      </h3>
      {/* lets password managers attach the new password to the right account */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      {serverError && <FormAlert>{serverError.message}</FormAlert>}
      {done && <FormAlert tone="success">Kata sandi berhasil diganti. Perangkat lain sudah dikeluarkan.</FormAlert>}
      <PasswordField
        ref={currentRef}
        label="Kata sandi sekarang"
        icon={Lock}
        name="current-password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => {
          setCurrent(e.target.value)
          setErrors((x) => ({ ...x, current: null }))
          setDone(false)
          if (serverError?.code === 'invalid_credentials') setServerError(null)
        }}
        error={errors.current || serverError?.code === 'invalid_credentials'}
      />
      <PasswordField
        ref={nextRef}
        label="Kata sandi baru"
        icon={KeyRound}
        name="new-password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        value={next}
        onChange={(e) => {
          setNext(e.target.value)
          setErrors((x) => ({ ...x, next: null }))
          setDone(false)
          if (serverError?.code === 'weak_password') setServerError(null)
        }}
        error={errors.next || serverError?.code === 'weak_password'}
        help={`Minimal ${PASSWORD_MIN} karakter. Perangkat lain akan otomatis keluar.`}
      />
      <div>
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="inline-flex min-h-11 items-center justify-center gap-2.5 rounded-[12px] bg-ink px-5 py-3 text-[15px] font-semibold text-white transition hover:brightness-125 disabled:opacity-70"
        >
          {busy && <Spinner className="h-4 w-4" />}
          {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
        </button>
      </div>
    </form>
  )
}

function Logout() {
  const [busy, setBusy] = useState(false)

  const logout = async () => {
    setBusy(true)
    try {
      await api.auth.logout()
    } catch {
      // Even if the server call fails, leave this device signed out locally.
    }
    // A full page load drops every bit of in-memory client state (profile, parent unlock, caches).
    window.location.replace('/masuk')
  }

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-card bg-surface p-6 ring-line">
      <div className="flex min-w-[200px] flex-1 flex-col gap-1">
        <span className="text-[15px] font-semibold text-ink">Keluar dari perangkat ini</span>
        <span className="text-[13px] text-ink-2">Untuk masuk lagi, perlu email dan kata sandi akun.</span>
      </div>
      <button
        type="button"
        onClick={logout}
        disabled={busy}
        aria-busy={busy}
        className="inline-flex min-h-11 items-center gap-2.5 rounded-[12px] bg-surface px-4 py-2.5 text-[15px] font-medium text-ink shadow-[inset_0_0_0_2px_var(--line)] transition hover:bg-surface-2 disabled:opacity-70"
      >
        {busy ? <Spinner className="h-5 w-5 text-warn" /> : <LogOut aria-hidden className="h-5 w-5 text-warn" />}
        Keluar
      </button>
    </div>
  )
}
