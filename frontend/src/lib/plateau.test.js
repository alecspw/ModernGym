import { describe, expect, it } from 'vitest'
import { plateaus, activePlateaus, plateauFor, snoozePlateau } from './plateau.js'
import { overAndTired } from './fatigue-warning.js'

const today = '2026-12-16'
const day = n => new Date(Date.parse(today + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10)
const wk = (n, w, reps) => ({ id: 'w' + n + w, d: day(n), entries: [{ id: 'bench', sets: [{ w, r: reps, done: true }] }] })
const S = ws => ({ unit: 'kg', workouts: ws })

describe('plateaus', () => {
  it('flags a flat lift with a rep-range suggestion', () => {
    const r = plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 100, 5)]), { today })
    expect(r).toHaveLength(1)
    expect(r[0].exId).toBe('bench')
    expect(r[0].suggestion.kind).toBe('range')
  })
  it('says when the best was set, how many sessions followed, and gives the series with the best marked', () => {
    // Out of order on purpose: the series is chronological whatever order the log is in.
    const r = plateaus(S([wk(8, 100, 5), wk(40, 100, 5), wk(30, 105, 5), wk(2, 100, 5), wk(15, 102, 5)]), { today })
    expect(r[0].metric).toBe('e1rm')
    expect(r[0].since).toBe(day(30))
    expect(r[0].after).toBe(3)
    expect(r[0].series.map(p => p.d)).toEqual([day(40), day(30), day(15), day(8), day(2)])
    expect(r[0].bestAt).toBe(1)
    expect(r[0].series[r[0].bestAt].y).toBe(r[0].score)
  })
  it('sorts by the longest stall, then by the most sessions without a new best', () => {
    const row = (n, id, w) => ({ id: 'x' + n + id, d: day(n), entries: [{ id, sets: [{ w, r: 5, done: true }] }] })
    const ws = [40, 30, 15, 8, 2].flatMap(n => [row(n, 'bench', 100), row(n, 'squat', 100)]).concat([row(10, 'squat', 100), row(5, 'squat', 100)])
    const r = plateaus(S(ws), { today })
    expect(r.map(p => p.exId)).toEqual(['squat', 'bench'])
  })
  it('ignores a lift that improved recently or has too few sessions', () => {
    expect(plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 105, 5)]), { today })).toEqual([])
    expect(plateaus(S([wk(40, 100, 5), wk(15, 100, 5), wk(2, 100, 5)]), { today })).toEqual([])
    expect(plateaus(S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 110, 5)]), { today })).toEqual([])
  })
  it('answers the same for the same state (cached), and a changed state is worked out again', () => {
    const a = S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 100, 5)])
    expect(plateaus(a, { today })).toBe(plateaus(a, { today }))
    expect(plateaus({ ...a, workouts: [...a.workouts, wk(1, 120, 5)] }, { today })).toEqual([])
  })
  it('overAndTired gives the same answer with a shared memo', () => {
    const a = S([wk(2, 100, 5)])
    const memo = {}
    for (const ids of [['bench'], ['squat'], ['bench', 'squat']]) expect(overAndTired(a, ids, { today, memo })).toEqual(overAndTired(a, ids, { today }))
  })
  it('ignores warm-up rows when judging progress', () => {
    const wu = (n, w) => ({ id: 'u' + n, d: day(n), entries: [{ id: 'bench', sets: [{ w: 140, r: 5, done: true, warmup: true }, { w, r: 5, done: true }] }] })
    const r = plateaus(S([wu(40, 100), wu(30, 100), wu(15, 100), wu(8, 100), wu(2, 100)]), { today })
    expect(r).toHaveLength(1)
    expect(r[0].best).toBeLessThan(140)
  })
})

describe('plateau snooze', () => {
  const flat = () => S([wk(40, 100, 5), wk(30, 100, 5), wk(15, 100, 5), wk(8, 100, 5), wk(2, 100, 5)])
  it('hides a snoozed lift while it stays stuck', () => {
    const s = flat()
    const p = plateauFor(s, 'bench', { today })
    expect(p).toBeTruthy()
    snoozePlateau(s, p)
    expect(s.plateauSnooze.bench).toBe(p.score)
    expect(activePlateaus(s, { today })).toEqual([])
    expect(plateauFor(s, 'bench', { today })).toBeNull()
  })
  it('shows it again once it improved and stalled at a higher level', () => {
    const s = { ...flat(), plateauSnooze: { bench: 90 } }
    expect(activePlateaus(s, { today })).toHaveLength(1)
  })
  it('keeps other lifts and tolerates a missing or broken snooze map', () => {
    expect(activePlateaus({ ...flat(), plateauSnooze: { squat: 200 } }, { today })).toHaveLength(1)
    expect(activePlateaus({ ...flat(), plateauSnooze: 'x' }, { today })).toHaveLength(1)
  })
})
