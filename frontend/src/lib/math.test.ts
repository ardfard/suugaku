import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { splitMath, speakable } from './math'

describe('splitMath', () => {
  test('inline and display math', () => {
    expect(splitMath('Hitung $2^{10}$ lalu $$a+b$$.')).toEqual([
      { kind: 'text', value: 'Hitung ' },
      { kind: 'math', value: '2^{10}', display: false },
      { kind: 'text', value: ' lalu ' },
      { kind: 'math', value: 'a+b', display: true },
      { kind: 'text', value: '.' },
    ])
  })
  test('escaped and unmatched dollars stay text', () => {
    expect(splitMath('Harga \\$5 dan $ tanpa tutup')).toEqual([{ kind: 'text', value: 'Harga $5 dan $ tanpa tutup' }])
  })
  test('speakable strips TeX', () => {
    expect(speakable('Berapa $\\frac{1}{2}$?')).toBe('Berapa 1 per 2?')
  })
})

describe('speakable', () => {
  test('normalizes TeX operators and commands including fraction subtraction', () => {
    expect(speakable('Hitung $3 \\times 4$ dan $5 \\cdot 2$')).toBe('Hitung 3 kali 4 dan 5 kali 2')
    expect(speakable('Hasil $12 \\div 3$')).toBe('Hasil 12 bagi 3')
    expect(speakable('$x \\le 5$ dan $y \\leq 10$')).toBe('x kurang dari atau sama dengan 5 dan y kurang dari atau sama dengan 10')
    expect(speakable('$x \\ge 2$ dan $y \\geq 8$')).toBe('x lebih dari atau sama dengan 2 dan y lebih dari atau sama dengan 8')
    expect(speakable('$x \\ne 0$ dan $a \\neq b$')).toBe('x tidak sama dengan 0 dan a tidak sama dengan b')
    expect(speakable('$\\pi \\approx 3,14$')).toBe('pi kira-kira sama dengan 3,14')
    expect(speakable('Diskon $25\\%$')).toBe('Diskon 25 persen')
    expect(speakable('Hitung $2^{10}$ dan $3^2$')).toBe('Hitung 2 pangkat 10 dan 3 pangkat 2')
    expect(speakable('Hitung $a - b$, $2^{-3}$, dan $-5$')).toBe('Hitung a kurang b, 2 pangkat -3, dan -5')
    expect(speakable('$\\frac{1}{2}-\\frac{1}{4}$')).toBe('1 per 2 kurang 1 per 4')
  })

  test('normalizes dot-format and colon-format clock times', () => {
    expect(speakable('Ini pukul 3.00.')).toBe('Ini pukul 3 tepat.')
    expect(speakable('Jadi pukul 7.30, atau setengah delapan.')).toBe('Jadi pukul 7 lewat 30, atau setengah delapan.')
    expect(speakable('04.00')).toBe('4 tepat')
    expect(speakable('14.00')).toBe('14 tepat')
    expect(speakable('7.40 + 20 menit = 8.00. Lalu + 15 menit = 8.15.')).toBe(
      '7 lewat 40 tambah 20 menit sama dengan 8 tepat. Lalu tambah 15 menit sama dengan 8 lewat 15.',
    )
    expect(speakable('Belajar pukul 08:30 sampai 14:00.')).toBe('Belajar pukul 8 lewat 30 sampai 14 tepat.')
  })

  test('normalizes Rupiah currency amounts', () => {
    expect(speakable('Rp100, Rp200, Rp500, dan Rp1.000')).toBe('100 rupiah, 200 rupiah, 500 rupiah, dan 1.000 rupiah')
    expect(speakable('Kembaliannya Rp300.')).toBe('Kembaliannya 300 rupiah.')
    expect(speakable('Harga Rp 2.500,50.')).toBe('Harga 2.500,50 rupiah.')
  })

  test('normalizes plain-text fractions and speed units', () => {
    expect(speakable('Satu bagian disebut setengah, ditulis 1/2.')).toBe('Satu bagian disebut setengah, ditulis 1 per 2.')
    expect(speakable('Jadi 3/4 (tiga perempat).')).toBe('Jadi 3 per 4 (tiga perempat).')
    expect(speakable('Jadi 1/4 < 1/3 < 1/2.')).toBe('Jadi 1 per 4 kurang dari 1 per 3 kurang dari 1 per 2.')
    expect(speakable('Kecepatan 60 km/jam sama dengan 20 m/detik.')).toBe('Kecepatan 60 kilometer per jam sama dengan 20 meter per detik.')
  })

  test('normalizes plain-text arithmetic, unary minus, and comparison symbols', () => {
    expect(speakable('3 × 4 = 12')).toBe('3 kali 4 sama dengan 12')
    expect(speakable('12 ÷ 3 = 4')).toBe('12 bagi 3 sama dengan 4')
    expect(speakable('7 + 5 = 12')).toBe('7 tambah 5 sama dengan 12')
    expect(speakable('180° − 45° − 65° = 70°.')).toBe('180 derajat kurang 45 derajat kurang 65 derajat sama dengan 70 derajat.')
    expect(speakable('Kurangnya −1, −2, −3. Berikutnya −4.')).toBe('Kurangnya minus 1, minus 2, minus 3. Berikutnya minus 4.')
    expect(speakable('12 - 4 - 2 = 6')).toBe('12 kurang 4 kurang 2 sama dengan 6')
    expect(speakable('Sudut < 90° dan 5 > 3')).toBe('Sudut kurang dari 90 derajat dan 5 lebih dari 3')
    expect(speakable('x ≤ 4 dan y ≥ 2')).toBe('x kurang dari atau sama dengan 4 dan y lebih dari atau sama dengan 2')
    expect(speakable('A: >. B: <.')).toBe('A: lebih dari. B: kurang dari.')
    expect(speakable('2 → 4 → 6')).toBe('2 menjadi 4 menjadi 6')
    expect(speakable('Ratusan: 1–9.')).toBe('Ratusan: 1 sampai 9.')
    expect(speakable('Pasangan berjumlah 7: (1,6), (2,5).')).toBe('Pasangan berjumlah 7: (1 dan 6), (2 dan 5).')
  })

  test('normalizes division colon only between math operands with surrounding spaces', () => {
    expect(speakable('180° : 3 = 60°')).toBe('180 derajat bagi 3 sama dengan 60 derajat')
    expect(speakable('12 : 4 = 3')).toBe('12 bagi 4 sama dengan 3')
    expect(speakable('(180° − 40°) : 2 = 70°.')).toBe('(180 derajat kurang 40 derajat) bagi 2 sama dengan 70 derajat.')
    expect(speakable('□ : 3 = 4')).toBe('kotak bagi 3 sama dengan 4')
    expect(speakable('24 : 4 : 2 = 3')).toBe('24 bagi 4 bagi 2 sama dengan 3')
  })

  test('preserves prose colons, hyphenated Indonesian words, and negative numbers', () => {
    expect(speakable('Faktor 12: 1, 2, 3, 4, 6, 12')).toBe('Faktor 12: 1, 2, 3, 4, 6, 12')
    expect(speakable('Jawabannya: 5')).toBe('Jawabannya: 5')
    expect(speakable('A: apel')).toBe('A: apel')
    expect(speakable('Segitiga siku-siku sama-sama punya dua-duanya.')).toBe('Segitiga siku-siku sama-sama punya dua-duanya.')
    expect(speakable('Suhu -5° di pagi hari.')).toBe('Suhu -5 derajat di pagi hari.')
  })

  test('normalizes area, volume, metric units, and standalone powers', () => {
    expect(speakable('Luas 64 cm², 10 m², 3 dm², 4 mm², dan 2 km².')).toBe(
      'Luas 64 sentimeter persegi, 10 meter persegi, 3 desimeter persegi, 4 milimeter persegi, dan 2 kilometer persegi.',
    )
    expect(speakable('Volume 240 cm³, 2 dm³, 8 mm³, dan 5 m³.')).toBe(
      'Volume 240 sentimeter kubik, 2 desimeter kubik, 8 milimeter kubik, dan 5 meter kubik.',
    )
    expect(speakable('1 m − 35 cm = 65 cm, berat 2 kg dan 500 g, isi 250 ml dan 2 l.')).toBe(
      '1 meter kurang 35 sentimeter sama dengan 65 sentimeter, berat 2 kilogram dan 500 gram, isi 250 mililiter dan 2 liter.',
    )
    expect(speakable('3² + 2³ = 17')).toBe('3 kuadrat tambah 2 pangkat 3 sama dengan 17')
  })

  test('normalizes geometric placeholders, blanks, and collapses 4+ dots', () => {
    expect(speakable('□ + △ = 10')).toBe('kotak tambah segitiga sama dengan 10')
    expect(speakable('3 + 4 = ❓')).toBe('3 tambah 4 sama dengan ...')
    expect(speakable('3 + 4 = ??')).toBe('3 tambah 4 sama dengan ...')
    expect(speakable('1, 2, dan ❓.')).toBe('1, 2, dan ...')
  })

  test('normalizes emojis with spacing and optional variation selector', () => {
    expect(speakable('🍎🍌🍎')).toBe('apel pisang apel')
    expect(speakable('Cuaca ☀️ atau 🌧️ atau ⛅️')).toBe('Cuaca matahari atau hujan atau berawan')
    expect(speakable('🔴🔵🟢🟡⚪🟣')).toBe('lingkaran merah lingkaran biru lingkaran hijau lingkaran kuning lingkaran putih lingkaran ungu')
    expect(speakable('🐱🐶🐭🐰🐔🐻🐤🐣🐞🐘🐐🐵🐸🐠🐟')).toBe(
      'kucing anjing tikus kelinci ayam beruang anak ayam anak ayam kepik gajah kambing monyet katak ikan ikan',
    )
    expect(speakable('🍐🍊🍍🍩🍉🍇🍓🥕🍒🍋🍪🍬🍫🧀🍆')).toBe(
      'pir jeruk nanas donat semangka anggur stroberi wortel ceri lemon kue permen cokelat keju terong',
    )
    expect(speakable('🌙⭐🔺📦🟦⬛⬜🟨⚽🌻🌷🌹🌞🎈🌸🌼🏀🎾🥫🧱')).toBe(
      'bulan bintang segitiga merah kotak kotak biru kotak hitam kotak putih kotak kuning bola bunga matahari tulip mawar matahari balon bunga bunga bola basket bola tenis kaleng bata',
    )
    expect(speakable('✓ dan ✗')).toBe('benar dan salah')
  })

  test('cleans up extra whitespace and spaces before punctuation', () => {
    expect(speakable('Berapa  180° ?  Jawabannya:  64 cm² , hebat !')).toBe('Berapa 180 derajat? Jawabannya: 64 sentimeter persegi, hebat!')
  })

  test('corpus regression: all readable fields in content/ normalize cleanly', () => {
    const contentRoot = resolve(import.meta.dir, '../../../content')
    const dirs = [join(contentRoot, 'lessons'), join(contentRoot, 'challenges')].filter((d) => existsSync(d))
    if (dirs.length === 0) return

    const badEmoji = /\p{Extended_Pictographic}/u
    const badSymbol = /[\/=+×÷−<>²³°□△❓]/
    const badRupiah = /Rp\d/
    const badClock = /(?<![\d.,])([01]?\d|2[0-3])[.:]([0-5]\d)(?![\d]|[.,]\d)/

    const failures: string[] = []
    let checked = 0

    const inspect = (raw: string, loc: string) => {
      checked += 1
      const out = speakable(raw)
      if (badEmoji.test(out)) failures.push(`${loc} [emoji]: ${out}`)
      if (badSymbol.test(out)) failures.push(`${loc} [symbol]: ${out}`)
      if (badRupiah.test(out)) failures.push(`${loc} [rupiah]: ${out}`)
      if (badClock.test(out)) failures.push(`${loc} [clock]: ${out}`)
    }

    const walk = (node: unknown, key: string, loc: string) => {
      if (node == null) return
      if (typeof node === 'string') {
        if (key === 'prompt' || key === 'explanation' || key === 'text' || key === 'problem') {
          inspect(node, loc)
        }
        return
      }
      if (Array.isArray(node)) {
        node.forEach((item, idx) => {
          if (typeof item === 'string' && (key === 'hints' || key === 'solution' || key === 'options')) {
            inspect(item, `${loc}[${idx}]`)
          } else {
            walk(item, key, `${loc}[${idx}]`)
          }
        })
        return
      }
      if (typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          walk(v, k, `${loc}.${k}`)
        }
      }
    }

    for (const dir of dirs) {
      for (const file of readdirSync(dir)) {
        if (!file.endsWith('.json')) continue
        const data = JSON.parse(readFileSync(join(dir, file), 'utf8'))
        walk(data, '', file)
      }
    }

    expect(checked).toBeGreaterThan(0)
    expect(failures).toEqual([])
  })
})
