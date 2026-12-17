// The analytics on a big log (HANDOFF-analytics-plan section 4): 1,200 workouts over 30 lifts, in Node.
import { describe, it, expect } from 'vitest'
import { synthLift, PROFILES, START, DAY } from './fixtures/synth-history.ts'
import { e1rmSeries } from './onerm.ts'
import { e1rmForecast, isForecast } from './forecast.ts'
import { plateaus } from './plateau.js'

const DENSE = PROFILES.filter(p => p !== 'sparse') // the sparse profile has fewer than 40 sessions
const ids = Array.from({ length: 30 }, (_, i) => String(1000 + i))
const iso = t => new Date(t).toISOString().slice(0, 10)
// 30 lifts x 40 sessions, every point a synthetic session best (8 reps: e1RM = w x 1.27 by Epley).
const workouts = ids.flatMap((id, k) => synthLift(DENSE[k % DENSE.length], k + 1).pts.slice(-40)
  .map((p, i) => ({ id: id + '-' + i, d: iso(p.t), entries: [{ id, sets: [{ w: Math.round(p.y / 1.27 * 4) / 4, r: 8, done: true }] }] })))
  .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
const today = iso(Math.max(...workouts.map(w => Date.parse(w.d + 'T12:00:00Z'))) + DAY)
const S = { unit: 'kg', workouts, routines: [], bodyweight: [] }
const ms = fn => { const t0 = performance.now(); const r = fn(); return [performance.now() - t0, r] }

// Timing budgets hold exactly on CI; a busy dev machine (Windows, a parallel run) gets PERF_SLACK times them (default 3).
const SLACK = process.env.CI ? 1 : Number(process.env.PERF_SLACK) || 3

describe('analytics on 1,200 workouts', () => {
  it('has the size it claims', () => { expect(workouts.length).toBe(1200); expect(START).toBeGreaterThan(0) })
  it('e1RM series plus forecast for 30 exercises under 400 ms (about 50 ms alone; headroom for full-suite load)', () => {
    const [t, shown] = ms(() => ids.map(id => (e1rmSeries(S, id), e1rmForecast(S, id, today))).filter(isForecast).length)
    console.log('e1rm series + forecast x30:', Math.round(t), 'ms,', shown, 'forecasts')
    expect(shown).toBeGreaterThan(0)
    expect(t).toBeLessThan(400 * SLACK)
  })
  it('plateaus() under 300 ms', () => {
    const [t] = ms(() => plateaus(S, { today }))
    console.log('plateaus:', Math.round(t), 'ms')
    expect(t).toBeLessThan(300 * SLACK)
  })
})
