// @vitest-environment happy-dom
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { useStore } from './useStore.js'
import { useCircuit, circuitUnitAt, restoreCircuit } from './useCircuit.js'
import { useUI } from './useUI.js'
import { buildCompletedWorkout } from '../lib/finish-workout.ts'
import { buildLiveActivity } from '../lib/live-activity.js'
import { watchRestTimer } from '../lib/watch-sync.ts'
import { PREP_SEC } from '../lib/circuit.js'

const hrNow = vi.hoisted(() => ({ v: null }))
vi.mock('../lib/phone-workout.js', async orig => ({ ...(await orig()), liveHeartRate: () => hrNow.v }))

const original = useStore.getState()
const entry = (id, sg, cfg, sets, target = {}) => ({ id, sg, target: { mode: 'reps', reps: 10, sg, sgCircuit: cfg, ...target }, sets })
const rows = (n, extra = {}) => Array.from({ length: n }, () => ({ w: 0, r: 10, done: false, ...extra }))

function seed(cfg, entries) {
  useStore.setState({ S: { ...original.S, sound: false, spokenCues: false, workouts: [], active: { id: 'w1', name: 'Burner', start: Date.now(), d: '2026-11-06', cur: 0, entries } } })
}

describe('the circuit player\'s clock', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); useCircuit.getState().reset() })
  afterEach(() => { useCircuit.getState().reset(); useUI.getState().stopRest(); vi.useRealTimers(); useStore.setState({ S: original.S }) })

  it('finds the circuit around an entry, and nothing for a plain superset', () => {
    const cfg = { mode: 'emom', every: 60, count: 4 }
    seed(cfg, [entry('a', 'g', cfg, rows(2)), entry('b', 'g', cfg, rows(2)), { id: 'c', sg: 'h', target: { sg: 'h' }, sets: rows(1) }, { id: 'd', sg: 'h', target: { sg: 'h' }, sets: rows(1) }])
    expect(circuitUnitAt(useStore.getState().S.active, 1)).toMatchObject({ unit: [0, 1], sg: 'g', cfg })
    expect(circuitUnitAt(useStore.getState().S.active, 2)).toBe(null)
  })

  it('writes each station into the session as the clock runs, and the result at the end', () => {
    const cfg = { mode: 'emom', every: 60, count: 2 }
    seed(cfg, [entry('a', 'g', cfg, rows(1)), entry('b', 'g', cfg, rows(1))])
    useUI.getState().startRest(90)
    const c = useCircuit.getState()
    c.openAt(0)
    expect(useCircuit.getState().open).toBe(true)
    c.start()
    // one clock at a time
    expect(useUI.getState().timer).toBe(null)
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 20_000)
    useCircuit.getState().done()          // the split of interval 1
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 61_000)
    useCircuit.getState().tick()
    let A = useStore.getState().S.active
    expect(A.entries[0].sets[0]).toMatchObject({ done: true, r: 10 })
    expect(A.cur).toBe(1)
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 121_000)
    useCircuit.getState().tick()
    A = useStore.getState().S.active
    expect(A.entries[1].sets[0].done).toBe(true)
    expect(A.circuits).toHaveLength(1)
    expect(A.circuits[0]).toMatchObject({ mode: 'emom', rounds: 1, ids: ['a', 'b'], ended: 'done' })
    expect(useCircuit.getState().result.rounds).toBe(1)
    // and the saved workout keeps it
    const w = buildCompletedWorkout(A, { end: Date.now() })
    expect(w.circuits[0].mode).toBe('emom')
  })

  it('asks for the reps of the station the AMRAP cap caught, then saves them', () => {
    const cfg = { mode: 'amrap', cap: 60 }
    seed(cfg, [entry('a', 'g', cfg, rows(1, { r: 5 }), { reps: 5 }), entry('b', 'g', cfg, rows(1, { r: 5 }), { reps: 5 })])
    const c = useCircuit.getState()
    c.openAt(0); c.start()
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000)
    useCircuit.getState().tick()
    for (let k = 1; k <= 3; k++) { vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + k * 15_000); useCircuit.getState().done() }
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 61_000)
    useCircuit.getState().tick()
    expect(useCircuit.getState().ask).toEqual({ m: 1 })
    // Start the clock from a watch meanwhile: the score is asked first, nothing starts or is lost.
    const ran = useCircuit.getState().run
    expect(useCircuit.getState().startAt(0)).toBe(false)
    expect(useCircuit.getState().run).toBe(ran)
    expect(useCircuit.getState().ask).toEqual({ m: 1 })
    useCircuit.getState().finish(3)
    const A = useStore.getState().S.active
    expect(A.circuits[0]).toMatchObject({ rounds: 1, extra: 5 + 3 })
    expect(A.entries[1].sets.map(s => s.r)).toEqual([5, 3])
    // nothing owed: unticked rows are gone
    expect(A.entries.every(e => e.sets.every(s => s.done))).toBe(true)
  })

  it('comes back after a reload where the clock is', () => {
    const cfg = { mode: 'intervals', work: 20, rest: 10, rounds: 3 }
    seed(cfg, [entry('a', 'g', cfg, rows(3), { mode: 'time', sec: 20 })])
    useCircuit.getState().openAt(0); useCircuit.getState().start()
    const saved = localStorage.getItem('gym_circuit_v1')
    useCircuit.setState({ run: null })
    localStorage.setItem('gym_circuit_v1', saved)
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 45_000)
    expect(restoreCircuit()).toBe(true)
    const A = useStore.getState().S.active
    // two work intervals ran while the page was gone (0-20, 30-50 s: the second still runs)
    expect(A.entries[0].sets.filter(s => s.done).length).toBe(1)
    expect(A.entries[0].sets[0].sec).toBe(20)
  })

  it('a run kept by an older app (no id) gets one when it comes back, for the watches to name', () => {
    const cfg = { mode: 'intervals', work: 20, rest: 10, rounds: 3 }
    seed(cfg, [entry('a', 'g', cfg, rows(3), { mode: 'time', sec: 20 })])
    useCircuit.getState().openAt(0); useCircuit.getState().start()
    const { id, ...old } = JSON.parse(localStorage.getItem('gym_circuit_v1'))
    expect(Number.isFinite(id)).toBe(true)
    useCircuit.setState({ run: null })
    localStorage.setItem('gym_circuit_v1', JSON.stringify(old))
    expect(restoreCircuit()).toBe(true)
    expect(Number.isFinite(useCircuit.getState().run.id)).toBe(true)
    expect(Number.isFinite(JSON.parse(localStorage.getItem('gym_circuit_v1')).id)).toBe(true)
  })

  it('the Lock Screen and the watch count the circuit\'s rests', () => {
    const cfg = { mode: 'intervals', work: 20, rest: 10, rounds: 2 }
    seed(cfg, [entry('a', 'g', cfg, rows(2), { mode: 'time', sec: 20 })])
    useCircuit.getState().openAt(0); useCircuit.getState().start()
    const run = useCircuit.getState().run
    // get ready is a rest
    expect(watchRestTimer(null, run)).toEqual({ endsAt: 1_000_000 + PREP_SEC * 1000, total: PREP_SEC })
    // #1149, #1165: a paused get-ready says it is paused, so the watch holds its countdown instead of ending it
    useCircuit.getState().pause()
    expect(watchRestTimer(null, useCircuit.getState().run)).toMatchObject({ paused: true, left: PREP_SEC })
    useCircuit.getState().resume()
    let live = buildLiveActivity(useStore.getState().S, null, { circuit: run })
    expect(live.state.restEndsAt).toBe(1_000_000 + PREP_SEC * 1000)
    vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 1000)
    useCircuit.getState().tick()
    const work = useCircuit.getState().run
    live = buildLiveActivity(useStore.getState().S, null, { circuit: work })
    expect(live.state).toMatchObject({ holdKind: 'hold', holdEndsAt: 1_000_000 + PREP_SEC * 1000 + 20_000, restEndsAt: null })
    // a work interval is not a rest on the watch
    expect(watchRestTimer({ endsAt: 5 }, work)).toBe(null)
    expect(watchRestTimer({ endsAt: 5 }, null)).toEqual({ endsAt: 5 })
  })

  it('a finish with the clock still going stops it and keeps what was done', () => {
    const cfg = { mode: 'circuit', rounds: 3 }
    seed(cfg, [entry('a', 'g', cfg, rows(3))])
    useCircuit.getState().openAt(0); useCircuit.getState().start()
    useCircuit.getState().done()                    // go now
    vi.setSystemTime(1_000_030); useCircuit.getState().done()   // round 1 done
    useCircuit.getState().wrapUp()
    const A = useStore.getState().S.active
    expect(A.circuits[0]).toMatchObject({ rounds: 1, ended: 'stopped' })
    expect(A.entries[0].sets.length).toBe(1)
  })
})

describe('a treadmill run on the circuit clock', () => {
  const cfg = { mode: 'segments', segs: [{ k: 'warm', sec: 60, speed: 5, incline: 0 }, { k: 'run', sec: null, speed: 9, incline: 1 }] }
  const T0 = 1_000_000
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0); useCircuit.getState().reset() })
  afterEach(() => { useCircuit.getState().reset(); vi.useRealTimers(); useStore.setState({ S: original.S }) })

  it('writes the blocks as cardio rows, splits one when the speed changes, and keeps the open one on stop', () => {
    seed(cfg, [entry('0685', 'g', cfg, [{ min: 0, speed: 0, done: false }], { mode: 'cardio' })])
    const c = useCircuit.getState()
    c.openAt(0); c.start()
    vi.setSystemTime(T0 + PREP_SEC * 1000 + 61_000)
    useCircuit.getState().tick()          // warm-up done, the open run begins
    expect(useStore.getState().S.active.entries[0].sets[0]).toMatchObject({ done: true, min: 1, speed: 5 })
    vi.setSystemTime(T0 + PREP_SEC * 1000 + 61_000 + 120_000)
    useCircuit.getState().adjustSeg({ speed: 10 })
    vi.setSystemTime(T0 + PREP_SEC * 1000 + 61_000 + 180_000)
    useCircuit.getState().stop()
    const A = useStore.getState().S.active
    expect(A.entries[0].sets.map(s => [s.min, s.speed, s.incline])).toEqual([[1, 5, undefined], [2, 9, 1], [1, 10, 1]])
    expect(A.circuits[0]).toMatchObject({ mode: 'segments', ended: 'stopped' })
    expect(useCircuit.getState().ask).toBe(null)
  })
})

describe('heart-rate zones counted during a run', () => {
  const cfg = { mode: 'segments', segs: [{ k: 'run', sec: null, speed: 9, incline: 0 }] }
  const T0 = 1_000_000
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0); useCircuit.getState().reset(); hrNow.v = { bpm: 150, at: T0 } })
  afterEach(() => { hrNow.v = null; useCircuit.getState().reset(); vi.useRealTimers(); useStore.setState({ S: original.S }) })

  const start = birthYear => {
    seed(cfg, [entry('0685', 'g', cfg, [{ min: 0, speed: 0, done: false }], { mode: 'cardio' })])
    useStore.setState({ S: { ...useStore.getState().S, birthYear } })
    useCircuit.getState().openAt(0); useCircuit.getState().start()
  }
  it('adds the seconds a reading holds to its zone, once a second, and keeps them in the saved run', () => {
    start(new Date().getFullYear() - 30)       // 150 bpm is zone 4
    for (let s = 1; s <= 20; s++) { vi.setSystemTime(T0 + s * 1000); useCircuit.getState().tick() }
    const z = useCircuit.getState().run.hr.ms
    expect(z[3]).toBeGreaterThanOrEqual(18000)
    expect(z[3]).toBeLessThanOrEqual(20000)
    expect(JSON.parse(localStorage.getItem('gym_circuit_v1')).hr.ms[3]).toBe(z[3])
  })
  it('counts nothing without a birth year or a reading', () => {
    start(undefined)
    for (let s = 1; s <= 5; s++) { vi.setSystemTime(T0 + s * 1000); useCircuit.getState().tick() }
    expect(useCircuit.getState().run.hr).toBeUndefined()
    useCircuit.getState().reset(); hrNow.v = null
    start(new Date().getFullYear() - 30)
    vi.setSystemTime(T0 + 5000); useCircuit.getState().tick()
    expect(useCircuit.getState().run.hr).toBeUndefined()
  })
})
