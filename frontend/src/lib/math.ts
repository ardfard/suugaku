// Split content text into plain and KaTeX segments: $$...$$ (display) and $...$ (inline).
// "\$" is a literal dollar sign.

export type Segment = { kind: 'text'; value: string } | { kind: 'math'; value: string; display: boolean }

export function splitMath(input: string): Segment[] {
  const out: Segment[] = []
  let buf = ''
  let i = 0
  const pushText = () => {
    if (buf) out.push({ kind: 'text', value: buf })
    buf = ''
  }
  while (i < input.length) {
    const ch = input[i]
    if (ch === '\\' && input[i + 1] === '$') {
      buf += '$'
      i += 2
      continue
    }
    if (ch === '$') {
      const display = input[i + 1] === '$'
      const open = display ? 2 : 1
      const close = display ? '$$' : '$'
      let j = i + open
      let end = -1
      while (j < input.length) {
        if (input[j] === '\\') {
          j += 2
          continue
        }
        if (input.startsWith(close, j)) {
          end = j
          break
        }
        j++
      }
      const body = end >= 0 ? input.slice(i + open, end) : ''
      if (end >= 0 && body.trim()) {
        pushText()
        out.push({ kind: 'math', value: body.trim(), display })
        i = end + close.length
        continue
      }
    }
    buf += ch
    i++
  }
  pushText()
  return out
}

const EMOJI_WORDS: Record<string, string> = {
  '🍎': 'apel',
  '🍌': 'pisang',
  '🐱': 'kucing',
  '🌙': 'bulan',
  '🔴': 'lingkaran merah',
  '⭐': 'bintang',
  '🐶': 'anjing',
  '🔵': 'lingkaran biru',
  '🔺': 'segitiga merah',
  '🍐': 'pir',
  '📦': 'kotak',
  '🐭': 'tikus',
  '🍊': 'jeruk',
  '🍍': 'nanas',
  '🍩': 'donat',
  '🟢': 'lingkaran hijau',
  '🟦': 'kotak biru',
  '⬛': 'kotak hitam',
  '⬜': 'kotak putih',
  '🟨': 'kotak kuning',
  '🍉': 'semangka',
  '🍇': 'anggur',
  '🐰': 'kelinci',
  '🍓': 'stroberi',
  '🐔': 'ayam',
  '🐻': 'beruang',
  '🐤': 'anak ayam',
  '🐣': 'anak ayam',
  '🐞': 'kepik',
  '🥕': 'wortel',
  '🍒': 'ceri',
  '🟡': 'lingkaran kuning',
  '⚽': 'bola',
  '🍋': 'lemon',
  '🍪': 'kue',
  '🌻': 'bunga matahari',
  '🌷': 'tulip',
  '🌹': 'mawar',
  '🌞': 'matahari',
  '☀': 'matahari',
  '🌧': 'hujan',
  '🐠': 'ikan',
  '🐟': 'ikan',
  '🍬': 'permen',
  '🍫': 'cokelat',
  '🐘': 'gajah',
  '🎈': 'balon',
  '🧀': 'keju',
  '🐐': 'kambing',
  '🌸': 'bunga',
  '🌼': 'bunga',
  '⚪': 'lingkaran putih',
  '🏀': 'bola basket',
  '🍆': 'terong',
  '🎾': 'bola tenis',
  '⛅': 'berawan',
  '🥫': 'kaleng',
  '🧱': 'bata',
  '🐵': 'monyet',
  '🐸': 'katak',
  '🟣': 'lingkaran ungu',
  '✓': 'benar',
  '✗': 'salah',
}

const METRIC_UNITS: Record<string, string> = {
  km: 'kilometer',
  dm: 'desimeter',
  cm: 'sentimeter',
  mm: 'milimeter',
  m: 'meter',
  kg: 'kilogram',
  g: 'gram',
  ml: 'mililiter',
  l: 'liter',
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const EMOJI_RE = new RegExp(
  `(${Object.keys(EMOJI_WORDS)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join('|')})\uFE0F?`,
  'gu',
)

/** Plain text for read-aloud: math delimiters removed, TeX, math symbols, clocks, currency, units, and emojis made speakable in Indonesian. */
export function speakable(input: string): string {
  return splitMath(input)
    .map((s) =>
      s.kind === 'text'
        ? s.value
        : s.value
            .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, ' $1 per $2 ')
            .replace(/(?<=[\d\w\)])\s*-\s*(?=[\d\w\(])/g, ' kurang ')
            .replace(/\\times(?![a-zA-Z])|\\cdot(?![a-zA-Z])/g, ' kali ')
            .replace(/\\div(?![a-zA-Z])/g, ' bagi ')
            .replace(/\\leq?(?![a-zA-Z])/g, ' kurang dari atau sama dengan ')
            .replace(/\\geq?(?![a-zA-Z])/g, ' lebih dari atau sama dengan ')
            .replace(/\\neq?(?![a-zA-Z])/g, ' tidak sama dengan ')
            .replace(/\\approx(?![a-zA-Z])/g, ' kira-kira sama dengan ')
            .replace(/\\%/g, ' persen ')
            .replace(/\^\{?([^}\s]+)\}?/g, ' pangkat $1 ')
            .replace(/</g, ' kurang dari ')
            .replace(/>/g, ' lebih dari ')
            .replace(/[{}\\]/g, ' '),
    )
    .join('')
    .replace(/(?<![\d.,])([01]?\d|2[0-3])[.:]([0-5]\d)(?![\d]|[.,]\d)/g, (_, h: string, m: string) =>
      m === '00' ? ` ${Number(h)} tepat ` : ` ${Number(h)} lewat ${Number(m)} `,
    )
    .replace(/Rp\s?(\d{1,3}(?:\.\d{3})*(?:,\d+)?)/g, ' $1 rupiah ')
    .replace(/(?<![a-zA-Z])km\/jam\b/gi, ' kilometer per jam ')
    .replace(/(?<![a-zA-Z])m\/detik\b/gi, ' meter per detik ')
    .replace(/(?<![\d/.,])(\d+)\/(\d+)(?![\d/])/g, ' $1 per $2 ')
    .replace(/\((\d+),(\d+)\)/g, '($1 dan $2)')
    .replace(/(?<=\d)\s*–\s*(?=\d)/g, ' sampai ')
    .replace(/(?<=[\d°\)□△])\s+:\s+(?=[\d\(□△])/g, ' bagi ')
    .replace(/(?<=[\d°\)□△])\s+-\s+(?=[\d\(□△])/g, ' kurang ')
    .replace(/(^|[\s(,:;])−(?=\d)/g, '$1minus ')
    .replace(/−/g, ' kurang ')
    .replace(/×/g, ' kali ')
    .replace(/÷/g, ' bagi ')
    .replace(/\+/g, ' tambah ')
    .replace(/=/g, ' sama dengan ')
    .replace(/→/g, ' menjadi ')
    .replace(/≤/g, ' kurang dari atau sama dengan ')
    .replace(/≥/g, ' lebih dari atau sama dengan ')
    .replace(/(?<![a-zA-Z/])<(?![a-zA-Z/])/g, ' kurang dari ')
    .replace(/(?<![a-zA-Z/])>(?![a-zA-Z/])/g, ' lebih dari ')
    .replace(/(?<![a-zA-Z])km²/gi, ' kilometer persegi ')
    .replace(/(?<![a-zA-Z])dm²/gi, ' desimeter persegi ')
    .replace(/(?<![a-zA-Z])cm²/gi, ' sentimeter persegi ')
    .replace(/(?<![a-zA-Z])mm²/gi, ' milimeter persegi ')
    .replace(/(?<![a-zA-Z])m²/gi, ' meter persegi ')
    .replace(/(?<![a-zA-Z])dm³/gi, ' desimeter kubik ')
    .replace(/(?<![a-zA-Z])cm³/gi, ' sentimeter kubik ')
    .replace(/(?<![a-zA-Z])mm³/gi, ' milimeter kubik ')
    .replace(/(?<![a-zA-Z])m³/gi, ' meter kubik ')
    .replace(/²/g, ' kuadrat ')
    .replace(/³/g, ' pangkat 3 ')
    .replace(/(?<![a-zA-Z])(km|dm|cm|mm|kg|ml)\b/gi, (_, u: string) => ` ${METRIC_UNITS[u.toLowerCase()]} `)
    .replace(/(?<=\d)\s+(m|g|l)\b/gi, (_, u: string) => ` ${METRIC_UNITS[u.toLowerCase()]}`)
    .replace(/°/g, ' derajat ')
    .replace(/□/g, ' kotak ')
    .replace(/△/g, ' segitiga ')
    .replace(/❓\uFE0F?|\?{2,}/g, ' ... ')
    .replace(EMOJI_RE, (_, emoji: string) => ` ${EMOJI_WORDS[emoji]} `)
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+([,?!]|\.(?!\.))/g, '$1')
    .replace(/\.{4,}/g, '...')
    .trim()
}
