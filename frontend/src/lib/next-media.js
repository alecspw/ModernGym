// Warm what the next exercise of the workout will show, in idle time, so swiping to it does not
// wait on the network: its animation and still (the same URLs Media uses, through
// media-prefetch.js) and the 3D figure (its spec and the scene chunk, the loads
// ExerciseFigure3D does on mount). Only one exercise ahead, and nothing on data-saver, offline
// or when workout media is off.
import { planMediaUrls, prefetchMedia, prefetchAllowed } from './media-prefetch.js'
import { reducedMotion } from './display-prefs.js'

const setDone = s => !!(s?.done || (s?.sides && s.sides.L?.done && s.sides.R?.done))

/** Ids to have ready: the exercise being worked, and the next one once its last set is near. */
export function nextToWarm(active) {
  const entries = active?.entries || []
  const cur = entries.findIndex(e => (e?.sets || []).some(s => !setDone(s)))
  if (cur < 0) return []
  const left = entries[cur].sets.filter(s => !setDone(s)).length
  return [entries[cur], left <= 1 && entries[cur + 1]].filter(e => e?.id).map(e => e.id)
}

const idle = fn => (typeof globalThis.requestIdleCallback === 'function' ? globalThis.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 200))

/** Warm one exercise. `deps` is for the tests. */
export function warmExercise(S, id, { prefetch = prefetchMedia, urlsFor = planMediaUrls, figure = warmFigure } = {}) {
  if (!id || S?.gifSize === 'off' || !prefetchAllowed()) return
  let urls = urlsFor({ ...S, routines: [{ ex: [{ id }] }], active: null })
  // With reduced motion Media opens on the still, so the animation is not needed yet.
  if (reducedMotion()) urls = urls.filter(u => !/\.(mp4|webm|gif|webp)(\?|$)/i.test(u))
  if (urls.length) prefetch(urls).catch(() => {})
  if (!reducedMotion()) figure(id)
}

function warmFigure(id) {
  import('./figure3d/spec.js').then(m => m.figureSpecFor(id)).catch(() => {})
  import('./figure3d/scene.js').catch(() => {})
}

/** Follow the session in progress. `store` is the zustand store; returns the stop function. */
export function startNextMediaWarm(store, deps) {
  const warmed = new Set()
  let seen = null
  const check = () => {
    const S = store.getState().S
    if (S?.active === seen) return
    seen = S?.active
    for (const id of nextToWarm(S?.active)) {
      if (warmed.has(id)) continue
      warmed.add(id)
      idle(() => warmExercise(store.getState().S, id, deps))
    }
  }
  check()
  return store.subscribe(check)
}
