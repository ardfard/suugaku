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

/** Plain text for read-aloud: math delimiters removed, simple TeX made speakable. */
export function speakable(input: string): string {
  return splitMath(input)
    .map((s) =>
      s.kind === 'text'
        ? s.value
        : s.value
            .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 per $2')
            .replace(/\\times|\\cdot/g, ' kali ')
            .replace(/\\div/g, ' bagi ')
            .replace(/\\le(q)?/g, ' kurang dari atau sama dengan ')
            .replace(/\\ge(q)?/g, ' lebih dari atau sama dengan ')
            .replace(/\^\{?([^}\s]+)\}?/g, ' pangkat $1 ')
            .replace(/[{}\\]/g, ' '),
    )
    .join('')
    .replace(/❓|\?{2,}/g, ' ... ')
    .replace(/\s+/g, ' ')
    .trim()
}
