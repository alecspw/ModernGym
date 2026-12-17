import { describe, it, expect } from 'vitest'
import {
  median, wmedian, theilSen, robustScale, windowOf, gateOf, fitTrend, curveOf, goalWindow, goalDates, prChanceOf,
  ewma, PRESETS, DAY, HORIZON_DAYS, READINESS_CAP,
} from '../../../api/coach/core/forecast.js'
import {
  e1rmForecast, goalTarget, goalForecast, prChance, bodyweightTrend, holdForecast, runForecast, isForecast,
} from './forecast.ts'
import { weightRate } from './bodyweight.js'

const today = '2026-12-01'
const T = Date.parse(today + 'T12:00:00Z')
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
// Sessions every `every` days ending `endAgo` days before today, y from `f(day)` (day 0 = today).
const pts = (n: number, f: (d: number) => number, every = 2.5, endAgo = 0) =>
  Array.from({ length: n }, (_, i) => { const d = -endAgo - (n - 1 - i) * every; return { t: T + d * DAY, y: f(d) } })
const wobble = (d: number) => ((((Math.round(d / 2.5) % 3) + 3) % 3) - 1) * 0.6 // a small deterministic scatter
const e1 = PRESETS.e1rm

describe('robust helpers', () => {
  it('median, weighted median, Theil-Sen and the MAD scale', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(wmedian([1, 2, 3], [1, 1, 5])).toBe(3)
    const { a, b } = theilSen([0, 1, 2, 3, 4], [1, 3, 5, 7, 100]) // one wild point does not move the line
    expect(b).toBeCloseTo(2)
    expect(a).toBeCloseTo(1)
    expect(robustScale([1, 1, 1, 1])).toBe(0)
    expect(robustScale([-1, 1, -1, 1, 0])).toBeCloseTo(1.4826)
  })
})

describe('windowOf and gateOf (hide when too little data)', () => {
  it('names why there is no forecast', () => {
    expect(gateOf([], today, e1)).toBe('few')
    expect(gateOf(pts(5, d => 100 + d), today, e1)).toBe('few')
    expect(gateOf(pts(8, d => 100 + 0.1 * d, 1), today, e1)).toBe('span') // 7 days of data
    expect(gateOf(pts(10, d => 100 + 0.1 * d, 3, 30), today, e1)).toBe('stale')
    expect(gateOf(pts(10, () => 100, 3), today, e1)).toBe('flat')
    expect(gateOf(pts(10, d => 100 + 0.1 * d, 3), today, e1)).toBeNull()
  })
  it('keeps 16 weeks, and restarts after a break of 3 weeks or more', () => {
    const long = pts(80, d => 100 + 0.05 * d, 3)
    expect(windowOf(long, today, e1).every((p: { t: number }) => p.t >= T - 112 * DAY)).toBe(true)
    const broken = [...pts(10, d => 100 + d * 0.1, 3, 40), ...pts(4, d => 95 + d * 0.1, 3)]
    expect(windowOf(broken, today, e1)).toHaveLength(4)
    expect(gateOf(broken, today, e1)).toBe('few')
  })
})

describe('fitTrend', () => {
  const line = pts(24, d => 100 + 0.1 * d + wobble(d))
  const fit = fitTrend(line, { ...e1, today })!
  it('follows a steady trend and never goes past 12 weeks', () => {
    expect(fit.b).toBeCloseTo(0.1, 1)
    expect(fit.changed).toBe(false)
    expect(fit.at(28).y - fit.at(0).y).toBeCloseTo(2.8, 0)
    expect(fit.at(400)).toEqual(fit.at(HORIZON_DAYS))
    expect(fit.horizon).toBe(84)
  })
  it('always carries a band, the trend band inside the session band, widening with the horizon', () => {
    for (const h of [0, 28, 84]) {
      const p = fit.at(h)
      expect(p.lo).toBeLessThan(p.tlo); expect(p.tlo).toBeLessThan(p.y)
      expect(p.y).toBeLessThan(p.thi); expect(p.thi).toBeLessThan(p.hi)
    }
    expect(fit.at(84).thi - fit.at(84).tlo).toBeGreaterThan(fit.at(0).thi - fit.at(0).tlo)
    expect(fit.s).toBeGreaterThanOrEqual(0.01 * fit.a) // the 1 % floor: lucky numbers are no certainty
  })
  it('flattens after a change point instead of projecting old gains', () => {
    const bend = pts(40, d => (d < -42 ? 110 + 0.15 * (d + 42) : 110) + wobble(d))
    const f = fitTrend(bend, { ...e1, today })!
    expect(f.changed).toBe(true)
    expect(f.at(84).y - f.at(0).y).toBeLessThan(1)
    const straight = fitTrend(bend, { ...e1, recentDays: 0, today })!
    expect(straight.at(84).y - straight.at(0).y).toBeGreaterThan(5)
  })
  it('clamps a fast start to the weekly cap', () => {
    const f = fitTrend(pts(10, d => 100 + 1 * d + wobble(d)), { ...e1, today })!
    expect(f.clamped).toBe(true)
    expect(f.b * 7 / f.a).toBeGreaterThan(0.014); expect(f.b * 7 / f.a).toBeLessThan(0.017) // 1.5 %/wk of the level before the clamp
  })
  it('reads holds and runs on a log scale', () => {
    const f = fitTrend(pts(10, d => 60 * Math.exp(0.004 * d) + wobble(d)), { ...PRESETS.hold, today })!
    expect(f.scale).toBe('log')
    expect(f.at(0).y).toBeGreaterThan(55)
  })
  it('curveOf draws 8 weeks in weekly steps', () => {
    const c = curveOf(fit, today)
    expect(c.map(p => p.h)).toEqual([0, 7, 14, 21, 28, 35, 42, 49, 56])
    expect(curveOf(null, today)).toEqual([])
  })
})

describe('goalWindow and goalDates', () => {
  const fit = fitTrend(pts(24, d => 100 + 0.1 * d + wobble(d)), { ...e1, today })!
  it('gives a range that holds the likely date', () => {
    const w = goalWindow(fit, 103)!
    expect(w.status).toBe('range')
    expect(w.earliest!).toBeLessThanOrEqual(w.likely!)
    expect(w.likely!).toBeLessThanOrEqual(w.latest!)
    expect(w.likely).toBeGreaterThan(20); expect(w.likely).toBeLessThan(40)
    expect(goalDates(w, today)!.likely).toBe(iso(T + w.likely! * DAY))
  })
  it('never dates past 12 weeks', () => {
    expect(goalWindow(fit, 150)!.status).toBe('far')
    const edge = goalWindow(fit, 108.5)!
    if (edge.status === 'range') expect(edge.latest ?? 0).toBeLessThanOrEqual(84)
  })
  it('says no for a flat or falling trend, and reads lower-is-better', () => {
    const down = fitTrend(pts(24, d => 100 - 0.1 * d + wobble(d)), { ...e1, today })!
    expect(goalWindow(down, 110)!.status).toBe('no')
    expect(goalWindow(down, 97, { lower: true })!.status).toBe('range')
    expect(goalWindow(null, 100)).toBeNull()
  })
})

describe('prChanceOf', () => {
  const fit = fitTrend(pts(24, d => 100 + 0.1 * d + wobble(d)), { ...e1, today })!
  it('is about even at the current level, hidden outside 10-90 %', () => {
    const c = prChanceOf(fit, fit.at(0).y)!
    expect(c.p).toBeCloseTo(0.5, 1)
    expect(c.shown).toBe(50)
    expect(prChanceOf(fit, fit.at(0).y * 1.2)!.shown).toBeNull()
    expect(prChanceOf(fit, 0)).toBeNull()
  })
  it('readiness moves the chance by at most half a residual scale', () => {
    const best = fit.at(0).y, hi = prChanceOf(fit, best, 100)!.p, lo = prChanceOf(fit, best, 0)!.p
    expect(hi).toBeGreaterThan(lo)
    expect(hi).toBeCloseTo(0.6915, 3) // Phi(READINESS_CAP) at the current level
    expect(READINESS_CAP).toBe(0.5)
    expect(prChanceOf(fit, best, 1000)!.p).toBeCloseTo(hi, 10)
  })
})

describe('ewma', () => {
  it('smooths with a time-aware weight and keeps the length', () => {
    const p = pts(5, d => (d === 0 ? 110 : 100), 1)
    const e = ewma(p)
    expect(e).toHaveLength(5)
    expect(e[0]!.y).toBe(100)
    expect(e[4]!.y).toBeCloseTo(100 + (1 - Math.exp(-0.1)) * 10)
  })
})

// --- App glue -------------------------------------------------------------------------------
const bench = (n: number, every = 2.5) => ({
  unit: 'kg',
  workouts: pts(n, d => 80 + 0.06 * d + wobble(d) / 3, every).map((p, i) => ({
    id: 'w' + i, d: iso(p.t), start: p.t, entries: [{ id: 'bench', target: { mode: 'reps' }, sets: [{ w: Math.round(p.y * 2) / 2, r: 5, done: true }] }],
  })),
})

describe('app forecasts', () => {
  it('e1rmForecast hides below the minimum and shows above it', () => {
    expect(e1rmForecast(bench(3), 'bench', today)).toEqual({ hidden: 'few' })
    const f = e1rmForecast(bench(24), 'bench', today)
    expect(isForecast(f)).toBe(true)
    if (isForecast(f)) { expect(f.n).toBeGreaterThanOrEqual(6); expect(f.best).toBeGreaterThan(80) }
  })
  it('goalTarget uses the goal, else the next round number', () => {
    expect(goalTarget({ liftGoals: { bench: { w: 120 } } }, 'bench', 100)).toBe(120)
    expect(goalTarget({}, 'bench', 101)).toBe(110)
    expect(goalTarget({ unit: 'lb' }, 'bench', 225)).toBe(240)
  })
  it('goalForecast and prChance read the same fit; null when hidden', () => {
    expect(goalForecast(bench(3), 'bench', today)).toBeNull()
    const g = goalForecast(bench(24), 'bench', today)!
    expect(g.target).toBeGreaterThan(0)
    expect(prChance(bench(3), 'bench', today)).toBeNull()
    expect(prChance(bench(24), 'bench', today)).not.toBeNull()
  })
  it('bodyweightTrend: a smoothed line, a forecast whose sign is the rate\'s, and a goal range', () => {
    const bw = Array.from({ length: 30 }, (_, i) => ({ d: iso(T - (29 - i) * DAY), w: 85 - 0.05 * i + ((i % 3) - 1) * 0.2 }))
    const r = bodyweightTrend({ bodyweight: bw, targetW: 83 }, today)!
    expect(r.line).toHaveLength(30)
    expect(isForecast(r.forecast)).toBe(true)
    const rate = weightRate(bw, { now: Date.parse(today + 'T12:00:00') })
    if (isForecast(r.forecast)) expect(Math.sign(r.forecast.fit.b)).toBe(Math.sign(rate.perWeek!))
    expect(r.goal!.window!.status).toBe('range')
    expect(bodyweightTrend({}, today)).toBeNull()
  })
  it('hold and run forecasts hide without data', () => {
    expect(holdForecast({ workouts: [] }, 'plank', today)).toEqual({ hidden: 'few' })
    expect(runForecast({ workouts: [] }, today)).toEqual({ hidden: 'few' })
  })
})
