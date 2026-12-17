// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { withUndo, takeOut, restoreKept, UNDO_MS } from './undo.js'
import { canCancelEmpty, discardActiveWorkout, offerStartUndo } from './cancel-workout.js'
import { deleteRoutineWithUndo } from './routine-undo.js'
import { mergeStates } from './sync-merge.ts'

vi.mock('./sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn() }))
vi.mock('./api.js', () => ({ api: vi.fn(() => Promise.resolve({})), beacon: vi.fn(), appBase: () => '/' }))

const clone = v => JSON.parse(JSON.stringify(v))
const S = () => useStore.getState().S
const update = f => useStore.getState().update(f)
const undo = () => useUI.getState().runToastAction()
const wk = (id, d, extra = {}) => ({ id, d, start: 1000, entries: [], ...extra })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.getState().dismissToast()
  useStore.setState({
    user: null,
    S: Object.assign(clone(DEF), {
      _ts: 1000,
      workouts: [wk('a', '2026-01-01'), wk('b', '2026-01-02', { media: [{ hash: 'h1' }] }), wk('c', '2026-01-03')],
      measurements: [{ d: '2026-01-01', waist: 80, t: 1 }, { d: '2026-01-02', waist: 81, t: 2 }, { d: '2026-01-03', waist: 82, t: 3 }],
      routines: [{ id: 'r1', name: 'Push', _ts: 900, ex: [] }, { id: 'r2', name: 'Pull', _ts: 900, ex: [] }],
    }),
  })
})
afterEach(() => { vi.useRealTimers(); useUI.getState().dismissToast() })

describe('withUndo', () => {
  it('applies at once, shows Undo, and reverts once with the apply token', () => {
    const revert = vi.fn()
    expect(withUndo('gone', () => 'tok', revert)).toBe(true)
    expect(useUI.getState().toastMsg).toBe('gone')
    undo(); undo()
    expect(revert).toHaveBeenCalledTimes(1)
    expect(revert).toHaveBeenCalledWith('tok')
  })
  it('does nothing when apply says false', () => {
    expect(withUndo('x', () => false, vi.fn())).toBe(false)
    expect(useUI.getState().toastMsg).toBe('')
  })
  it('commits once when the toast expires, is dismissed or replaced, never after an Undo', () => {
    const c1 = vi.fn(), c2 = vi.fn(), c3 = vi.fn(), c4 = vi.fn()
    withUndo('a', () => 1, vi.fn(), { commit: c1 })
    vi.advanceTimersByTime(UNDO_MS - 1); expect(c1).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2); expect(c1).toHaveBeenCalledWith(1)
    withUndo('b', () => 2, vi.fn(), { commit: c2 }); useUI.getState().dismissToast(); expect(c2).toHaveBeenCalledTimes(1)
    withUndo('c', () => 3, vi.fn(), { commit: c3 }); useUI.getState().toast('other'); expect(c3).toHaveBeenCalledTimes(1)
    withUndo('d', () => 4, vi.fn(), { commit: c4 }); undo(); vi.advanceTimersByTime(20000); expect(c4).not.toHaveBeenCalled()
  })
})

describe('Undo restores exactly', () => {
  it('a saved workout, at its index with its media, and the add-back outranks the removal', () => {
    const before = clone(S().workouts)
    withUndo('x', () => { let k; update(s => { k = takeOut(s.workouts, w => w.id === 'b') }); return k }, k => update(s => { restoreKept(s.workouts, k, (x, y) => x.id === y.id) }))
    expect(S().workouts.map(w => w.id)).toEqual(['a', 'c'])
    expect(S().deleted.workouts.b).toBeGreaterThan(0)
    const removed = clone(S())
    undo()
    expect(S().workouts).toEqual(before)
    expect(S().deleted.workouts.b).toBeLessThan(0)
    // another device that pulled the removal gets it back on merge
    expect(mergeStates(S(), removed).workouts.map(w => w.id)).toContain('b')
    expect(mergeStates(removed, S()).workouts.map(w => w.id)).toContain('b')
  })
  it('a measurement day, at its index', () => {
    const before = clone(S().measurements)
    const kept = []
    withUndo('x', () => { update(s => { kept.push(...takeOut(s.measurements, e => e.d === '2026-01-02')) }); return kept }, k => update(s => { restoreKept(s.measurements, k, (x, y) => x.d === y.d && x.t === y.t) }))
    expect(S().measurements).toHaveLength(2)
    undo()
    expect(S().measurements.map(e => [e.d, e.waist])).toEqual(before.map(e => [e.d, e.waist]))
  })
  it('a routine, in place, with its stamp', () => {
    expect(deleteRoutineWithUndo('r1')).toBe(true)
    expect(S().routines.map(r => r.id)).toEqual(['r2'])
    undo()
    expect(S().routines.map(r => r.id)).toEqual(['r1', 'r2'])
    expect(S().deleted.routines.r1).toBeLessThan(0)
  })
  it('does not duplicate an item a sync already brought back', () => {
    const k = takeOut(S().workouts, w => w.id === 'a')
    expect(restoreKept(S().workouts, k, (x, y) => x.id === y.id)).toBe(true)
    expect(restoreKept(S().workouts, k, (x, y) => x.id === y.id)).toBe(false)
    expect(S().workouts.filter(w => w.id === 'a')).toHaveLength(1)
  })
})

describe('media is kept until the toast ends', () => {
  it('apply never drops the media record; only commit may, after the Undo window', () => {
    const drop = vi.fn()
    withUndo('x', () => { update(s => { s.workouts = s.workouts.filter(w => w.id !== 'b') }); return 'b' }, vi.fn(), { commit: drop })
    vi.advanceTimersByTime(UNDO_MS - 10); expect(drop).not.toHaveBeenCalled()
    vi.advanceTimersByTime(20); expect(drop).toHaveBeenCalledWith('b')
  })
})

describe('cancelling an accidentally started workout (#2070)', () => {
  const start = (extra = {}) => update(s => { s.active = { id: 'act1', d: '2026-01-04', start: Date.now(), routineIds: [], name: 'Freestyle', cur: 0, entries: [{ id: '0025', sets: [{ done: false, w: 50, r: 5 }] }], ...extra } })
  it('only offered with no set done, never while editing', () => {
    start(); expect(canCancelEmpty(S().active)).toBe(true)
    update(s => { s.active.entries[0].sets[0].done = true }); expect(canCancelEmpty(S().active)).toBe(false)
    start({ editingWorkoutId: 'a' }); expect(canCancelEmpty(S().active)).toBe(false)
  })
  it('leaves everything as before the start', () => {
    const before = clone(S())
    start(); discardActiveWorkout()
    const after = S()
    expect(after.active).toBeNull()
    for (const k of ['workouts', 'routines', 'week', 'measurements', 'rotation', 'queue', 'dayPlan']) expect(after[k]).toEqual(before[k])
  })
  it('the start toast undoes an empty workout for 10 s, but not one with sets', () => {
    start(); offerStartUndo('act1')
    vi.advanceTimersByTime(9000); expect(useUI.getState().toastMsg).toBe('Workout started')
    undo(); expect(S().active).toBeNull()
    start(); offerStartUndo('act1')
    update(s => { s.active.entries[0].sets[0].done = true })
    undo(); expect(S().active).not.toBeNull()
  })
  it('the start toast goes away when a sheet opens over it', () => {
    start(); offerStartUndo('act1')
    expect(useUI.getState().toastMsg).toBe('Workout started')
    useUI.getState().openSheet(() => null)
    expect(useUI.getState().toastMsg).toBe('')
    useUI.getState().closeAll()
  })
  it('the start toast goes away once a set is checked', () => {
    start(); offerStartUndo('act1')
    update(s => { s.active.entries[0].sets[0].done = true })
    expect(useUI.getState().toastMsg).toBe('')
  })
})

describe('queued toasts', () => {
  it('waits behind the toast showing, then gets its full time, or is dropped when no longer valid', () => {
    const ui = useUI.getState()
    ui.toast('first', { action: 'Undo', onAction: () => {}, ms: 5000 })
    ui.toast('second', { queue: true, ms: 2000 })
    let ok = false
    ui.toast('stale', { queue: true, valid: () => ok })
    expect(useUI.getState().toastMsg).toBe('first')
    vi.advanceTimersByTime(4999); expect(useUI.getState().toastMsg).toBe('first')
    vi.advanceTimersByTime(2); expect(useUI.getState().toastMsg).toBe('second')
    vi.advanceTimersByTime(1990); expect(useUI.getState().toastMsg).toBe('second')
    vi.advanceTimersByTime(20); expect(useUI.getState().toastMsg).toBe('')   // 'stale' was dropped
    ok = true
  })
  it('a queued toast follows an Undo that was taken or dismissed', () => {
    const ui = useUI.getState()
    ui.toast('first', { action: 'Undo', onAction: () => {} })
    ui.toast('next', { queue: true })
    undo(); expect(useUI.getState().toastMsg).toBe('next')
  })
})
