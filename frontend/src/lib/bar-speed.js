// Bar speed from the phone's motion sensor (velocity-based training, ModernGym list #7). The phone
// rides on the bar (a strap, a sleeve pocket, held flat against it) and records
// DeviceMotionEvent.accelerationIncludingGravity. Everything here is pure, so it is tested on
// synthetic lifts:
//
//   1. verticalAccel: gravity's direction from a slow low-pass of the raw signal, and the
//      acceleration along it with gravity taken out (m/s², up positive).
//   2. velocityOf: integrated to velocity; wherever the bar sits still (STILL_MS under STILL_A)
//      the velocity is known to be zero, so the drift between two still points is removed
//      linearly. That is what keeps a cheap sensor honest over a set.
//   3. repsOf: each lift (velocity up, long enough and far enough) is a rep, with its mean and
//      peak velocity and its height. The mean concentric velocity is the number VBT reads.
//
// Accuracy is a phone's: within about ±0.05 m/s for a steady lift, good for trends within a
// session (velocity loss) rather than lab numbers.


export const G = 9.80665
const STILL_A = 0.6        // m/s²: under this (after gravity) the bar counts as still...
const STILL_MS = 160       // ...for this long
const STILL_V = 0.25       // m/s: and only when the speed so far is about zero
const MIN_REP_MS = 250     // a lift shorter than this is a bump
const MIN_ROM = 0.12       // metres: a lift shorter than this is a wobble
const MIN_V = 0.05         // m/s: under this the bar is not going up

/** samples: [{ t ms, x, y, z }] accelerationIncludingGravity. Returns [{ t, a }] vertical, up positive. */
export function verticalAccel(samples) {
  const out = []
  if (!Array.isArray(samples) || !samples.length) return out
  let gx = samples[0].x, gy = samples[0].y, gz = samples[0].z
  let prevT = samples[0].t
  for (const s of samples) {
    const dt = Math.max(0, (s.t - prevT) / 1000); prevT = s.t
    // Gravity is learned only from samples that weigh about 1 g: then the bar is still or at
    // constant speed and the sensor reads gravity alone, so the lift cannot pull it off.
    if (Math.abs(Math.hypot(s.x, s.y, s.z) - G) < 0.25) {
      const k = Math.min(1, dt / 0.3)
      gx += (s.x - gx) * k; gy += (s.y - gy) * k; gz += (s.z - gz) * k
    }
    const gn = Math.hypot(gx, gy, gz) || G
    // The raw signal along gravity's direction, minus gravity itself. accelerationIncludingGravity
    // reads +g pointing up when still, so "along g" is up.
    const along = (s.x * gx + s.y * gy + s.z * gz) / gn
    out.push({ t: s.t, a: along - gn })
  }
  return out
}

/** [{ t, a }] → [{ t, v }] with zero-velocity updates at still points. */
export function velocityOf(acc) {
  const n = acc.length
  if (n < 2) return acc.map(p => ({ t: p.t, v: 0 }))
  const still = new Array(n).fill(false)
  let runStart = -1
  for (let i = 0; i < n; i++) {
    if (Math.abs(acc[i].a) < STILL_A) {
      if (runStart < 0) runStart = i
      if (acc[i].t - acc[runStart].t >= STILL_MS) for (let j = runStart; j <= i; j++) still[j] = true
    } else runStart = -1
  }
  // Quiet acceleration alone cannot tell a resting bar from one moving at a steady speed (the
  // middle of a smooth lift): a quiet stretch is a rest only when the speed is already small.
  const v = new Array(n).fill(0)
  for (let i = 1; i < n; i++) {
    const dt = (acc[i].t - acc[i - 1].t) / 1000
    const next = v[i - 1] + ((acc[i].a + acc[i - 1].a) / 2) * dt
    if (still[i] && Math.abs(next) < STILL_V) v[i] = 0
    else { still[i] = false; v[i] = next }
  }
  // Drift: between two still stretches the velocity must end at zero; take the error out linearly.
  let i = 0
  while (i < n) {
    if (still[i]) { i++; continue }
    const a = Math.max(0, i - 1)
    let b = i
    while (b < n && !still[b]) b++
    const end = b < n ? b : n - 1
    const err = b < n ? v[end - 1 >= a ? end - 1 : a] : 0
    const span = acc[Math.max(a, end - 1)].t - acc[a].t || 1
    if (b < n) for (let j = a; j < end; j++) v[j] -= err * ((acc[j].t - acc[a].t) / span)
    i = b
  }
  return acc.map((p, k) => ({ t: p.t, v: v[k] }))
}

/** [{ t, v }] → [{ mean, peak, rom, ms }] for each lift, in order. */
export function repsFromVelocity(vel) {
  const reps = []
  let s = -1
  const close = e => {
    const seg = vel.slice(s, e + 1)
    const ms = seg.at(-1).t - seg[0].t
    let rom = 0, peak = 0
    for (let k = 1; k < seg.length; k++) {
      rom += ((seg[k].v + seg[k - 1].v) / 2) * ((seg[k].t - seg[k - 1].t) / 1000)
      peak = Math.max(peak, seg[k].v)
    }
    if (ms >= MIN_REP_MS && rom >= MIN_ROM) reps.push({ mean: rom / (ms / 1000), peak, rom, ms })
  }
  for (let i = 0; i < vel.length; i++) {
    if (vel[i].v > MIN_V) { if (s < 0) s = i }
    else if (s >= 0) { close(i - 1); s = -1 }
  }
  if (s >= 0) close(vel.length - 1)
  return reps
}

/** The whole chain: raw samples to reps, each { mean, peak, rom, ms } rounded for display. */
export function barSpeedReps(samples) {
  const r2 = x => Math.round(x * 100) / 100
  return repsFromVelocity(velocityOf(verticalAccel(samples))).map(r => ({ mean: r2(r.mean), peak: r2(r.peak), rom: r2(r.rom), ms: Math.round(r.ms) }))
}

/** A speed to two decimals, "0.62": the hundredths are the resolution velocity training reads. */
export const fmtVel = v => (Math.round(Number(v) * 100) / 100).toFixed(2)

/** Velocity loss across a set, from the fastest rep to the last, as a fraction (0.2 = 20 %). */
export function velocityLoss(means) {
  const xs = (means || []).filter(x => x > 0)
  if (xs.length < 2) return null
  const best = Math.max(...xs)
  return Math.max(0, Math.round(((best - xs.at(-1)) / best) * 100) / 100)
}

/** " · ↑ 0.62 m/s", the best rep's speed after a set's label, or '' for a set without one. */
export function velLabel(set) {
  const xs = Array.isArray(set?.vel) ? set.vel.filter(x => Number.isFinite(x) && x > 0) : []
  return xs.length ? ` · ↑ ${fmtVel(Math.max(...xs))} m/s` : ''
}
