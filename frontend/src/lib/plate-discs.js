// The plates on one side of a bar as 3D disc specs (lib/figure3d/equipment.js draws them).
// `plates` is per-side weights heaviest first (lib/plates.ts rowLoad); the heaviest sits inside,
// against the collar. `room` is the sleeve length in scene units: a crowded bar thins its discs
// to fit instead of running off the end. x is each disc's centre along the sleeve, from its start.
// key = weight#occurrence, so a disc that stays on the bar across a weight change keeps its identity.
export const DISC_R_MAX = 0.225
export const DISC_R_MIN = 0.1
export const SMALL_PLATE = 5 // below this a plate is change: drawn in a lighter tint
const GAP = 0.003
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function plateDiscs(plates, room = 0.26) {
  const list = (plates || []).filter(w => w > 0)
  const seen = new Map()
  const discs = list.map(w => {
    const n = (seen.get(w) || 0) + 1; seen.set(w, n)
    return { key: w + '#' + n, w, r: +clamp(DISC_R_MAX * Math.sqrt(w / 20), DISC_R_MIN, DISC_R_MAX).toFixed(4), t: 0.016 + 0.034 * Math.min(1, w / 20), small: w < SMALL_PLATE, x: 0 }
  })
  const used = discs.reduce((s, d) => s + d.t + GAP, 0)
  const k = used > room ? room / used : 1
  let at = 0
  for (const d of discs) { d.t = +(d.t * k).toFixed(4); d.x = +(at + d.t / 2).toFixed(4); at += d.t + GAP * k }
  return discs
}
