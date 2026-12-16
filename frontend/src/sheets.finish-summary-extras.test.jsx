// @vitest-environment happy-dom
// The finish summary's heart-rate tile and rep ranges.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { finishWorkoutNow } from './sheets.jsx'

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
})
