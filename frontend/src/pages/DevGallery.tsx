// Dev-only gallery (route /dev, not included in production builds):
// every visual kind plus sample problems for each answer type and theme.
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { Problem, Visual as V } from '../types'
import { Visual } from '../components/Visual'
import { ThemeScope } from '../components/ui'
import { ProblemSession } from '../components/problem/ProblemSession'
import type { Domain } from '../types'

const VISUALS: V[] = [
  { kind: 'emoji_row', items: ['🍎', '🍌', '🍎', '🍌', '❓'] },
  { kind: 'emoji_grid', rows: [['⭐', '⭐', '⭐'], ['🌙', '🌙', '']] },
  { kind: 'dots', groups: [2, 3, 5, 7] },
  { kind: 'ten_frame', filled: 13, total: 20 },
  { kind: 'number_line', from: 0, to: 10, marks: [3, 7], jumps: [[3, 5], [5, 7]] },
  { kind: 'base_ten', hundreds: 1, tens: 3, ones: 4 },
  { kind: 'balance', left: ['🍎', '🍎'], right: ['🍌'], tilt: 'left' },
  { kind: 'clock', hour: 3, minute: 30 },
  { kind: 'coins', items: [500, 200, 100, 1000, 2000, 5000] },
  { kind: 'table', header: ['Hari', 'Kue'], rows: [['Senin', '3'], ['Selasa', '$\\frac{1}{2}$']] },
  { kind: 'svg', svg: '<svg viewBox="0 0 200 160" fill="none" stroke="currentColor" stroke-width="3" onload="alert(1)"><script>alert(2)</script><polygon points="100,10 10,150 190,150"/></svg>' },
]

const DOMAINS: Domain[] = [{ id: 'bilangan', title: 'Teori Bilangan', color: 'teal', icon: '🔢', description: '' }]

const SAMPLES: Problem[] = [
  { id: 'dev-n', prompt: 'Tentukan sisa pembagian bilangan berikut oleh 7. $$2^{2026} + 3^{2026}$$ Tuliskan jawabanmu sebagai bilangan bulat dari 0 sampai 6.', answer: { type: 'number', value: 6 }, hints: ['Hitung $2^1, 2^2, 2^3 \\pmod 7$. Apakah sisanya berulang?', 'Siklus $2^n$ mod 7 panjangnya 3.', '$2026 = 3 \\cdot 675 + 1$.'], explanation: '$2^{2026} \\equiv 2$, $3^{2026} \\equiv 4$, jumlah $\\equiv 6$.', difficulty: 2, source: 'Terinspirasi OSN SMA' },
  { id: 'dev-f', prompt: 'Sederhanakan $\\frac{6}{8}$.', answer: { type: 'fraction', numerator: 3, denominator: 4 }, hints: ['Bagi dengan FPB.'], explanation: '$\\frac{6}{8} = \\frac{3}{4}$.', difficulty: 1 },
  { id: 'dev-t', prompt: 'Bangun dengan tiga sisi disebut ...', answer: { type: 'text', accept: ['segitiga'] }, hints: ['Tiga = tri.'], explanation: 'Segitiga.', difficulty: 1 },
  { id: 'dev-c5', prompt: 'Berapa banyak bilangan prima kurang dari 20?', answer: { type: 'choice', options: ['6', '7', '8', '9', '10'], correct: 2 }, hints: ['2, 3, 5, 7, ...'], explanation: '2, 3, 5, 7, 11, 13, 17, 19.', difficulty: 3, points: 5 },
  { id: 'dev-p', prompt: 'Buktikan bahwa untuk setiap bilangan bulat positif $n$, $$7 \\mid 3^{2n+1} + 2^{n+2}$$', answer: { type: 'proof', solution: ['Tulis $3^{2n+1} = 3 \\cdot 9^n$ dan $2^{n+2} = 4 \\cdot 2^n$.', 'Karena $9 \\equiv 2 \\pmod 7$, maka $3 \\cdot 9^n \\equiv 3 \\cdot 2^n$.', 'Jadi jumlahnya $\\equiv 7 \\cdot 2^n \\equiv 0 \\pmod 7$. ∎'], rubric: [{ points: 2, criterion: 'Menyederhanakan ke bentuk $9^n$ dan $2^n$' }, { points: 3, criterion: 'Menggunakan $9 \\equiv 2 \\pmod 7$ dengan benar' }, { points: 2, criterion: 'Menyimpulkan habis dibagi 7 dengan rapi' }] }, hints: [], difficulty: 3 },
]

export default function DevGallery() {
  const [params] = useSearchParams()
  const level = Number(params.get('level') ?? 10)
  const [mode, setMode] = useState<'visuals' | 'player'>(params.get('mode') === 'player' ? 'player' : 'visuals')
  if (mode === 'player')
    return (
      <ProblemSession
        problems={SAMPLES.map((p) => ({ problem: p, level, domain: 'bilangan', tags: ['OSN SMA'], points: p.points }))}
        source="practice"
        domains={DOMAINS}
        title="Latihan: Sisa Pembagian Pangkat"
        crumb={`Teori Bilangan · Level ${level} · Aritmetika Modular`}
        onExit={() => setMode('visuals')}
        onFinish={() => setMode('visuals')}
      />
    )
  return (
    <ThemeScope stage="sd-awal">
      <main className="grid grid-cols-1 gap-6 p-8 md:grid-cols-2">
        <button onClick={() => setMode('player')}>Player</button>
        {VISUALS.map((v) => (
          <div key={v.kind} className="flex flex-col gap-2">
            <code>{v.kind}</code>
            <Visual visual={v} />
          </div>
        ))}
      </main>
    </ThemeScope>
  )
}
