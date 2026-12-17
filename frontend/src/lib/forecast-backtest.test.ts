// Rolling-origin backtest of the forecast engine on synthetic histories (HANDOFF-analytics-plan 2.3).
// Deterministic (seeded). Prints the metrics table; the acceptance bars are the plan's, not to be loosened.
import { describe, it, expect } from 'vitest'
import { fitTrend, gateOf, goalWindow, prChanceOf, PRESETS, DAY, HORIZON_DAYS } from '../../../api/coach/core/forecast.js'
import { weightRate } from './bodyweight.js'
import { PROFILES, BW_PROFILES, START, synthLift, synthWeight } from './fixtures/synth-history.ts'
import type { Pt } from './fixtures/synth-history.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const HS = [14, 28, 56, 84]
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : NaN }
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : NaN }
const mean = (a: number[]) => a.reduce((p, c) => p + c, 0) / (a.length || 1)
const day = (t: number) => Math.round((t - START) / DAY)
const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10)

// The old projectGoal line: OLS over the last 12 weeks, at least 4 points, extended h days.
function olsAt(pts: Pt[], t: number, h: number): number | null {
  const w = pts.filter(p => p.t >= t - 84 * DAY && p.t <= t)
  if (w.length < 4) return null
  const xs = w.map(p => (p.t - t) / DAY), mx = mean(xs), my = mean(w.map(p => p.y))
  const sxx = xs.reduce((p, x) => p + (x - mx) ** 2, 0)
  const b = xs.reduce((p, x, i) => p + (x - mx) * (w[i]!.y - my), 0) / sxx
  return my + b * (h - mx)
}

const lifts = PROFILES.flatMap(p => SEEDS.map(s => ({ p, s, ...synthLift(p, s) })))
const o = PRESETS.e1rm
const apeBy: Record<number, number[]> = { 14: [], 28: [], 56: [], 84: [] }
const err = { fit: { trend: [] as number[], flat: [] as number[] }, last: { trend: [] as number[], flat: [] as number[] }, ols: { trend: [] as number[], flat: [] as number[] } }
const cover: Record<string, number[]> = {}
const goalBy: Record<string, { in: number; n: number; shown: number; sin: number }> = {}
const goal = { hit: 0, n: 0, inRange: 0, shown: 0, shownIn: 0, said: 0, saidOk: 0, widths: [] as number[], shifts: [] as number[] }
const pr = { p: [] as number[], y: [] as number[], pr0: [] as number[], ready: [] as number[] }

for (const { p, pts, truth } of lifts) {
  for (let i = 0; i < pts.length; i++) {
    const t = pts[i]!.t, upto = pts.slice(0, i + 1)
    const d = day(t)
    const fit = fitTrend(upto, { ...o, today: t })
    if (!fit) continue
    const flat = p === 'plateau' && d >= 84
    for (const h of HS) {
      const target = truth(d + h)
      const yh = fit.at(h)
      apeBy[h]!.push(Math.abs(yh.y - target) / target)
      if (h === 28 || h === 56) {
        const lastv = upto[i]!.y, ols = olsAt(upto, t, h)
        const k = flat ? 'flat' : 'trend'
        err.fit[k].push(Math.abs(yh.y - target) / target)
        err.last[k].push(Math.abs(lastv - target) / target)
        if (ols != null) err.ols[k].push(Math.abs(ols - target) / target); else err.ols[k].push(Math.abs(lastv - target) / target)
      }
      const obs = pts.find(q => Math.abs(q.t - (t + h * DAY)) <= 2 * DAY)
      if (obs) (cover[p] ||= []).push(obs.y >= yh.lo && obs.y <= yh.hi ? 1 : 0)
    }
    // Goal dates: 2, 4 and 6 % above the current latent strength. k: the true crossing (days, Infinity if not in a year).
    for (const up of [1.02, 1.04, 1.06]) {
      const target = truth(d) * up
      let k = Infinity
      for (let x = 1; x <= 365; x++) if (truth(d + x) >= target) { k = x; break }
      const gw = goalWindow(fit, target)!
      const gp = (goalBy[p] ||= { in: 0, n: 0, shown: 0, sin: 0 })
      // What the UI promises: a shown range [earliest, latest] (latest null = "likely after <earliest>") holds
      // the true date; "more than 12 weeks" / "not at this rate" hold when the true date is past 84 days.
      if (gw.status === 'range') {
        const inside = k >= gw.earliest! && k <= (gw.latest ?? Infinity)
        goal.shown++; gp.shown++; if (inside) { goal.shownIn++; gp.sin++ }
        goal.widths.push(Math.min(gw.latest ?? HORIZON_DAYS, HORIZON_DAYS) - gw.earliest!)
        if (k <= HORIZON_DAYS) { if (inside) { goal.inRange++; gp.in++ } }
      } else { goal.said++; if (k > HORIZON_DAYS) goal.saidOk++ }
      if (k <= HORIZON_DAYS) {
        goal.n++; gp.n++
        if (gw.likely != null && Math.abs(gw.likely - k) <= 14) goal.hit++
      }
      if (i % 6 === 0 && gw.likely != null && i >= 3) { // one outlier: +10 % on the third-latest session
        const bad = upto.map((q, j) => (j === i - 2 ? { ...q, y: q.y * 1.1 } : q))
        const f2 = fitTrend(bad, { ...o, today: t })
        const g2 = f2 && goalWindow(f2, target)
        if (g2?.likely != null) goal.shifts.push(Math.abs(g2.likely - gw.likely)) // both dates within the horizon
      }
    }
    // PR chance for the next session.
    if (i + 1 < pts.length) {
      const best = Math.max(...upto.map(q => q.y))
      const hit = pts[i + 1]!.y > best ? 1 : 0
      const c = prChanceOf(fit, best, null)!
      pr.p.push(c.p); pr.y.push(hit)
      const e = pts[i + 1]!.y / truth(day(pts[i + 1]!.t)) - 1
      pr.ready.push(prChanceOf(fit, best, 50 + 25 * Math.max(-1, Math.min(1, e / 0.02)) * 0.7)!.p)
    }
  }
}
const rate = mean(pr.y)
const brier = (p: number[]) => mean(p.map((x, i) => (x - pr.y[i]!) ** 2))
const bins = [0, 1, 2, 3, 4].map(b => { const ix = pr.p.map((x, i) => i).filter(i => Math.min(4, Math.floor(pr.p[i]! * 5)) === b); return { bin: b, n: ix.length, pred: mean(ix.map(i => pr.p[i]!)), obs: mean(ix.map(i => pr.y[i]!)) } })

// Body weight.
const bw = { ape: [] as number[], sign: 0, signN: 0, ape56: [] as number[] }
for (const p of BW_PROFILES) for (const s of SEEDS) {
  const { pts, truth } = synthWeight(p, s)
  for (let i = 0; i < pts.length; i++) {
    const t = pts[i]!.t, upto = pts.slice(0, i + 1)
    const fit = fitTrend(upto, { ...PRESETS.bodyweight, today: t })
    if (!fit) continue
    const d = day(t)
    bw.ape.push(Math.abs(fit.at(28).y - truth(d + 28)) / truth(d + 28))
    bw.ape56.push(Math.abs(fit.at(56).y - truth(d + 56)) / truth(d + 56))
    const arr = upto.slice(-30).map(q => ({ d: isoOf(q.t), w: q.y }))
    const r = weightRate(arr, { now: Date.parse(isoOf(t) + 'T12:00:00') })
    if (r.enough && Math.abs(r.perWeek!) > fit.s / 4) { bw.signN++; if (Math.sign(r.perWeek!) === Math.sign(fit.b)) bw.sign++ }
  }
}

const cov = Object.fromEntries(Object.entries(cover).map(([k, v]) => [k, mean(v)]))
const pooled = mean(Object.values(cover).flat())
const mae = (k: 'fit' | 'last' | 'ols', g: 'trend' | 'flat') => mean(err[k][g])
const table = {
  'e1RM median APE 14/28/56/84 d (%)': HS.map(h => (med(apeBy[h]!) * 100).toFixed(2)).join(' / '),
  'MAE vs last value, trending (fit / last / OLS, %)': ['fit', 'last', 'ols'].map(k => (mae(k as 'fit', 'trend') * 100).toFixed(2)).join(' / '),
  'MAE vs last value, flat (fit / last / OLS, %)': ['fit', 'last', 'ols'].map(k => (mae(k as 'fit', 'flat') * 100).toFixed(2)).join(' / '),
  'Band coverage pooled / worst profile': `${(pooled * 100).toFixed(1)} % / ${Object.entries(cov).sort((a, b) => a[1] - b[1])[0]!.join(' ')}`.replace(/(\d\.\d{3})\d+/, (m) => (+m * 100).toFixed(1) + ' %'),
  'Goal: shown ranges holding the true date': `${goal.shownIn}/${goal.shown} = ${(goal.shownIn / goal.shown * 100).toFixed(1)} %`,
  'Goal: true dates within 84 d inside a shown range (reported, not gated)': `${goal.inRange}/${goal.n} = ${(goal.inRange / goal.n * 100).toFixed(1)} %`,
  'Goal: "more than 12 weeks" / "not at this rate" right': `${goal.saidOk}/${goal.said} = ${(goal.saidOk / goal.said * 100).toFixed(1)} %`,
  'Goal: range width median / p90 (days, within 84)': `${med(goal.widths)} / ${pct(goal.widths, 0.9)}`,
  'Goal: likely date within 14 d (reported, not gated)': `${goal.hit}/${goal.n} = ${(goal.hit / goal.n * 100).toFixed(1)} %`,
  'Goal by profile (shown holding / within-84 inside)': Object.entries(goalBy).map(([k, v]) => `${k} ${(v.sin / v.shown * 100).toFixed(0)}/${(v.in / v.n * 100).toFixed(0)}`).join(', '),
  'Outlier date shift (median / p90 / max days, n)': `${med(goal.shifts)} / ${pct(goal.shifts, 0.9)} / ${Math.max(0, ...goal.shifts)} (${goal.shifts.length})`,
  'PR chance Brier (model / base rate / with readiness)': `${brier(pr.p).toFixed(4)} / ${(rate * (1 - rate)).toFixed(4)} / ${mean(pr.ready.map((x, i) => (x - pr.y[i]!) ** 2)).toFixed(4)}`,
  'PR reliability (bin: n pred obs)': bins.map(b => `${b.bin}:${b.n} ${b.pred.toFixed(2)} ${b.obs.toFixed(2)}`).join(' | '),
  'Body weight median APE 28 d / 56 d (%)': `${(med(bw.ape) * 100).toFixed(2)} / ${(med(bw.ape56) * 100).toFixed(2)}`,
  'Body weight sign agrees with weightRate': `${bw.sign}/${bw.signN}`,
}

describe('forecast backtest', () => {
  it('meets the plan bars', () => {
    console.log('\nFORECAST BACKTEST\n' + Object.entries(table).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n' + Object.entries(cov).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(', '))
    expect(med(apeBy[28]!)).toBeLessThanOrEqual(0.02)
    expect(med(apeBy[56]!)).toBeLessThanOrEqual(0.035)
    expect(med(apeBy[84]!)).toBeLessThanOrEqual(0.05)
    expect(mae('fit', 'trend')).toBeLessThanOrEqual(mae('last', 'trend') * 0.9)
    expect(mae('fit', 'flat')).toBeLessThanOrEqual(mae('last', 'flat') * 1.05)
    expect(pooled).toBeGreaterThanOrEqual(0.72); expect(pooled).toBeLessThanOrEqual(0.88)
    for (const v of Object.values(cov)) expect(v).toBeGreaterThanOrEqual(0.6)
    expect(goal.shownIn / goal.shown).toBeGreaterThanOrEqual(0.7)
    expect(goal.saidOk / goal.said).toBeGreaterThanOrEqual(0.7)
    expect(med(goal.widths)).toBeLessThanOrEqual(42)
    expect(med(goal.shifts)).toBeLessThanOrEqual(14)
    expect(pct(goal.shifts, 0.9)).toBeLessThanOrEqual(28)
    expect(brier(pr.p)).toBeLessThanOrEqual(0.2)
    expect(brier(pr.p)).toBeLessThan(rate * (1 - rate))
    expect(mean(pr.ready.map((x, i) => (x - pr.y[i]!) ** 2))).toBeLessThanOrEqual(brier(pr.p) + 1e-9)
    expect(med(bw.ape)).toBeLessThanOrEqual(0.008)
    expect(bw.sign).toBe(bw.signN)
    expect(gateOf([], '2026-01-01')).toBe('few')
  })
})
