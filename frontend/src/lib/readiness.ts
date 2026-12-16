// Readiness for Home: "push / normal / go easy" from last night's sleep, the resting heart rate and
// the HRV (each against your own 14 days, lib/vitals.js), how tired today's planned muscles still
// are (lib/recovery.ts) and, when answered, today's check-in (lib/daily-form.js). Pure. A hint about
// how you might feel, not a measurement of anything: no medical claim, never "don't train".
//
// Every signal becomes a z-like number, positive = better than usual, clipped to [-2, 2]:
//   sleep: hours vs your median (spread floor 0.75 h); resting heart rate: higher is worse (floor
//   2 bpm); HRV: lower is worse (floor 10% of the median); load: 0 fresh .. 1 tired, 0.35 neutral;
//   check-in: 1..5, 3 neutral. The score is 50 + 25 x the weighted mean. Fewer than 2 signals: null.
import { isoOf } from './format.ts'

export type ReadinessLevel = 'push' | 'normal' | 'easy'
export type SignalKey = 'sleep' | 'rhr' | 'hrv' | 'load' | 'check'
export interface Signal { key: SignalKey, v: number, base: number | null, z: number }
export interface Reason { key: SignalKey, good: boolean, v: number, base: number | null }
export interface Readiness { level: ReadinessLevel, score: number, reasons: Reason[], signals: Signal[] }
type Days = Record<string, { sleepMin?: number, rhr?: number, hrv?: number } | undefined>

export const BASE_DAYS = 14
export const BASE_MIN = 5
export const PUSH_AT = 65
export const EASY_AT = 40
const WEIGHT: Record<SignalKey, number> = { sleep: 1, rhr: 1, hrv: 1, load: 0.8, check: 0.8 }
const DAY = 86400000
const clip = (z: number) => Math.max(-2, Math.min(2, z))
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2 }
const back = (iso: string, n: number) => isoOf(new Date(new Date(iso + 'T12:00:00').getTime() - n * DAY))

/** Weighted mean fatigue (0..1) of the muscles a plan loads: `load` is lib/muscles.ts loadOfRoutine. null for none. */
export function plannedFatigue(fatigue: Record<string, number> | null | undefined, load: Record<string, number> | null | undefined): number | null {
  let sum = 0, w = 0
  for (const [m, n] of Object.entries(load || {})) if (n >= 1) { sum += (Number(fatigue?.[m]) || 0) * n; w += n }
  return w > 0 ? sum / w : null
}

// One vital against its 14 days before `day`: { v, base, z (raw: positive = higher) } or null. `v` is
// that day's reading, else the day before's (a watch that syncs late).
function vital(days: Days, field: 'sleepMin' | 'rhr' | 'hrv', today: string, floor: (m: number) => number) {
  const read = (d: string) => { const x = Number(days[d]?.[field]); return x > 0 ? x : null }
  const day = [today, back(today, 1)].find(d => read(d) != null)
  if (!day) return null
  const v = read(day) as number
  const xs: number[] = []
  for (let i = 1; i <= BASE_DAYS; i++) { const x = read(back(day, i)); if (x != null) xs.push(x) }
  if (xs.length < BASE_MIN) return null
  const m = median(xs)
  const mad = median(xs.map(x => Math.abs(x - m))) * 1.4826
  return { v, base: m, z: (v - m) / Math.max(mad, floor(m)) }
}

export function readiness(
  days: Days | null | undefined,
  { today = isoOf(new Date()), load = null, check = null }: { today?: string, load?: number | null, check?: number | null } = {},
): Readiness | null {
  const d = days && typeof days === 'object' ? days : {}
  const signals: Signal[] = []
  const s = vital(d, 'sleepMin', today, () => 45)
  if (s) signals.push({ key: 'sleep', v: s.v / 60, base: s.base / 60, z: clip(s.z) })
  const r = vital(d, 'rhr', today, () => 2)
  if (r) signals.push({ key: 'rhr', v: r.v, base: r.base, z: clip(-r.z) })
  const h = vital(d, 'hrv', today, m => m * 0.1)
  if (h) signals.push({ key: 'hrv', v: h.v, base: h.base, z: clip(h.z) })
  if (load != null && Number.isFinite(load)) signals.push({ key: 'load', v: load, base: null, z: clip((0.35 - load) * 4) })
  if (check != null && Number.isFinite(check)) signals.push({ key: 'check', v: check, base: null, z: clip(check - 3) })
  if (signals.length < 2) return null
  const wsum = signals.reduce((a, x) => a + WEIGHT[x.key], 0)
  const mean = signals.reduce((a, x) => a + x.z * WEIGHT[x.key], 0) / wsum
  const score = Math.round(Math.max(0, Math.min(100, 50 + 25 * mean)))
  const level: ReadinessLevel = score >= PUSH_AT ? 'push' : score <= EASY_AT ? 'easy' : 'normal'
  // The two that moved the most, the ones pulling the same way as the level first.
  const reasons = signals.filter(x => Math.abs(x.z) >= 0.5)
    .sort((a, b) => (level === 'push' ? b.z - a.z : level === 'easy' ? a.z - b.z : Math.abs(b.z) - Math.abs(a.z)))
    .slice(0, 2).map(x => ({ key: x.key, good: x.z > 0, v: x.v, base: x.base }))
  return { level, score, reasons, signals }
}
