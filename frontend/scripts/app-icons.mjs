#!/usr/bin/env node
/* Every home-screen icon and splash screen, drawn from src/lib/app-icon-variants.js and the glyph in
 * resources/icon.svg: ModernGym's mark, five rounded bars hanging from one line, longest at the
 * edges, that read as an M and as weight plates.
 *
 * The glyph is five rounded rectangles, so this draws them itself (4x4 to 8x8 samples per pixel for
 * the edges) and writes the PNGs with node:zlib: no sharp or resvg to install, and the same bytes on
 * every machine, which the test checks. Written per variant:
 *   resources/icons/<id>.svg                                  the source
 *   public/app-icons/<id>.png                                 112 px preview for the settings row
 *   ios/App/App/Assets.xcassets/AppIcon-<Name>.appiconset/    1024 px, opaque (Apple refuses alpha)
 *   android/app/src/main/res/mipmap-<dpi>/ic_launcher_<id>{,_round,_foreground}.png
 *   android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_<id>{,_round}.xml
 *   android/app/src/main/res/values/app_icons.xml             the adaptive icons' background colours
 *   android/app/src/main/res/drawable/ic_launcher_monochrome.xml  the glyph alone, for Android 13's
 *                                                             themed icons (Material You, #311); every
 *                                                             adaptive icon names it, the default too
 * The default icon is written here too: the iOS primary icon, Android's ic_launcher set, and the
 * web's icon-180.png / icon-512.png. So are the splash screens, each at the size already committed
 * (the icon's colours: the green glyph on system blue).
 *
 * Usage: node scripts/app-icons.mjs            write everything
 *        node scripts/app-icons.mjs --check    exit 1 when a committed file differs from a fresh draw */
import { deflateSync, inflateSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_ICON_VARIANTS } from '../src/lib/app-icon-variants.js'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RES = 'android/app/src/main/res'

// Launcher icon in px per density (48 dp), and the adaptive layer (108 dp) beside it.
export const DENSITIES = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
export const PREVIEW = 112
export const IOS_SIZE = 1024

/** The glyph's rectangles [x, y, w, h, rx], in the 512 grid of resources/icon.svg: one source for
 * every icon. rx rounds the corners (0 when the rect has none). */
export function glyph(svg = readFileSync(join(ROOT, 'resources/icon.svg'), 'utf8')) {
  const g = svg.match(/<g[^>]*>([\s\S]*?)<\/g>/)?.[1] || ''
  return [...g.matchAll(/<rect\s+x="(\d+)"\s+y="(\d+)"\s+width="(\d+)"\s+height="(\d+)"(?:\s+rx="(\d+)")?|<polygon\s+points="([\d ,]+)"/g)]
    .map(m => m[6] ? { p: m[6].trim().split(/\s+/).map(xy => xy.split(',').map(Number)) } : [...m.slice(1, 5).map(Number), Number(m[5] || 0)])
}

/** Where a rect covers the line y, as [from, to], or null: rounded corners narrow it near the ends. */
function spanAt(shape, y) {
  // A convex polygon (a slanted limb): where its edges cross the line.
  if (shape.p) {
    const xs = []
    const pts = shape.p
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]
      if ((y >= y1 && y < y2) || (y >= y2 && y < y1)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
    }
    return xs.length < 2 ? null : [Math.min(...xs), Math.max(...xs)]
  }
  const [rx0, ry, rw, rh, r] = shape
  if (y < ry || y >= ry + rh) return null
  const d = y < ry + r ? ry + r - y : y > ry + rh - r ? y - (ry + rh - r) : 0
  const cut = d ? r - Math.sqrt(Math.max(0, r * r - d * d)) : 0
  return [rx0 + cut, rx0 + rw - cut]
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

/** A non-interlaced 8 bit RGB or RGBA PNG as { w, h, ch, px } (rows unfiltered). */
export function decodePng(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), ch = buf[25] === 6 ? 4 : 3
  const parts = []
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8)
    if (type === 'IDAT') parts.push(buf.subarray(o + 8, o + 8 + len))
    o += 12 + len
  }
  const raw = inflateSync(Buffer.concat(parts)), row = w * ch, px = Buffer.alloc(h * row)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], src = y * (row + 1) + 1, dst = y * row
    for (let x = 0; x < row; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst - row + x] : 0, c = x >= ch && y ? px[dst - row + x - ch] : 0
      let v = raw[src + x]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      px[dst + x] = v & 255
    }
  }
  return { w, h, ch, px }
}

/** The photo icon (a render of the 3D figure, resources/<photo>) averaged down to size x size RGB. */
const photoCache = new Map()
function photoAt(file, size) {
  const key = file + size
  if (photoCache.has(key)) return photoCache.get(key)
  const src = decodePng(readFileSync(join(ROOT, file)))
  const out = Buffer.alloc(size * size * 3), k = src.w / size
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const x0 = x * k, x1 = (x + 1) * k, y0 = y * k, y1 = (y + 1) * k
    const acc = [0, 0, 0]; let n = 0
    for (let sy = Math.floor(y0); sy < Math.min(src.h, Math.ceil(y1)); sy++) for (let sx = Math.floor(x0); sx < Math.min(src.w, Math.ceil(x1)); sx++) {
      const wgt = (Math.min(x1, sx + 1) - Math.max(x0, sx)) * (Math.min(y1, sy + 1) - Math.max(y0, sy))
      const i = (sy * src.w + sx) * src.ch
      acc[0] += src.px[i] * wgt; acc[1] += src.px[i + 1] * wgt; acc[2] += src.px[i + 2] * wgt; n += wgt
    }
    out.set(acc.map(c => Math.round(c / n)), (y * size + x) * 3)
  }
  photoCache.set(key, out)
  return out
}

/** Coverage of pixel (x, y) by a size-wide rounded square of corner radius r (or a circle), 0..1. */
function cover(x, y, size, r) {
  const cx = Math.min(Math.max(x + 0.5, r), size - r), cy = Math.min(Math.max(y + 0.5, r), size - r)
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
  return Math.max(0, Math.min(1, r - d + 0.5))
}

/** One icon `size` px square: the background, the glyph on it, optionally cut to a circle. */
export function draw(v, size, { round = false, rects = glyph() } = {}) {
  if (v.photo && rects.length) {
    const ph = photoAt(v.photo, size)
    if (!round) return png(size, size, ph, 3)
    const out = Buffer.alloc(size * size * 4)
    for (let i = 0; i < size * size; i++) {
      out.set(ph.subarray(i * 3, i * 3 + 3), i * 4)
      out[i * 4 + 3] = Math.round(255 * cover(i % size, Math.floor(i / size), size, size / 2))
    }
    return png(size, size, out, 4)
  }
  const k = size <= 256 ? 8 : 4
  const bg = rgb(v.bg), fg = rgb(v.fg)
  const ch = round ? 4 : 3
  const out = Buffer.alloc(size * size * ch)
  const scale = 512 / size
  // Per sample row, the glyph's spans across it: the inner loop then only compares numbers.
  const spans = []
  for (let s = 0; s < size * k; s++) {
    const gy = (s + 0.5) / k * scale
    spans.push(rects.map(r => spanAt(r, gy)).filter(Boolean))
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let inside = 0, on = 0
    for (let sy = 0; sy < k; sy++) {
      const py = y + (sy + 0.5) / k
      const row = spans[y * k + sy]
      for (let sx = 0; sx < k; sx++) {
        const px = x + (sx + 0.5) / k
        if (round) {
          const dx = px - size / 2, dy = py - size / 2
          if (dx * dx + dy * dy > (size / 2) * (size / 2)) continue
        }
        inside++
        const gx = px * scale
        for (const [a, b] of row) if (gx >= a && gx < b) { on++; break }
      }
    }
    const o = (y * size + x) * ch
    const a = inside ? on / inside : 0
    for (let c = 0; c < 3; c++) out[o + c] = Math.round(bg[c] + (fg[c] - bg[c]) * a)
    if (round) out[o + 3] = Math.round(255 * inside / (k * k))
  }
  return png(size, size, out, ch)
}

// --- PNG, the bare minimum: IHDR, one IDAT, IEND; filter 0 on every row ---
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(w, h, pixels, ch) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = ch === 4 ? 6 : 2   // 8 bit, RGBA or RGB
  const raw = Buffer.alloc(h * (w * ch + 1))
  for (let y = 0; y < h; y++) pixels.copy(raw, y * (w * ch + 1) + 1, y * w * ch, (y + 1) * w * ch)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** Width, height and whether the PNG has an alpha channel, read from its header. */
export function pngInfo(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: buf[25] === 6 || buf[25] === 4 }
}

const svgOf = (v, rects) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <!-- ModernGym app icon "${v.id}", written by scripts/app-icons.mjs (the glyph of resources/icon.svg). -->
  <rect width="512" height="512" fill="${v.bg}"/>
  <g fill="${v.fg}">
${rects.map(sh => sh.p ? `    <polygon points="${sh.p.map(xy => xy.join(',')).join(' ')}"/>` : `    <rect x="${sh[0]}" y="${sh[1]}" width="${sh[2]}" height="${sh[3]}"${sh[4] ? ` rx="${sh[4]}"` : ''}/>`).join('\n')}
  </g>
</svg>
`

// The same layers as the default icon's (mipmap-anydpi-v26/ic_launcher.xml): the whole square icon
// as the foreground, inset to the 72 dp the launcher's mask shows, so every variant sits exactly
// where the original does. The colour behind it only shows where a launcher moves the layers.
const adaptive = id => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_${id}_background" />
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_${id}_foreground" android:inset="16.7%" />
    </foreground>
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`

// Android 13 and up tint this with the wallpaper's colours when themed icons are on (#311): only
// its shape counts. The glyph's rectangles in the 512 grid, placed in the 108 dp layer the way the
// foregrounds above are (inset 16.7%: 512 units across the middle 72 dp, so a 768 unit viewport
// with 128 units of margin), so the themed icon is the same size as the coloured one.
export const monochrome = rects => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs: the glyph of resources/icon.svg, for themed icons. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="768"
    android:viewportHeight="768">
    <group android:translateX="128" android:translateY="128">
        <path
            android:fillColor="#FFFFFFFF"
            android:pathData="${rects.map(rectPath).join('')}" />
    </group>
</vector>
`

// One rect as path data, its corners as quarter arcs when it is rounded.
function rectPath(shape) {
  if (shape.p) return `M${shape.p.map(xy => xy.join(',')).join('L')}z`
  const [x, y, w, h, r] = shape
  if (!r) return `M${x},${y}h${w}v${h}h${-w}z`
  const a = (dx, dy) => `a${r},${r} 0 0 1 ${dx},${dy}`
  return `M${x + r},${y}h${w - 2 * r}${a(r, r)}v${h - 2 * r}${a(-r, r)}h${-(w - 2 * r)}${a(-r, -r)}v${-(h - 2 * r)}${a(r, -r)}z`
}

/** A w x h opaque screen of colour bg with the glyph in fg, `glyphPx` across, centred: a splash. */
export function drawSplash(w, h, bg, fg, glyphPx, rects = glyph(), photo = null) {
  const out = Buffer.alloc(w * h * 3)
  const b = rgb(bg)
  for (let i = 0; i < w * h; i++) out.set(b, i * 3)
  const ox = Math.round((w - glyphPx) / 2), oy = Math.round((h - glyphPx) / 2)
  if (photo) {
    // The photo icon as a rounded tile, blended into the screen at its corners.
    const ph = photoAt(photo, glyphPx), r = glyphPx * 0.225
    for (let y = 0; y < glyphPx; y++) for (let x = 0; x < glyphPx; x++) {
      const a = cover(x, y, glyphPx, r), i = (y * glyphPx + x) * 3, o = ((oy + y) * w + ox + x) * 3
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(ph[i + c] * a + b[c] * (1 - a))
    }
    return png(w, h, out, 3)
  }
  const icon = drawRaw({ bg, fg }, glyphPx, rects)
  for (let y = 0; y < glyphPx; y++) icon.copy(out, ((oy + y) * w + ox) * 3, y * glyphPx * 3, (y + 1) * glyphPx * 3)
  return png(w, h, out, 3)
}
// draw()'s pixels before the PNG wrapper, square and opaque.
function drawRaw(v, size, rects) {
  const buf = draw(v, size, { rects })
  return inflateRaw(buf, size)
}
function inflateRaw(pngBuf, size) {
  // Undo png(): find the IDAT, inflate, drop each row's filter byte.
  let o = 8, idat = null
  while (o < pngBuf.length) {
    const len = pngBuf.readUInt32BE(o), type = pngBuf.toString('ascii', o + 4, o + 8)
    if (type === 'IDAT') { idat = pngBuf.subarray(o + 8, o + 8 + len); break }
    o += 12 + len
  }
  const raw = inflateSync(idat), row = size * 3, px = Buffer.alloc(size * row)
  for (let y = 0; y < size; y++) raw.copy(px, y * row, y * (row + 1) + 1, (y + 1) * (row + 1))
  return px
}

const iosContents = `{
  "images" : [
    {
      "filename" : "icon-1024.png",
      "idiom" : "universal",
      "platform" : "ios",
      "size" : "1024x1024"
    }
  ],
  "info" : {
    "author" : "xcode",
    "version" : 1
  }
}
`

// The primary icon: what @capacitor/assets used to make, at the names and sizes the projects expect.
function defaultIcon(v, rects) {
  const out = [
    ['resources/icon.svg', () => svgOf(v, rects).replace(/<!--[^]*?-->/, '<!-- ModernGym app icon, the source of every icon and splash: node scripts/app-icons.mjs. -->')],
    ['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', () => draw(v, IOS_SIZE, { rects })],
    ['public/icon-180.png', () => draw(v, 180, { rects })],
    ['public/icon-512.png', () => draw(v, 512, { rects })],
  ]
  for (const [dpi, f] of Object.entries(DENSITIES)) {
    const s = Math.round(48 * f), a = Math.round(108 * f)
    out.push([`${RES}/mipmap-${dpi}/ic_launcher.png`, () => draw(v, s, { rects })])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_round.png`, () => draw(v, s, { rects, round: true })])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_foreground.png`, () => draw(v, a, { rects })])
    out.push([`${RES}/mipmap-${dpi}/ic_launcher_background.png`, () => draw({ bg: v.bg, fg: v.bg }, a, { rects: [] })])
  }
  return out
}

// Every committed splash, redrawn at its own size: the icon's own colours, the green glyph on system
// blue in light and dark alike (the -night / -dark files keep their slot), a fifth of the short side.
export const SPLASH = { light: '#0c0e12', dark: '#0c0e12', glyph: '#a3e635' }
function splashes(rects) {
  const out = []
  const add = (rel, dark) => {
    const p = join(ROOT, rel)
    if (!existsSync(p)) return
    const { width, height } = pngInfo(readFileSync(p))
    out.push([rel, () => drawSplash(width, height, dark ? SPLASH.dark : SPLASH.light, SPLASH.glyph, Math.round(Math.min(width, height) / 2.5), rects, APP_ICON_VARIANTS[0].photo)])
  }
  const res = join(ROOT, RES)
  for (const d of readdirSync(res).filter(d => d.startsWith('drawable')).sort()) add(`${RES}/${d}/splash.png`, d.includes('night'))
  const ios = 'ios/App/App/Assets.xcassets/Splash.imageset'
  if (existsSync(join(ROOT, ios))) for (const f of readdirSync(join(ROOT, ios)).filter(f => f.endsWith('.png')).sort()) add(`${ios}/${f}`, f.includes('dark'))
  return out
}

/** Every file this script owns, as [path relative to frontend/, () => contents]: drawn on demand. */
export function files(rects = glyph()) {
  const out = []
  const colors = []
  for (const v of APP_ICON_VARIANTS) {
    out.push([`public/app-icons/${v.id}.png`, () => draw(v, PREVIEW, { rects })])
    if (v.id === 'default') { out.push(...defaultIcon(v, rects)); continue }
    out.push([`resources/icons/${v.id}.svg`, () => svgOf(v, rects)])
    const set = `ios/App/App/Assets.xcassets/${v.ios}.appiconset`
    out.push([`${set}/Contents.json`, () => iosContents])
    out.push([`${set}/icon-1024.png`, () => draw(v, IOS_SIZE, { rects })])
    for (const [dpi, f] of Object.entries(DENSITIES)) {
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}.png`, () => draw(v, Math.round(48 * f), { rects })])
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}_round.png`, () => draw(v, Math.round(48 * f), { rects, round: true })])
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}_foreground.png`, () => draw(v, Math.round(108 * f), { rects })])
    }
    out.push([`${RES}/mipmap-anydpi-v26/ic_launcher_${v.id}.xml`, () => adaptive(v.id)])
    out.push([`${RES}/mipmap-anydpi-v26/ic_launcher_${v.id}_round.xml`, () => adaptive(v.id)])
    colors.push(`    <color name="ic_launcher_${v.id}_background">${v.bg}</color>`)
  }
  out.push([`${RES}/drawable/ic_launcher_monochrome.xml`, () => monochrome(rects)])
  out.push(...splashes(rects))
  out.push([`${RES}/values/app_icons.xml`, () => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs: behind each alternate launcher icon. -->
<resources>
${colors.join('\n')}
</resources>
`])
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check')
  const bad = []
  for (const [rel, make] of files()) {
    const p = join(ROOT, rel)
    const body = make()
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body)
    if (check) {
      if (!existsSync(p) || !readFileSync(p).equals(buf)) bad.push(rel)
      continue
    }
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, buf)
  }
  if (bad.length) { console.error('app icons out of date (run node scripts/app-icons.mjs):\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log(check ? 'app icons up to date' : 'app icons written')
}
