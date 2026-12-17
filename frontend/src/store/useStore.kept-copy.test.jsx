// @vitest-environment happy-dom

/* A different account signing in on a copy whose session ended without a sign-out wiped that copy
   unless it owed its server something. When the server had lost the account (rebuilt, the
   account deleted, the data directory gone), that was the last copy of weeks of history; and a
   workout running here, which never reaches a server, was wiped even for an account that comes
   back. Now the copy is kept aside, comes back when that account signs in here again, and can be
   saved as a backup file. (QA 2026-10-06, also in v1.3.9.) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn(), setRemoteAuth: vi.fn() }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast: vi.fn(), stopRest: vi.fn(), abandonWork: vi.fn() }) } }))

import { api } from '../lib/api.js'
import { DEF, useStore } from './useStore.js'

const clone = v => JSON.parse(JSON.stringify(v))
const w = (id, d = '2026-09-01') => ({ id, d, start: 1, end: 2, entries: [] })
const ids = xs => (xs || []).map(x => x.id).sort()

beforeEach(() => { localStorage.clear(); api.mockReset() })
afterEach(() => { localStorage.clear(); useStore.setState({ S: clone(DEF), user: null, ready: false }) })

// Olga's copy, in step with her server, whose session has ended (boot's 401 leaves it so)
const olgasCopy = (extra = {}) => {
  localStorage.setItem('gym_owner', 'olga')
  localStorage.setItem('gym_owner_name', 'Olga')
  localStorage.setItem('gym_sync', JSON.stringify({ rev: 9, ts: 500 }))
  useStore.setState({ S: { ...clone(DEF), _ts: 500, workouts: [w('o1'), w('o2', '2026-09-02')], routines: [{ id: 'r1', name: 'Push', ex: [] }], ...extra }, user: null, ready: true })
}

describe('another account on a copy whose session ended', () => {
  it('a synced copy is kept aside, not wiped, and can be read back for a backup file', async () => {
    olgasCopy()
    useStore.getState().setUser({ id: 'yuri', name: 'Yuri' })
    expect(useStore.getState().S.workouts).toEqual([])
    const kept = await useStore.getState().keptChanges()
    expect(kept.map(k => k.uid)).toEqual(['olga'])
    const state = await useStore.getState().keptState(kept[0].server, 'olga')
    expect(ids(state.workouts)).toEqual(['o1', 'o2'])
    expect(state.routines.map(r => r.id)).toEqual(['r1'])
  })

  // #1269: a copy for a server that is never coming back can be thrown away.
  it('a kept copy can be removed for good, and the others stay', async () => {
    olgasCopy()
    useStore.getState().setUser({ id: 'yuri', name: 'Yuri' })
    const [k] = await useStore.getState().keptChanges()
    expect(await useStore.getState().dropKept(k.server, 'nobody')).toBe(false)
    expect(await useStore.getState().dropKept(k.server, 'olga')).toBe(true)
    expect(await useStore.getState().keptChanges()).toEqual([])
    expect(await useStore.getState().keptState(k.server, 'olga')).toBe(null)
  })

  it('a running workout comes back when that account signs in here again', async () => {
    olgasCopy({ active: { id: 'run', start: 1, entries: [{ id: 'bench', sets: [{ w: 60, r: 5, done: true }] }] } })
    useStore.getState().setUser({ id: 'yuri', name: 'Yuri' })
    expect(useStore.getState().S.active).toBe(null)
    // Yuri signs out; Olga signs in again
    useStore.setState({ user: null })
    localStorage.removeItem('gym_owner')
    const server = { ...clone(DEF), _ts: 500, workouts: [w('o1'), w('o2', '2026-09-02')], _rev: 9 }
    api.mockImplementation(async (p, o) => (o?.method === 'PUT' ? { ok: true, rev: 10 } : { state: clone(server), rev: 9 }))
    useStore.getState().setUser({ id: 'olga', name: 'Olga' }, { adopt: true })
    await useStore.getState().adoptProfile(async () => false)
    expect(useStore.getState().S.active?.id).toBe('run')
  })

  it('a proper sign-out still leaves nothing behind for the next account', async () => {
    localStorage.removeItem('gym_owner')
    useStore.setState({ S: { ...clone(DEF), _ts: 500, workouts: [w('g1')] }, user: null, ready: true })
    useStore.getState().setUser({ id: 'yuri', name: 'Yuri' })
    expect(await useStore.getState().keptChanges()).toEqual([])
  })
})

// #1730 data safety: what adding the set-aside copy may and may not do to the profile.
describe('adding the "Keep profile as is" copy: merge rules', () => {
  // The device holds `device`, the profile `server`; "Keep profile as is" sets the device's aside.
  const keepAsideThen = async (device, server) => {
    localStorage.removeItem('gym_owner')
    useStore.setState({ S: { ...clone(DEF), _ts: 500, ...device }, user: null, ready: true })
    let rev = 4
    const puts = []
    api.mockImplementation(async (p, o) => {
      if (o?.method === 'PUT') { puts.push(JSON.parse(o.body).state); return { ok: true, rev: ++rev } }
      return { state: { ...clone(DEF), _ts: 400, ...clone(server), _rev: 4 }, rev: 4 }
    })
    useStore.getState().setUser({ id: 'me', name: 'Me' }, { adopt: true })
    await useStore.getState().adoptProfile(async () => false)
    const [k] = await useStore.getState().keptChanges()
    return { k, puts }
  }

  it('previews what it would bring back, and brings back workouts logged only on the device', async () => {
    const { k } = await keepAsideThen(
      { workouts: [w('d1', '2026-12-01'), w('d2', '2026-12-02')], routines: [{ id: 'r9', name: 'Pull', ex: [], _ts: 450 }] },
      { workouts: [w('s1', '2026-11-20')] })
    expect(await useStore.getState().keptPreview(k.server, k.uid)).toEqual({ workouts: 2, routines: 1 })
    expect(await useStore.getState().keptPreview(k.server, 'device-nothing')).toBe(null)
    expect(ids(useStore.getState().S.workouts)).toEqual(['s1'])   // a preview changes nothing
    expect(await useStore.getState().addKept(k.server, k.uid)).toBe(true)
    expect(ids(useStore.getState().S.workouts)).toEqual(['d1', 'd2', 's1'])
    expect(useStore.getState().S.routines.map(r => r.id)).toEqual(['r9'])
  })

  it('a setting edited more recently on the server wins', async () => {
    const { k } = await keepAsideThen(
      { restSec: 90, edited: { restSec: 450 }, workouts: [w('d1', '2026-12-01')] },
      { restSec: 60, edited: { restSec: 1000 } })
    await useStore.getState().addKept(k.server, k.uid)
    expect(useStore.getState().S.restSec).toBe(60)
  })

  it('a workout deleted on the server stays deleted', async () => {
    const { k } = await keepAsideThen(
      { workouts: [w('d1', '2026-12-01'), w('d2', '2026-12-02')] },
      { workouts: [w('s1', '2026-11-20')], deleted: { workouts: { d1: 1000 } } })
    expect(await useStore.getState().keptPreview(k.server, k.uid)).toEqual({ workouts: 1, routines: 0 })
    await useStore.getState().addKept(k.server, k.uid)
    expect(ids(useStore.getState().S.workouts)).toEqual(['d2', 's1'])
  })

  it('the set-aside copy goes only after the push lands, and merging again adds nothing twice', async () => {
    const { k, puts } = await keepAsideThen({ workouts: [w('d1', '2026-12-01')] }, { workouts: [w('s1', '2026-11-20')] })
    const ok = api.getMockImplementation()
    // the server cannot be reached: the profile owes the workout, the copy stays
    api.mockImplementation(async (p, o) => { if (o?.method === 'PUT') throw new Error('offline'); return ok(p, o) })
    expect(await useStore.getState().addKept(k.server, k.uid)).toBe(false)
    expect(await useStore.getState().keptChanges()).toHaveLength(1)
    expect(ids(useStore.getState().S.workouts)).toEqual(['d1', 's1'])
    // back online: merging again is idempotent and now the copy goes
    api.mockImplementation(ok)
    expect(await useStore.getState().addKept(k.server, k.uid)).toBe(true)
    expect(ids(useStore.getState().S.workouts)).toEqual(['d1', 's1'])
    expect(await useStore.getState().keptChanges()).toEqual([])
    expect(await useStore.getState().addKept(k.server, k.uid)).toBe(false)
    expect(ids(useStore.getState().S.workouts)).toEqual(['d1', 's1'])
    expect(puts.at(-1).workouts.map(x => x.id).sort()).toEqual(['d1', 's1'])
  })
})
