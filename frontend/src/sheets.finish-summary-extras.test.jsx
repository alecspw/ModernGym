// @vitest-environment happy-dom
// The finish summary's heart-rate tile and rep ranges.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { finishWorkoutNow } from './sheets.jsx'

const m = vi.hoisted(() => ({ mobile: false }))
vi.mock('./lib/mobile.js', async orig => ({ ...(await orig()), get MOBILE() { return m.mobile } }))

const clone = v => JSON.parse(JSON.stringify(v))
const mounted = []
let host
function renderTopSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
}
const settle = () => act(async () => {})
const open = async sets => {
  const st = clone(DEF)
  st.active = { id: 'fin', d: '2026-09-28', start: Date.now() - 20 * 60000, name: 'Push', bw: null, cur: 0,
    entries: [{ id: '0025', target: { sets: 1, reps: 5, weight: 60 }, sets }] }
  useStore.setState({ S: st, user: null })
  act(() => finishWorkoutNow())
  renderTopSheet()
  await settle()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  m.mobile = false
  useUI.setState({ sheets: [], timer: null, work: null })
})
afterEach(() => {
  mounted.splice(0).forEach(r => act(() => r.unmount()))
  document.body.innerHTML = ''
})

describe('finish summary extras', () => {
  it('has no heart-rate tile without data, and shows the rep ranges', async () => {
    await open([{ w: 60, r: 5, done: true }, { w: 40, r: 15, done: true }])
    expect(host.querySelector('[data-fin-hr]')).toBeNull()
    const zones = host.querySelector('[data-fin-zones]')
    expect(zones.textContent).toContain('Rep ranges')
    expect(zones.textContent).toContain('1–5')
    expect(zones.textContent).toContain('13+')
  })

  it('shows the workout heart rate when the workout has one', async () => {
    await open([{ w: 60, r: 5, done: true }])
    const id = useStore.getState().S.workouts[0].id
    act(() => useStore.setState(s => ({ S: { ...s.S, workouts: s.S.workouts.map(w => (w.id === id ? { ...w, hr: { avg: 130, max: 160 } } : w)) } })))
    const tile = host.querySelector('[data-fin-hr]')
    expect(tile.textContent).toContain('130 bpm')
    expect(tile.textContent).toContain('160')
    expect(tile.className).toContain('full')
  })

  it('shows the heart rate from the sets alone', async () => {
    await open([{ w: 60, r: 5, done: true, hr: { avg: 120, max: 150 } }, { w: 60, r: 5, done: true, hr: { avg: 140, max: 170 } }])
    const tile = host.querySelector('[data-fin-hr]')
    expect(tile.textContent).toContain('130 bpm')
    expect(tile.textContent).toContain('170')
  })

  it('leaves the rep ranges out for a cardio-only session', async () => {
    await open([{ t: 600, done: true }])
    expect(host.querySelector('[data-fin-zones]')).toBeNull()
  })

  const openWith = async (entries, prior = [], extra = {}) => {
    const st = clone(DEF)
    st.customEx = [{ id: 'run', n: 'Running' }, { id: 'plank', n: 'Plank' }]
    st.workouts = prior
    st.active = { id: 'fin', d: '2026-09-28', start: Date.now() - 20 * 60000, name: 'X', bw: null, cur: 0, entries, ...extra }
    useStore.setState({ S: st, user: null })
    act(() => finishWorkoutNow())
    renderTopSheet()
    await settle()
  }
  const runW = (id, d, min, speed) => ({ id, d, start: 1, end: 2, entries: [{ id: 'run', target: { mode: 'cardio' }, sets: [{ done: true, min, speed }] }] })
  const holdW = (id, sec) => ({ id, d: '2026-09-01', start: 1, end: 2, entries: [{ id: 'plank', target: { mode: 'time' }, sets: [{ done: true, sec, w: 0 }] }] })

  it('shows the steps tile only on mobile with steps', async () => {
    await open([{ w: 60, r: 5, done: true }])
    const id = useStore.getState().S.workouts[0].id
    const give = () => act(() => useStore.setState(s => ({ S: { ...s.S, workouts: s.S.workouts.map(w => (w.id === id ? { ...w, steps: { n: [1000, 234] } } : w)) } })))
    give()
    expect(host.querySelector('[data-fin-steps]')).toBeNull()
    m.mobile = true
    act(() => useStore.setState(s => ({ S: { ...s.S } })))
    expect(host.querySelector('[data-fin-steps]').textContent).toContain('1,234')
  })

  it('names a hold record, a run record with splits, and the zones bar', async () => {
    await openWith([
      { id: 'plank', target: { mode: 'time' }, sets: [{ done: true, sec: 60, w: 0 }] },
      { id: 'run', target: { mode: 'cardio' }, sets: [{ done: true, min: 25, speed: 12 }] },
    ], [holdW('p1', 30), runW('r1', '2026-09-01', 30, 10)])
    act(() => useStore.setState(s => ({ S: { ...s.S, workouts: s.S.workouts.map(w => (w.id === 'fin' || w.d === '2026-09-28' ? { ...w, hrZones: [60, 120, 300, 0, 0] } : w)) } })))
    const x = host.querySelector('[data-wx]')
    expect(x.querySelector('[data-fin-hold]').textContent).toContain('Plank 1:00')
    expect(x.querySelector('[data-fin-run-pr]')).not.toBeNull()
    expect(x.querySelectorAll('[data-fin-splits] li').length).toBe(5)
    expect(x.querySelector('[data-fin-hrzones]')).not.toBeNull()
    expect(x.querySelectorAll('.rs-tag').length).toBe(1)
  })

  it('shows none of it for a plain lift', async () => {
    await open([{ w: 60, r: 5, done: true }])
    expect(host.querySelector('[data-wx]')).toBeNull()
  })
})
