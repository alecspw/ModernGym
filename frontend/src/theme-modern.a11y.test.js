import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// The Modern look's light theme, from the CSS itself: green words and symbols must reach 4.5:1 on
// every surface they sit on, and the label on a green fill must stay dark.
const read = f => readFileSync(resolve(process.cwd(), 'src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const modern = read('theme-modern.css')
const index = read('index.css')
const decls = (css, sel) => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...css.matchAll(new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^}]*)\\}`, 'g'))].map(m => m[1]).join(';')
}
const token = (d, name) => d.match(new RegExp(`${name}:\\s*(#[0-9a-f]{3,6})`, 'i'))?.[1]
const rgb = h => { h = h.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) }
const lum = c => { const l = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] }
const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const mix = (a, p, b) => '#' + rgb(a).map((v, i) => Math.round(v * p + rgb(b)[i] * (1 - p)).toString(16).padStart(2, '0')).join('')

describe('Modern light: the green ink', () => {
  const light = decls(modern, ':root[data-look="modern"][data-theme="light"]')
  const brand = decls(modern, ':root[data-look="modern"][data-theme="light"][data-accent="brand"]')
  const fill = token(decls(index, ':root[data-theme="light"][data-accent="brand"]'), '--acc')
  const ink = token(brand, '--acc-ink')
  const surfaces = { page: token(light, '--bg'), card: token(light, '--surface'), tile: token(light, '--surface-2'), pressed: token(light, '--surface-3') }

  it('reads the tokens', () => {
    expect(fill).toBe('#84cc16')
    expect(ink).toBe('#3f6212')
    for (const v of Object.values(surfaces)) expect(v).toMatch(/^#/)
  })
  it.each(Object.keys(surfaces))('green words reach 4.5:1 on the %s', k => {
    expect(ratio(ink, surfaces[k])).toBeGreaterThanOrEqual(4.5)
  })
  it('green words reach 4.5:1 on a tinted button (14 % green over a card)', () => {
    expect(ratio(ink, mix(fill, 0.14, surfaces.card))).toBeGreaterThanOrEqual(4.5)
  })
  it('the other green inks follow, and the label on a green fill is dark', () => {
    expect(token(brand, '--green-ink')).toBe(ink)
    expect(token(brand, '--win-ink')).toBe(ink)
    expect(ratio(token(brand, '--on-acc'), fill)).toBeGreaterThanOrEqual(4.5)
  })
  it('the plain lime is never used as a symbol or a line on a light surface in Modern', () => {
    expect(ratio(fill, surfaces.card)).toBeLessThan(3)   // why: 2:1 at best
    expect(modern).toMatch(/\.card-head \.lrow-i\{[^}]*var\(--tint,var\(--acc-ink\)\)/)
    expect(modern).toMatch(/\.seg\.seg-tabs>\.seg-sel\{background:var\(--acc-ink\)/)
    expect(modern).toMatch(/\.wchip\.cur\{border-color:var\(--acc-ink\)\}/)
  })
})

describe('Modern: keyboard focus and large text', () => {
  it('draws a focus ring on buttons, chips, rows and fields', () => {
    expect(modern).toMatch(/:is\(\.btn,\.chip,\.lrow,[^)]*\):focus-visible\{\s*outline:2\.5px solid var\(--acc-ink\)/)
    expect(modern).toMatch(/:is\(input,textarea,select\):focus-visible\{box-shadow:inset 0 0 0 2px var\(--acc-ink\)\}/)
  })
  it('gives the workout clock its own row at Larger and Largest', () => {
    expect(modern).toMatch(/:root\.text-big\[data-look="modern"\] \.wk-sum>div:first-child\{grid-column:1 \/ -1\}/)
  })
})
