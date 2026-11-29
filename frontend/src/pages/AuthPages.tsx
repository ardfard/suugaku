// Masuk (design/screens/12-masuk.png) and Daftar (13-daftar-error.png).
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowRight, BookOpen, DoorClosed, Lock, Mail, Repeat, Users } from 'lucide-react'
import { api, ApiError } from '../api'
import { useAuth } from '../lib/account'
import { authErrorField, authErrorMessage, checkEmail, checkPassword, PASSWORD_MIN, type ErrorField } from '../lib/auth'
import { ThemeScope } from '../components/ui'
import { Field, FormAlert, PasswordField, Spinner } from '../components/AuthFields'

const HEADLINE = 'Latihan olimpiade matematika untuk anak SD, kelas 1 sampai 6.'

const BENEFITS = [
  { icon: BookOpen, color: 'var(--sky)', text: 'Pelajaran singkat dengan contoh berpandu' },
  { icon: Repeat, color: 'var(--violet)', text: 'Soal yang salah muncul lagi di waktu yang tepat' },
  { icon: Users, color: 'var(--teal)', text: 'Satu akun untuk semua anak di keluarga' },
]

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div aria-hidden className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-star font-jp text-2xl font-bold text-ink">
        数
      </div>
      <span className="font-fredoka text-[28px] font-semibold text-white">Suugaku</span>
    </div>
  )
}

/** Split layout on ≥768px; on phones the brand panel shrinks to a header with logo + headline. */
function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <ThemeScope stage="sd-awal">
      <div className="flex min-h-dvh flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col gap-5 bg-ink px-6 pb-7 pt-6 md:sticky md:top-0 md:h-dvh md:w-[clamp(320px,42vw,500px)] md:justify-between md:gap-0 md:p-10 lg:p-14">
          <BrandMark />
          <div className="flex w-full flex-col gap-7">
            <p className="m-0 font-fredoka text-[24px] font-semibold leading-[1.2] text-white md:text-[30px] lg:text-[38px] lg:leading-[44px]">{HEADLINE}</p>
            <ul className="m-0 hidden list-none flex-col gap-4 p-0 md:flex">
              {BENEFITS.map(({ icon: Icon, color, text }) => (
                <li key={text} className="flex items-center gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#2B3556]">
                    <Icon aria-hidden className="h-5 w-5" style={{ color }} />
                  </span>
                  <span className="flex-1 font-andika text-lg text-[#D5DBEC]">{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="m-0 hidden font-andika text-sm text-[#8C96B5] md:block">Tanpa iklan. Data anak hanya untuk keluargamu.</p>
        </aside>
        <main className="flex flex-1 items-start justify-center px-5 py-8 sm:px-8 md:items-center md:py-12">
          <div className="flex w-full max-w-[420px] flex-col gap-[22px]">{children}</div>
        </main>
      </div>
    </ThemeScope>
  )
}

function FormHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 font-andika text-sm font-bold uppercase tracking-[1.4px] text-ink-3">Akun orang tua</p>
      <h1 className="m-0 font-fredoka text-[30px] font-semibold leading-tight text-ink sm:text-[34px]">{title}</h1>
      <p className="m-0 font-andika text-[17px] text-ink-2">{sub}</p>
    </div>
  )
}

function SwitchLink({ q, to, label }: { q: string; to: string; label: string }) {
  return (
    <p className="m-0 flex flex-wrap justify-center gap-1.5 font-andika text-base text-ink-2">
      {q}
      <Link to={to} className="font-bold text-sky no-underline hover:underline">
        {label}
      </Link>
    </p>
  )
}

function SubmitButton({ busy, label, busyLabel }: { busy: boolean; label: string; busyLabel: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className="flex w-full items-center justify-center gap-2.5 rounded-[20px] bg-ink px-8 py-[18px] font-fredoka text-[22px] font-semibold text-white transition hover:brightness-125 disabled:opacity-70 disabled:hover:brightness-100"
    >
      {busy ? (
        <>
          <Spinner className="h-[22px] w-[22px]" /> {busyLabel}
        </>
      ) : (
        <>
          {label} <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
        </>
      )}
    </button>
  )
}

interface FieldErrors {
  email?: string | null
  password?: string | null
}

/** Shared state for the two forms: client checks + server error. */
function useAuthForm(forLogin: boolean) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [serverError, setServerError] = useState<{ code: string | null; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const validate = (): boolean => {
    const errs: FieldErrors = { email: checkEmail(email), password: checkPassword(password, { forLogin }) }
    setFieldErrors(errs)
    if (errs.email) emailRef.current?.focus()
    else if (errs.password) passwordRef.current?.focus()
    return !errs.email && !errs.password
  }

  const serverField: ErrorField = serverError ? authErrorField(serverError.code) : null
  return {
    email,
    password,
    busy,
    setBusy,
    serverError,
    setServerError,
    validate,
    emailProps: {
      ref: emailRef,
      value: email,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        setEmail(e.target.value)
        if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: null }))
        if (serverField === 'email') setServerError(null)
      },
      error: fieldErrors.email || serverField === 'email',
    },
    passwordProps: {
      ref: passwordRef,
      value: password,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        setPassword(e.target.value)
        if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: null }))
        if (serverField === 'password') setServerError(null)
      },
      error: fieldErrors.password || serverField === 'password',
    },
  }
}

export function LoginPage() {
  const { search } = useLocation()
  const { signedIn } = useAuth()
  const f = useAuthForm(true)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.busy || !f.validate()) return
    f.setBusy(true)
    f.setServerError(null)
    try {
      const { user } = await api.auth.login(f.email.trim(), f.password)
      signedIn(user) // GuestOnly then forwards to ?next or /profil
    } catch (err) {
      f.setServerError({ code: err instanceof ApiError ? err.code : null, message: authErrorMessage(err) })
      f.setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <FormHead title="Selamat datang kembali" sub="Masuk untuk melanjutkan petualangan anak-anak." />
      <form noValidate onSubmit={submit} className="flex flex-col gap-[22px]" aria-label="Masuk">
        {f.serverError && <FormAlert>{f.serverError.message}</FormAlert>}
        <Field label="Email" icon={Mail} type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="nama@contoh.id" {...f.emailProps} />
        <PasswordField label="Kata sandi" icon={Lock} name="password" autoComplete="current-password" {...f.passwordProps} />
        <SubmitButton busy={f.busy} label="Masuk" busyLabel="Masuk…" />
      </form>
      <SwitchLink q="Belum punya akun?" to={`/daftar${search}`} label="Daftar" />
      <p className="m-0 text-center font-andika text-sm text-ink-3">Lupa kata sandi? Hubungi pengelola server untuk mengatur ulang.</p>
    </AuthLayout>
  )
}

export function RegisterPage() {
  const { search } = useLocation()
  const { signedIn } = useAuth()
  const f = useAuthForm(false)
  const [open, setOpen] = useState<boolean | null>(null)

  useEffect(() => {
    let alive = true
    api.auth
      .config()
      .then((c) => alive && setOpen(c.registration_open))
      .catch(() => alive && setOpen(true)) // unknown: let the server decide on submit
    return () => {
      alive = false
    }
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.busy || !f.validate()) return
    f.setBusy(true)
    f.setServerError(null)
    try {
      const { user } = await api.auth.register(f.email.trim(), f.password)
      signedIn(user)
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null
      if (code === 'registration_closed') setOpen(false)
      f.setServerError({ code, message: authErrorMessage(err) })
      f.setBusy(false)
    }
  }

  if (open === false)
    return (
      <AuthLayout>
        <div className="flex flex-col items-start gap-5">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-star-tint">
            <DoorClosed aria-hidden className="h-7 w-7 text-star-ink" />
          </span>
          <FormHead title="Pendaftaran sedang ditutup" sub="Server ini belum menerima akun baru. Kalau keluargamu sudah punya akun, silakan masuk." />
          <Link
            to={`/masuk${search}`}
            className="flex w-full items-center justify-center gap-2.5 rounded-[20px] bg-ink px-8 py-[18px] font-fredoka text-[22px] font-semibold text-white no-underline transition hover:brightness-125"
          >
            Ke halaman masuk <ArrowRight aria-hidden className="h-[22px] w-[22px]" />
          </Link>
        </div>
      </AuthLayout>
    )

  return (
    <AuthLayout>
      <FormHead title="Buat akun keluarga" sub="Setelah itu, kamu bisa menambahkan profil untuk setiap anak." />
      <form noValidate onSubmit={submit} className="flex flex-col gap-[22px]" aria-label="Daftar">
        {f.serverError && <FormAlert>{f.serverError.message}</FormAlert>}
        <Field label="Email" icon={Mail} type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="nama@contoh.id" {...f.emailProps} />
        <PasswordField
          label="Kata sandi"
          icon={Lock}
          name="new-password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          help={`Minimal ${PASSWORD_MIN} karakter. Kalimat pendek lebih mudah diingat dan lebih aman.`}
          {...f.passwordProps}
        />
        <SubmitButton busy={f.busy} label="Buat akun" busyLabel="Membuat akun…" />
      </form>
      <SwitchLink q="Sudah punya akun?" to={`/masuk${search}`} label="Masuk" />
    </AuthLayout>
  )
}
