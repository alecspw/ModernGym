// Liquid Glass, the behaviour half (the material itself is index.css, "Liquid Glass").
//
// Apple's glass does three things a blur alone does not, and this module adds them to the
// navigation layer only (the tab bar, the rest timer, the header capsules): never to content.
//
// 1. Lensing. The glass bends what is behind it at its rim and leaves the middle calm, like a
//    thick lens with a rounded edge. Each glass surface gets its own displacement map, drawn
//    for its exact size and corner radius: neutral grey in the middle, pushing the backdrop
//    outward along the edge normal inside a bezel. Chromium can run an SVG filter in
//    backdrop-filter (:root[data-refract]); Safari and the iOS WebView cannot, and keep the blur,
//    the rim and the highlights.
// 2. Light. The specular rim and the highlight band follow the light: the pointer on a computer,
//    the tilt of the phone where the browser gives it without a prompt. Off with Reduce Motion.
// 3. Fluid tab bar. Scrolling down a page minimizes the bar; scrolling up, or reaching the top,
//    brings it back (HIG, Tab bars: "minimize the tab bar ... when a person scrolls down").
//
// Loaded lazily after the first paint (main.jsx), so the startup bundle pays nothing for it.

const GLASS = '#tabbar,#timer,.hdr>.hdr-actions,.hdr>.iconbtn,#totop'
const SVGNS = 'http://www.w3.org/2000/svg'

let defs = null
let seq = 0
const state = new WeakMap()   // element -> { id, key, filter }

function ensureDefs() {
  if (defs) return defs
  const svg = document.createElementNS(SVGNS, 'svg')
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  defs = document.createElementNS(SVGNS, 'defs')
  svg.appendChild(defs)
  document.body.appendChild(svg)
  return defs
}

/**
 * The displacement map of a rounded rectangle w x h with corner radius r: R and G carry the
 * x and y offset (128 = none). Inside the bezel the offset points outward along the edge normal
 * and grows toward the rim on a convex (circular) profile, so lines bend the way they do at the
 * rounded edge of a glass slab. Exported for the test.
 */
export function lensMap(w, h, r, bezel) {
  const data = new Uint8ClampedArray(w * h * 4)
  const hw = w / 2, hh = h / 2
  const ir = Math.min(r, hw, hh)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw, py = y + 0.5 - hh
      const qx = Math.abs(px) - (hw - ir), qy = Math.abs(py) - (hh - ir)
      let nx, ny, dist
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(qx, qy) || 1
        dist = ir - l; nx = qx / l; ny = qy / l
      } else if (qx > qy) { dist = ir - qx; nx = 1; ny = 0 }
      else { dist = ir - qy; nx = 0; ny = 1 }
      let m = 0
      if (dist < bezel && dist >= 0) {
        const t = 1 - dist / bezel             // 0 at the bezel's inner line, 1 at the rim
        m = 1 - Math.sqrt(1 - t * t)           // a quarter circle: flat inside, steep at the edge
      }
      const i = (y * w + x) * 4
      data[i] = 128 + Math.round(Math.sign(px) * nx * m * 127)
      data[i + 1] = 128 + Math.round(Math.sign(py) * ny * m * 127)
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  return data
}

function mapURL(w, h, r, bezel) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.putImageData(new ImageData(lensMap(w, h, r, bezel), w, h), 0, 0)
  return c.toDataURL()
}

function refract(el) {
  const rect = el.getBoundingClientRect()
  const w = Math.round(rect.width), h = Math.round(rect.height)
  if (w < 8 || h < 8 || w * h > 400 * 160) return
  const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2)
  const key = w + 'x' + h + 'r' + Math.round(r)
  let s = state.get(el)
  if (s && s.key === key) return
  const bezel = Math.max(6, Math.min(18, h * 0.32))
  const url = mapURL(w, h, r, bezel)
  if (!url) return
  if (!s) {
    s = { id: 'lgf' + (++seq), key: '', filter: null }
    const f = document.createElementNS(SVGNS, 'filter')
    f.setAttribute('id', s.id)
    f.setAttribute('filterUnits', 'userSpaceOnUse')
    f.setAttribute('color-interpolation-filters', 'sRGB')
    const img = document.createElementNS(SVGNS, 'feImage')
    img.setAttribute('result', 'map'); img.setAttribute('preserveAspectRatio', 'none')
    const dm = document.createElementNS(SVGNS, 'feDisplacementMap')
    dm.setAttribute('in', 'SourceGraphic'); dm.setAttribute('in2', 'map')
    dm.setAttribute('xChannelSelector', 'R'); dm.setAttribute('yChannelSelector', 'G')
    f.append(img, dm)
    ensureDefs().appendChild(f)
    s.filter = f
    state.set(el, s)
  }
  const [img, dm] = s.filter.children
  for (const n of [s.filter, img]) { n.setAttribute('x', '0'); n.setAttribute('y', '0'); n.setAttribute('width', w); n.setAttribute('height', h) }
  img.setAttribute('href', url)
  // The offset reaches about a third of the bezel at the very rim.
  dm.setAttribute('scale', String(Math.round(bezel * 1.6)))
  s.key = key
  el.style.setProperty('--lg-url', `url(#${s.id})`)
  el.dataset.lg = ''
}

function watchGlass() {
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(es => es.forEach(e => refract(e.target))) : null
  const seen = new WeakSet()
  let queued = false
  const scan = () => {
    queued = false
    for (const el of document.querySelectorAll(GLASS)) {
      if (seen.has(el)) continue
      seen.add(el)
      refract(el)
      ro?.observe(el)
    }
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(scan) } }
  new MutationObserver(later).observe(document.getElementById('root') || document.body, { childList: true, subtree: true })
  scan()
}

// The light: an angle for the rim and a position for the highlight band, on :root.
function watchLight() {
  const de = document.documentElement
  let raf = 0, nx = 0.3, ny = 0
  const paint = () => {
    raf = 0
    de.style.setProperty('--lg-x', (nx * 100).toFixed(1) + '%')
    de.style.setProperty('--lg-a', (100 + nx * 70 + ny * 20).toFixed(1) + 'deg')
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(paint) }
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return
    nx = e.clientX / Math.max(1, innerWidth); ny = e.clientY / Math.max(1, innerHeight); queue()
  }, { passive: true })
  // Android and desktop give orientation freely; iOS asks for permission, so it keeps the still light.
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    window.addEventListener('deviceorientation', e => {
      if (e.gamma == null) return
      nx = Math.min(1, Math.max(0, 0.5 + e.gamma / 90)); ny = Math.min(1, Math.max(0, (e.beta ?? 45) / 90)); queue()
    }, { passive: true })
  }
}

// The tab bar minimizes while a page scrolls down and comes back on the way up.
function watchScroll() {
  let last = 0
  const onScroll = e => {
    const bar = document.getElementById('tabbar')
    if (!bar) return
    const t = e.target === document ? document.scrollingElement : e.target
    if (!t || typeof t.scrollTop !== 'number' || t.scrollHeight - t.clientHeight < 240) return
    const y = t.scrollTop, d = y - last
    last = y
    if (y < 60 || d < -6) bar.classList.remove('lg-min')
    else if (d > 6 && y > 140) bar.classList.add('lg-min')
  }
  document.addEventListener('scroll', onScroll, { capture: true, passive: true })
  // Any touch on the bar brings it back at once.
  document.addEventListener('pointerdown', e => { if (e.target.closest?.('#tabbar')) document.getElementById('tabbar')?.classList.remove('lg-min') }, { capture: true, passive: true })
}

export function startLiquidGlass() {
  if (typeof window === 'undefined' || window.__lg) return
  window.__lg = true
  const mq = q => window.matchMedia?.(q).matches
  if (document.documentElement.hasAttribute('data-refract') && !mq('(prefers-reduced-transparency: reduce)') && !mq('(prefers-contrast: more)')) watchGlass()
  if (!mq('(prefers-reduced-motion: reduce)')) { watchLight(); watchScroll() }
}
