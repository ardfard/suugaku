import { describe, expect, test } from 'bun:test'
import { sanitizeSvg } from './sanitize'

describe('sanitizeSvg', () => {
  test('keeps normal content svg', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160" fill="none" stroke="currentColor"><polygon points="100,10 10,150 190,150"/></svg>'
    const out = sanitizeSvg(svg)
    expect(out).toContain('viewBox="0 0 200 160"')
    expect(out).toContain('<polygon points="100,10 10,150 190,150"/>')
    expect(out).toContain('stroke="currentColor"')
  })
  test('strips script elements with their content', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 1 1"><script>alert(1)</script><circle r="1"/></svg>')
    expect(out).not.toContain('script')
    expect(out).not.toContain('alert')
    expect(out).toContain('<circle r="1"/>')
  })
  test('strips on* handlers in any case', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 1 1" onload="alert(1)"><rect ONCLICK=\'x()\' onMouseOver=y width="2"/></svg>')
    expect(out.toLowerCase()).not.toContain('onload')
    expect(out.toLowerCase()).not.toContain('onclick')
    expect(out.toLowerCase()).not.toContain('onmouseover')
    expect(out).toContain('width="2"')
  })
  test('drops javascript: links, foreignObject and unknown elements', () => {
    const out = sanitizeSvg(
      '<svg viewBox="0 0 1 1"><a href="javascript:alert(1)"><text>hi</text></a><use href="#a"/><use xlink:href="http://evil/x.svg#a"/><foreignObject><div>x</div></foreignObject><iframe src="x"></iframe></svg>',
    )
    expect(out).not.toContain('javascript')
    expect(out).not.toContain('foreignObject')
    expect(out).not.toContain('<div')
    expect(out).not.toContain('iframe')
    expect(out).not.toContain('<a')
    expect(out).toContain('<text>hi</text>')
    expect(out).toContain('<use href="#a"/>')
    expect(out).not.toContain('evil')
  })
  test('entity-encoded javascript is caught', () => {
    const out = sanitizeSvg('<svg><rect style="fill:url(java&#115;cript:alert(1))"/></svg>')
    expect(out).not.toContain('java')
  })
})
