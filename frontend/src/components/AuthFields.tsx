// Form pieces for the account screens (design/screens/12–14). The fonts follow
// the stage theme: Andika/Fredoka on Masuk/Daftar, Inter in the parent area.
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, type LucideIcon } from 'lucide-react'

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  label: string
  icon: LucideIcon
  /** Client-side message under the field, or `true` to only outline it (server error shown elsewhere). */
  error?: string | boolean | null
  help?: ReactNode
  trailing?: ReactNode
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, icon: Icon, error, help, trailing, id, ...input },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  const msgId = `${inputId}-msg`
  const helpId = `${inputId}-help`
  const hasError = !!error
  const describedBy = [typeof error === 'string' ? msgId : null, help ? helpId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={inputId} className="font-body text-base font-bold text-ink">
        {label}
      </label>
      <div
        className={`flex h-14 w-full items-center gap-2.5 rounded-[12px] bg-surface px-4 transition-shadow [[data-stage=remaja]_&]:rounded-[8px] ${
          hasError
            ? 'shadow-[inset_0_0_0_2px_var(--warn)] focus-within:shadow-[inset_0_0_0_3px_var(--warn)]'
            : 'shadow-[inset_0_0_0_2px_var(--line)] focus-within:shadow-[inset_0_0_0_2px_var(--ink)]'
        }`}
      >
        <Icon aria-hidden className="h-5 w-5 shrink-0 text-ink-3" />
        <input
          ref={ref}
          id={inputId}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className="field-input h-full min-w-0 flex-1 border-0 bg-transparent p-0 font-body text-lg text-ink placeholder:text-ink-3"
          {...input}
        />
        {trailing}
      </div>
      {typeof error === 'string' && (
        <p id={msgId} className="m-0 font-body text-sm font-bold text-warn-ink">
          {error}
        </p>
      )}
      {help && (
        <p id={helpId} className="m-0 font-body text-sm text-ink-3">
          {help}
        </p>
      )}
    </div>
  )
})

/** Password input with a show/hide toggle. */
export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, 'type' | 'trailing'>>(function PasswordField(props, ref) {
  const [shown, setShown] = useState(false)
  return (
    <Field
      ref={ref}
      {...props}
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          aria-pressed={shown}
          title={shown ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-transparent text-ink-3 hover:bg-surface-2 hover:text-ink-2"
        >
          {shown ? <EyeOff aria-hidden className="h-5 w-5" /> : <Eye aria-hidden className="h-5 w-5" />}
        </button>
      }
    />
  )
})

/** Server error banner (warn tint) or success confirmation. */
export function FormAlert({ tone = 'warn', children }: { tone?: 'warn' | 'success'; children: ReactNode }) {
  const warn = tone === 'warn'
  const Icon = warn ? AlertCircle : CheckCircle2
  return (
    <div
      role={warn ? 'alert' : 'status'}
      className={`flex w-full items-center gap-3 rounded-[12px] p-3.5 font-body text-[15px] font-bold anim-fade [[data-stage=remaja]_&]:rounded-[8px] ${
        warn ? 'bg-warn-tint text-warn-ink' : 'bg-success-tint text-success-ink'
      }`}
    >
      <Icon aria-hidden className={`h-5 w-5 shrink-0 ${warn ? 'text-warn' : 'text-success'}`} />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  )
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 aria-hidden className={`animate-spin motion-reduce:animate-none ${className}`} />
}
