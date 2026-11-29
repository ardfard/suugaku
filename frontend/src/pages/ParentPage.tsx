import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ArrowLeft, KeyRound, Lock, Pencil, Plus, ShieldCheck, Trash2, Volume2 } from 'lucide-react'
import { api, isParentLocked } from '../api'
import type { Domain, Profile, Report } from '../types'
import { errorMessage, useAsync } from '../lib/useAsync'
import { domainSwatch } from '../lib/colors'
import { dayMonth, minutesLabel, pct, shortDay } from '../lib/format'
import { readAloudRemajaEnabled, setReadAloudRemaja } from '../lib/speech'
import { Avatar, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, IconButton, Loading, SkeletonBlock, ThemeScope } from '../components/ui'
import { SetPin, UnlockPin } from '../components/PinGate'
import { PinPad } from '../components/PinPad'
import { ProfileForm } from '../components/ProfileForm'
import { MathText } from '../components/MathText'
import { AccountSettings } from '../components/AccountSettings'

export function ParentPage() {
  const navigate = useNavigate()
  const status = useAsync(() => api.parentStatus(), [])

  const back = () => navigate(-1)

  let body
  if (status.loading) body = <Loading />
  else if (status.error || !status.data) body = <ErrorState message={errorMessage(status.error)} onRetry={status.reload} />
  else if (!status.data.unlocked)
    body = (
      <GateCard title="Area orang tua" text="Masukkan PIN untuk melihat laporan dan mengatur profil.">
        <UnlockPin onUnlocked={status.reload} />
      </GateCard>
    )
  else body = <Dashboard pinSet={status.data.pin_set} onLocked={status.reload} onBack={back} />

  return (
    <ThemeScope stage="sma">
      {(!status.data || !status.data.unlocked) && (
        <header className="flex items-center gap-4 border-b border-line bg-surface px-4 py-4 sm:px-8">
          <IconButton label="Kembali" size={44} onClick={back}>
            <ArrowLeft aria-hidden className="h-5 w-5" />
          </IconButton>
          <h1 className="m-0 text-xl font-bold text-ink">Area Orang Tua</h1>
        </header>
      )}
      {body}
    </ThemeScope>
  )
}

function GateCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="flex min-h-[80dvh] items-center justify-center px-4 py-10">
      <div className="flex w-full max-w-[440px] flex-col items-center gap-6 rounded-card bg-surface p-8 text-center ring-line">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-tint">
          <ShieldCheck aria-hidden className="h-7 w-7 text-sky" />
        </span>
        <div className="flex flex-col gap-2">
          <h2 className="m-0 text-2xl font-bold text-ink">{title}</h2>
          <p className="m-0 text-base text-ink-2">{text}</p>
        </div>
        {children}
      </div>
    </main>
  )
}

type Tab = 'laporan' | 'profil' | 'pengaturan' | 'akun'

function Dashboard({ pinSet, onLocked, onBack }: { pinSet: boolean; onLocked: () => void; onBack: () => void }) {
  const [settingPin, setSettingPin] = useState(false)
  const profiles = useAsync(() => api.profiles(), [])
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('laporan')
  const list = profiles.data ?? []
  const current = list.find((p) => p.id === selected) ?? list[0]

  useEffect(() => {
    if (!selected && list[0]) setSelected(list[0].id)
  }, [list, selected])

  const lock = async () => {
    await api.lock().catch(() => undefined)
    onLocked()
  }

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-4 sm:gap-4 sm:px-8">
        <IconButton label="Kembali" size={44} onClick={onBack}>
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </IconButton>
        <h1 className="m-0 text-xl font-bold text-ink">Area Orang Tua</h1>
        <div className="flex-1" />
        {list.length > 0 && tab === 'laporan' && (
          <div role="tablist" aria-label="Pilih profil" className="order-last flex w-full gap-1 overflow-x-auto rounded-[10px] bg-surface-2 p-1 sm:order-none sm:w-auto">
            {list.map((p) => (
              <button
                key={p.id}
                role="tab"
                type="button"
                aria-selected={current?.id === p.id}
                onClick={() => setSelected(p.id)}
                className={`min-h-10 whitespace-nowrap rounded-[8px] px-3.5 text-sm font-semibold transition ${current?.id === p.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-2'}`}
              >
                <span aria-hidden>{p.avatar}</span> {p.name} · Kelas {p.grade}
              </button>
            ))}
          </div>
        )}
        {pinSet && (
        <button type="button" onClick={lock} className="flex min-h-10 items-center gap-1.5 rounded-[8px] bg-transparent px-3 text-sm font-semibold text-ink-2 ring-line hover:bg-surface-2">
          <Lock aria-hidden className="h-4 w-4" /> Kunci
        </button>
        )}
      </header>

      <nav role="tablist" aria-label="Bagian" className="flex gap-1 overflow-x-auto px-4 pt-5 sm:px-8">
        {(
          [
            ['laporan', 'Laporan'],
            ['profil', 'Kelola profil'],
            ['pengaturan', 'Pengaturan'],
            ['akun', 'Akun'],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition ${tab === t ? 'bg-ink text-white' : 'bg-transparent text-ink-2 hover:bg-surface-2'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="flex flex-col gap-6 p-4 sm:p-8">
        {!pinSet && (
          <div role="note" className="flex flex-wrap items-center gap-4 rounded-card bg-star-tint p-4 sm:p-5">
            <ShieldCheck aria-hidden className="h-6 w-6 shrink-0 text-star-ink" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-ink">PIN orang tua belum dibuat</span>
              <span className="text-sm text-ink-2">Tanpa PIN, siapa pun bisa membuka area ini dan mengubah profil. Buat PIN 4 angka sekarang.</span>
            </div>
            <Button size="sm" onClick={() => setSettingPin(true)}>
              <KeyRound aria-hidden className="h-4 w-4" /> Buat PIN
            </Button>
          </div>
        )}
        <Dialog open={settingPin} onClose={() => setSettingPin(false)} title="Buat PIN orang tua">
          <SetPin
            onDone={() => {
              setSettingPin(false)
              onLocked()
            }}
          />
        </Dialog>
        {profiles.error ? (
          <ErrorState full={false} message={errorMessage(profiles.error)} onRetry={profiles.reload} />
        ) : profiles.loading ? (
          <Loading full={false} />
        ) : tab === 'profil' ? (
          <ManageProfiles profiles={list} reload={profiles.reload} onLocked={onLocked} />
        ) : tab === 'pengaturan' ? (
          <Settings pinSet={pinSet} />
        ) : tab === 'akun' ? (
          <AccountSettings />
        ) : current ? (
          <ReportView key={current.id} profile={current} onLocked={onLocked} />
        ) : (
          <EmptyState icon="👋" title="Belum ada profil" message="Tambahkan profil anak di bagian Kelola profil." action={<Button size="md" onClick={() => setTab('profil')}>Kelola profil</Button>} />
        )}
      </main>
    </>
  )
}

// ------------------------------------------------------------------ report

function ReportView({ profile, onLocked }: { profile: Profile; onLocked: () => void }) {
  const report = useAsync(() => api.report(profile.id), [profile.id])
  const curriculum = useAsync(() => api.curriculum().catch(() => null), [])

  useEffect(() => {
    if (report.error && isParentLocked(report.error)) onLocked()
  }, [report.error, onLocked])

  if (report.loading)
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-[120px]" />
          ))}
        </div>
        <SkeletonBlock className="h-[420px]" />
      </div>
    )
  if (report.error || !report.data) return <ErrorState full={false} message={errorMessage(report.error)} onRetry={report.reload} />
  const r: Report = report.data
  const domains = curriculum.data?.domains ?? fallbackDomains(r)
  const days = r.recent_days
  const activeDays = days.filter((d) => d.active).length
  const attempts = days.reduce((s, d) => s + d.attempts, 0)
  const correct = days.reduce((s, d) => s + d.correct, 0)
  const minutes = days.reduce((s, d) => s + d.duration_ms, 0)

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Ringkasan 14 hari">
        <Kpi label="Hari aktif (14 hari)" value={String(activeDays)} note={activeDays >= 10 ? 'rutin sekali' : activeDays >= 5 ? 'cukup teratur' : 'ayo ajak belajar sedikit tiap hari'} tone={activeDays >= 5 ? 'success' : 'warn'} />
        <Kpi label="Soal dikerjakan (14 hari)" value={String(attempts)} note={attempts ? `${pct(correct / attempts)} benar di percobaan pertama` : 'belum ada soal'} />
        <Kpi label="Rentetan" value={`${r.streak ?? 0} hari`} note={`waktu belajar ${minutesLabel(minutes)}`} />
        <Kpi label="Bintang terkumpul" value={String(r.stars_total ?? 0)} note={`${r.lessons.length} pelajaran selesai`} />
      </section>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <SkillMap report={r} domains={domains} />
        <div className="flex flex-col gap-6 xl:w-[420px]">
          <WeakList report={r} domains={domains} />
          <ActivityBars report={r} />
        </div>
      </div>
    </div>
  )
}

function fallbackDomains(r: Report): Domain[] {
  const ids = [...new Set(r.skill_map.map((c) => c.domain))]
  return ids.map((id) => ({ id, title: id, color: 'sky', icon: '', description: '' }))
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: 'success' | 'warn' }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-card bg-surface p-5 ring-line">
      <span className="text-[13px] font-semibold text-ink-2">{label}</span>
      <span className="text-[30px] font-bold text-ink">{value}</span>
      <span className="text-[13px]" style={{ color: tone === 'success' ? 'var(--success)' : tone === 'warn' ? 'var(--warn)' : 'var(--ink-2)' }}>
        {note}
      </span>
    </div>
  )
}

function SkillMap({ report, domains }: { report: Report; domains: Domain[] }) {
  const levels = Array.from({ length: 12 }, (_, i) => i + 1)
  const opacityFor = (m: number) => (m <= 0 ? 0 : m < 0.25 ? 0.15 : m < 0.5 ? 0.35 : m < 0.75 ? 0.6 : m < 1 ? 0.85 : 1)
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-3.5 rounded-card bg-surface p-6 ring-line" aria-labelledby="skillmap">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="skillmap" className="m-0 text-lg font-bold text-ink">
            Peta keterampilan
          </h2>
          <p className="m-0 text-[13px] text-ink-2">Penguasaan per bidang dan level</p>
        </div>
        <div className="flex items-center gap-1 text-xs text-ink-2" aria-hidden>
          0%
          {[0.15, 0.35, 0.6, 0.85, 1].map((o) => (
            <span key={o} className="h-3 w-[18px] rounded-[3px]" style={{ background: 'var(--sky)', opacity: o }} />
          ))}
          100%
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-[6px]" aria-describedby="skillmap-note">
          <thead>
            <tr>
              <th className="w-[150px]" />
              {levels.map((l) => (
                <th key={l} scope="col" className="text-xs font-semibold text-ink-3">
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {domains.map((d) => {
              const sw = domainSwatch(domains, d.id)
              return (
                <tr key={d.id}>
                  <th scope="row" className="whitespace-nowrap text-left text-sm font-medium text-ink">
                    <span aria-hidden className="mr-2.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: sw.main }} />
                    {d.title}
                  </th>
                  {levels.map((l) => {
                    const cell = report.skill_map.find((c) => c.domain === d.id && c.level === l)
                    if (!cell) return <td key={l} aria-label="belum tersedia" className="h-10 rounded-[6px] bg-surface-2" style={{ boxShadow: 'inset 0 0 0 1px var(--line)' }} />
                    const o = opacityFor(cell.mastery)
                    const label = `${d.title} level ${l}: penguasaan ${pct(cell.mastery)}, ${cell.attempts} soal${cell.accuracy != null ? `, ${pct(cell.accuracy)} benar` : ''}`
                    return (
                      <td key={l} title={label} aria-label={label} className="relative h-10 overflow-hidden rounded-[6px]" style={{ background: sw.tint, boxShadow: `inset 0 0 0 1px ${o > 0 ? sw.main : 'var(--line)'}` }}>
                        <span aria-hidden className="absolute inset-0" style={{ background: sw.main, opacity: o }} />
                        {cell.attempts > 0 && (
                          <span aria-hidden className="relative block text-center text-[11px] font-bold" style={{ color: o >= 0.6 ? '#fff' : sw.text }}>
                            {Math.round(cell.mastery * 100)}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p id="skillmap-note" className="m-0 text-xs text-ink-3">
        Sel abu-abu = konten belum tersedia. Sel berwarna muda = sudah ada konten tetapi belum dikuasai. Angka = persen penguasaan.
      </p>
    </section>
  )
}

function WeakList({ report, domains }: { report: Report; domains: Domain[] }) {
  const items = report.weak_problems.slice(0, 6)
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="weak">
      <h2 id="weak" className="m-0 text-lg font-bold text-ink">
        Perlu perhatian
      </h2>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Belum ada soal yang sering salah. Bagus!</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((w) => {
            const sw = domainSwatch(domains, w.domain)
            const dt = domains.find((d) => d.id === w.domain)?.title ?? w.domain
            return (
              <li key={w.problem_id} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
                <span aria-hidden className="w-[3px] self-stretch rounded-full" style={{ background: sw.main }} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <MathText className="line-clamp-2 text-[15px] font-medium text-ink" text={w.prompt} />
                  <span className="text-xs text-ink-3">
                    {[dt, w.level ? `L${w.level}` : null, w.lesson_title].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <span className="shrink-0 text-xs font-semibold text-warn">{w.misses}× salah</span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ActivityBars({ report }: { report: Report }) {
  const days = report.recent_days
  const useMinutes = days.some((d) => d.duration_ms > 0)
  const val = (d: (typeof days)[number]) => (useMinutes ? d.duration_ms / 60000 : d.attempts)
  const max = Math.max(1, ...days.map(val))
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="activity">
      <h2 id="activity" className="m-0 text-lg font-bold text-ink">
        Aktivitas 14 hari
      </h2>
      <div className="flex h-[150px] items-end gap-1.5" role="list" aria-label={useMinutes ? 'Menit belajar per hari' : 'Soal per hari'}>
        {days.map((d) => {
          const v = val(d)
          const h = v > 0 ? Math.max(8, (v / max) * 140) : 4
          const label = `${dayMonth(d.day)}: ${useMinutes ? minutesLabel(d.duration_ms) : `${d.attempts} soal`}`
          return (
            <div key={d.day} role="listitem" aria-label={label} title={label} className="flex flex-1 flex-col items-center justify-end gap-1">
              <span className="w-full rounded-[4px]" style={{ height: h, background: v > 0 ? 'var(--sky)' : 'var(--surface-2)' }} />
            </div>
          )
        })}
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {days.map((d) => (
          <span key={d.day} className="flex-1 text-center text-[10px] text-ink-3">
            {shortDay(d.day).slice(0, 1)}
          </span>
        ))}
      </div>
      <p className="m-0 text-xs text-ink-3">{useMinutes ? 'Menit belajar per hari' : 'Jumlah soal per hari'}</p>
    </section>
  )
}

// ------------------------------------------------------------------ manage profiles

function ManageProfiles({ profiles, reload, onLocked }: { profiles: Profile[]; reload: () => void; onLocked: () => void }) {
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handle = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      setEditing(null)
      setDeleting(null)
      reload()
    } catch (e) {
      if (isParentLocked(e)) onLocked()
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex max-w-[760px] flex-col gap-4" aria-label="Kelola profil">
      {profiles.length === 0 && <p className="m-0 text-ink-2">Belum ada profil.</p>}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {profiles.map((p) => (
          <li key={p.id} className="flex items-center gap-4 rounded-card bg-surface p-4 ring-line">
            <Avatar emoji={p.avatar} size={52} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-ink">{p.name}</span>
              <span className="text-sm text-ink-2">Kelas {p.grade}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setEditing(p)} aria-label={`Ubah ${p.name}`}>
              <Pencil aria-hidden className="h-4 w-4" /> Ubah
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleting(p)} aria-label={`Hapus ${p.name}`} className="text-warn-ink">
              <Trash2 aria-hidden className="h-4 w-4" /> Hapus
            </Button>
          </li>
        ))}
      </ul>
      <div>
        <Button size="md" onClick={() => setEditing('new')}>
          <Plus aria-hidden className="h-5 w-5" /> Tambah profil
        </Button>
      </div>
      {error && !editing && (
        <p role="alert" className="m-0 rounded-card bg-warn-tint px-4 py-3 text-warn-ink">
          {error}
        </p>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Profil baru' : 'Ubah profil'}>
        {editing && (
          <ProfileForm
            initial={editing === 'new' ? undefined : editing}
            submitLabel={editing === 'new' ? 'Buat profil' : 'Simpan'}
            busy={busy}
            error={error}
            onCancel={() => setEditing(null)}
            onSubmit={(input) => handle(() => (editing === 'new' ? api.createProfile(input) : api.updateProfile(editing.id, input)))}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Hapus profil ${deleting?.name ?? ''}?`}
        message="Semua kemajuan, bintang, dan riwayat jawaban profil ini akan terhapus dan tidak bisa dikembalikan."
        confirmLabel={busy ? 'Menghapus…' : 'Ya, hapus'}
        tone="warn"
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && handle(() => api.deleteProfile(deleting.id))}
      />
    </section>
  )
}

// ------------------------------------------------------------------ settings

function Settings({ pinSet }: { pinSet: boolean }) {
  const [readAloud, setReadAloud] = useState(readAloudRemajaEnabled())
  const [changing, setChanging] = useState<'closed' | 'current' | 'new'>('closed')
  const [currentPin, setCurrentPin] = useState('')
  const [done, setDone] = useState(false)

  return (
    <section className="flex max-w-[760px] flex-col gap-4" aria-label="Pengaturan">
      <div className="flex items-center gap-4 rounded-card bg-surface p-5 ring-line">
        <Volume2 aria-hidden className="h-6 w-6 shrink-0 text-sky" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-ink">Tombol bacakan untuk SMP/SMA</span>
          <span className="text-sm text-ink-2">Di SD tombol bacakan selalu tampil (jika perangkat punya suara bahasa Indonesia). Pengaturan ini hanya untuk perangkat ini.</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={readAloud}
          aria-label="Tampilkan tombol bacakan untuk SMP dan SMA"
          onClick={() => {
            setReadAloudRemaja(!readAloud)
            setReadAloud(!readAloud)
          }}
          className="relative h-8 w-14 shrink-0 rounded-full transition"
          style={{ background: readAloud ? 'var(--success)' : 'var(--line)' }}
        >
          <span className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all" style={{ left: readAloud ? 28 : 4 }} />
        </button>
      </div>
      {pinSet && (
      <div className="flex items-center gap-4 rounded-card bg-surface p-5 ring-line">
        <KeyRound aria-hidden className="h-6 w-6 shrink-0 text-ink-2" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-ink">PIN orang tua</span>
          <span className="text-sm text-ink-2">{done ? 'PIN berhasil diganti.' : 'Ganti PIN 4 angka untuk area ini.'}</span>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setChanging('current')}>
          Ganti PIN
        </Button>
      </div>
      )}
      <Dialog open={changing !== 'closed'} onClose={() => setChanging('closed')} title="Ganti PIN">
        {changing === 'current' ? (
          <PinPad
            label="Masukkan PIN lama"
            onComplete={(pin) => {
              setCurrentPin(pin)
              setChanging('new')
            }}
          />
        ) : changing === 'new' ? (
          <SetPin
            currentPin={currentPin}
            onDone={() => {
              setChanging('closed')
              setDone(true)
            }}
          />
        ) : null}
      </Dialog>
      <p className="m-0 text-xs text-ink-3">Kunci area orang tua setelah selesai supaya anak tidak bisa mengubah profil.</p>
    </section>
  )
}
