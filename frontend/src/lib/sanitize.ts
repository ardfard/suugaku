// SVG sanitizer for `visual.kind = "svg"` (DESIGN.md §5).
// A small tokenizer rebuilds the markup from an allowlist of elements, drops
// <script>/<style>/<foreignObject> with their contents, removes on* event
// handlers and any non-local href. Pure string code so it runs in bun test.

const ALLOWED = new Set(
  [
    'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
    'text', 'tspan', 'textPath', 'defs', 'marker', 'title', 'desc', 'use', 'symbol',
    'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern',
  ].map((t) => t.toLowerCase()),
)

/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set(['script', 'style', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas'])

const TAG_RE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<\/?([a-zA-Z][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g
const ATTR_RE = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

function escapeAttr(v: string): string {
  return v.replace(/&(?!(#\d+|#x[\da-f]+|[a-z]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function decodeEntities(v: string): string {
  return v
    .replace(/&#x([\da-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
}

function isDangerousValue(v: string): boolean {
  const s = decodeEntities(v).replace(/[\s\u0000-\u001f]/g, '').toLowerCase()
  return s.includes('javascript:') || s.includes('vbscript:') || s.includes('data:text/html') || s.includes('expression(')
}

function cleanAttrs(raw: string): string {
  let out = ''
  for (const m of raw.matchAll(ATTR_RE)) {
    const name = m[1]
    const lname = name.toLowerCase()
    const value = m[3] ?? m[4] ?? m[5] ?? ''
    if (lname.startsWith('on')) continue
    if (!/^[a-z_:][\w:.-]*$/i.test(name)) continue
    if (lname === 'href' || lname === 'xlink:href' || lname === 'src') {
      if (!value.trim().startsWith('#')) continue
    }
    if (isDangerousValue(value)) continue
    if (lname === 'style' && /url\s*\(/i.test(value) && !/url\s*\(\s*['"]?#/i.test(value)) continue
    out += m[2] === undefined ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`
  }
  return out
}

export function sanitizeSvg(input: string): string {
  let out = ''
  let last = 0
  let dropDepth = 0
  let dropTag = ''
  TAG_RE.lastIndex = 0
  for (const m of input.matchAll(TAG_RE)) {
    const text = input.slice(last, m.index)
    last = m.index! + m[0].length
    if (dropDepth === 0) out += text.replace(/</g, '&lt;')
    const tag = m[1]
    if (!tag) continue // comments, doctype, CDATA, processing instructions
    const ltag = tag.toLowerCase()
    const closing = m[0].startsWith('</')
    const selfClosing = m[3] === '/'
    if (dropDepth > 0) {
      if (ltag === dropTag) {
        if (closing) dropDepth--
        else if (!selfClosing) dropDepth++
      }
      continue
    }
    if (DROP_WITH_CONTENT.has(ltag)) {
      if (!closing && !selfClosing) {
        dropDepth = 1
        dropTag = ltag
      }
      continue
    }
    if (!ALLOWED.has(ltag)) continue
    if (closing) out += `</${tag}>`
    else out += `<${tag}${cleanAttrs(m[2] ?? '')}${selfClosing ? '/' : ''}>`
  }
  if (dropDepth === 0) out += input.slice(last).replace(/</g, '&lt;')
  return out
}
