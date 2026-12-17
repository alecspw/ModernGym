// Synthetic training histories for the forecast backtest (HANDOFF-analytics-plan 2.3): a latent strength
// curve L(t) per profile, sessions on a schedule, observed value = L(t) * (1 + e), e ~ N(0, cv). Deterministic
// (seeded), so the backtest is reproducible. `truth(day)` is the latent value the forecast is judged against.
export const DAY = 86400000
export const START = Date.parse('2026-01-05T12:00:00Z')

export function rng(seed: number): () => number { // mulberry32
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const normal = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())

export type Profile = 'novice' | 'intermediate' | 'plateau' | 'detrain' | 'noisy' | 'deload' | 'outliers' | 'sparse'
export const PROFILES: Profile[] = ['novice', 'intermediate', 'plateau', 'detrain', 'noisy', 'deload', 'outliers', 'sparse']
export type BwProfile = 'cut' | 'bulk' | 'hold' | 'noisy'
export const BW_PROFILES: BwProfile[] = ['cut', 'bulk', 'hold', 'noisy']
export interface Pt { t: number; y: number }
export interface Synth { pts: Pt[]; truth: (day: number) => number }

const L0 = 100
const latent = (p: Profile, d: number): number => {
  switch (p) {
    case 'novice': return L0 * (1 + (0.015 / 7) * 60 * (1 - Math.exp(-d / 60)))
    case 'plateau': return L0 * (1 + (0.01 / 7) * Math.min(d, 56))
    case 'detrain': return L0 * (1 + (0.004 / 7) * d) * (1 - 0.05 * Math.min(1, Math.max(0, (d - 84) / 28)))
    default: return L0 * (1 + (0.004 / 7) * d)
  }
}

/** One lift: ~3 sessions a week (1 per 10 days for 'sparse') over 30 weeks (44 sparse). */
export function synthLift(p: Profile, seed: number): Synth {
  const r = rng(seed * 7919 + PROFILES.indexOf(p) * 104729 + 1)
  const cv = p === 'noisy' ? 0.04 : 0.02
  const end = (p === 'sparse' ? 44 : 30) * 7
  const pts: Pt[] = []
  for (let d = 2; d < end; d += p === 'sparse' ? 10 + Math.round(r() * 4 - 2) : 2 + Math.round(r() * 2)) {
    if (p === 'detrain' && d >= 84 && d < 112) continue
    let e = normal(r) * cv
    if (p === 'outliers' && r() < 0.05) e = (r() < 0.5 ? -1 : 1) * 0.08
    const dip = p === 'deload' && Math.floor(d / 7) % 5 === 4 ? 0.9 : 1
    pts.push({ t: START + d * DAY, y: latent(p, d) * (1 + e) * dip })
  }
  return { pts, truth: d => latent(p, d) }
}

/** Daily body weight in kg, 20 weeks, a 0.4 % (0.8 % noisy) morning scatter. */
export function synthWeight(p: BwProfile, seed: number): Synth {
  const r = rng(seed * 6007 + BW_PROFILES.indexOf(p) * 7013 + 3)
  const rate = p === 'bulk' ? 0.0025 : p === 'hold' ? 0 : -0.005
  const truth = (d: number) => 85 * (1 + (rate / 7) * d)
  const cv = p === 'noisy' ? 0.008 : 0.004
  const pts: Pt[] = []
  for (let d = 0; d < 140; d++) if (r() > 0.1) pts.push({ t: START + d * DAY, y: truth(d) * (1 + normal(r) * cv) })
  return { pts, truth }
}
