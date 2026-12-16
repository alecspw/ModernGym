// The 3D movement figure as a few still frames for the Apple Watch (lib/watch-sync.ts turns them into
// a GIF natively). Each phase of the exercise's rep is drawn by a short-lived scene (scene.js
// `freeze`), one exercise at a time, on idle gaps, and its WebGL context is released at once.
// Cached in memory per exercise and pattern, so a pattern change draws again. null: no pattern (own
// exercises) or no WebGL: the caller keeps the drawing.
// shortcut: memory cache only, not IndexedDB; a restart draws again (16 small scenes, seconds on idle).
import { figureSpecFor } from './figure3d/spec.js'

export const FRAMES = 16
export const FRAME_PX = 160
// 16 frames over the default 3.2 s rep.
export const FRAME_DELAY = 0.2

const cache = new Map()
let chain = Promise.resolve()

const idle = () => new Promise(r => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 200 }) : setTimeout(r, 16)))

// One frame: a fresh frozen scene in a hidden box, copied to a px x px canvas right after it draws.
async function shot(scene, spec, phase, px) {
  const host = document.createElement('div')
  // Not display:none (the scene reads its size); the pixel ratio makes the buffer px wide at most.
  const css = Math.round(px / Math.min(window.devicePixelRatio || 1, 2))
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${css}px;height:${css}px;pointer-events:none`
  document.body.appendChild(host)
  let fig
  try {
    fig = scene.createFigure(host, { pattern: spec.pattern, params: spec.params, freeze: phase })
    fig.render()
    const c = document.createElement('canvas'); c.width = c.height = px
    c.getContext('2d').drawImage(host.querySelector('canvas'), 0, 0, px, px)
    return c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
  } finally { try { fig?.dispose() } catch { /* gone anyway */ } host.remove() }
}

async function render(exId, n, px) {
  const spec = await figureSpecFor(exId)
  if (!spec) return null
  const key = exId + '|' + spec.pattern + '|' + JSON.stringify(spec.params || {}) + '|' + n + '|' + px
  if (cache.has(key)) return cache.get(key)
  const scene = await import('./figure3d/scene.js')
  const out = []
  for (let i = 0; i < n; i++) {
    await idle()
    out.push(await shot(scene, spec, i / n, px))
  }
  cache.set(key, out)
  return out
}

/** Base64 PNG frames of one rep of the exercise, or null (no figure, or drawing failed). Never throws. */
export function framesFor(exId, { n = FRAMES, px = FRAME_PX } = {}) {
  const run = chain.then(() => render(exId, n, px)).catch(() => null)
  chain = run
  return run
}

export const _clearForTest = () => cache.clear()
