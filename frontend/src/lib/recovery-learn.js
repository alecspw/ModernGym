// Recovery that learns (upstream openGym #1857). The fatigue model (lib/recovery.ts) fades each
// muscle with a fixed half-life, 24, 30 or 48 h. People recover at their own speed, so a muscle's
// row in Stats lets you say how it feels now: still tired, recovering, or ready. Each answer is
// kept with the factor on the default half-life that would have made the model say the same
// thing at that moment. A muscle's own half-life is the default times the mean of its factors,
// blended toward 1 while there are only a few, and held between half and double the default.
//
//   S.recoveryFeel = { [muscle]: [{ at, feel: 'tired' | 'recovering' | 'ready', f }] }
import { fatigueOf, fatigueHalfLifeOf, FATIGUE_STATES } from './recovery.ts'

export const FEEL_TARGET = { tired: 0.65, recovering: 0.37, ready: 0.12 }
export const FACTOR_MIN = 0.5
export const FACTOR_MAX = 2
const PRIOR = 2          // answers' worth of weight the default keeps
const KEEP = 12          // newest answers kept per muscle
const clamp = f => Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, f))

export const feelsOf = (S, slug) => (Array.isArray(S?.recoveryFeel?.[slug]) ? S.recoveryFeel[slug].filter(x => x && Number.isFinite(x.f)) : [])

/** The factor on a muscle's default half-life, from its answers; 1 with none. */
export function factorOf(S, slug) {
  const fs = feelsOf(S, slug)
  if (!fs.length) return 1
  return clamp((fs.reduce((a, x) => a + clamp(x.f), 0) + PRIOR) / (fs.length + PRIOR))
}

/** { muscle: half-life ms } for the muscles that have answers, for fatigueOf's `halfLives`. */
export function personalHalfLives(S) {
  const out = {}
  for (const slug of Object.keys(S?.recoveryFeel || {})) {
    const f = factorOf(S, slug)
    if (f !== 1) out[slug] = fatigueHalfLifeOf(slug) * f
  }
  return out
}
export const isPersonal = (S, slug) => feelsOf(S, slug).length > 0

/**
 * The factor that makes the model's fatigue for `slug` at `now` match `feel`. Fatigue grows with
 * the half-life, so a bisection between the bounds finds it; with no training to fade, 1.
 */
export function impliedFactor(workouts, now, slug, feel, opts = {}) {
  const target = FEEL_TARGET[feel]
  if (target == null) return 1
  const base = fatigueHalfLifeOf(slug)
  const at = f => fatigueOf(workouts, now, { ...opts, halfLives: { ...(opts.halfLives || {}), [slug]: base * f } })[slug] || 0
  const lo0 = at(FACTOR_MIN), hi0 = at(FACTOR_MAX)
  if (!(hi0 > 0.001)) return 1
  if (target <= lo0) return FACTOR_MIN
  if (target >= hi0) return FACTOR_MAX
  let lo = FACTOR_MIN, hi = FACTOR_MAX
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (at(mid) < target) lo = mid; else hi = mid
  }
  return Math.round(((lo + hi) / 2) * 1000) / 1000
}

/** Keeps one answer for `slug`. `opts` are fatigueOf's (unit, body weight, activities). */
export function addFeel(s, slug, feel, now, opts = {}) {
  if (!(feel in FEEL_TARGET)) return
  const f = impliedFactor(s.workouts, now, slug, feel, opts)
  const all = { ...(s.recoveryFeel || {}) }
  all[slug] = [...feelsOf(s, slug), { at: now, feel, f }].slice(-KEEP)
  s.recoveryFeel = all
}

/** Back to the default half-life for `slug`. */
export function resetFeel(s, slug) {
  if (!s.recoveryFeel?.[slug]) return
  const { [slug]: _gone, ...rest } = s.recoveryFeel
  s.recoveryFeel = rest
}

export { FATIGUE_STATES }
