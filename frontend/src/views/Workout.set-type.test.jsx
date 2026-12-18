// @vitest-environment happy-dom
// The Set type sheet (tap a set's number), the number wearing its kind, and the PREVIOUS column.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), restOver: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const BENCH = '0025'
const mounted = []
let root, container
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => {
  act(() => { mounted.splice(0).forEach(r => r.unmount()) })
  if (root) act(() => root.unmount()); container?.remove(); root = container = null
})
function mount(sets, workouts = []) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: 'list', workouts })
  S.active = { id: 'a', d: '2026-10-09', start: Date.now(), routineId: null, name: 'Push', bw: null, cur: 0, workoutView: 'list', entries: [{ id: BENCH, target: { mode: 'reps', sets: sets.length, reps: 8 }, sets }] }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const renderTop = () => {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const r = createRoot(host)
  mounted.push(r)
  act(() => r.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const rows = () => useStore.getState().S.active.entries[0].sets
const pick = (host, label) => act(() => [...host.querySelectorAll('.menu-item')].find(el => el.querySelector('.tt')?.textContent === label).click())
const numberBtn = i => container.querySelectorAll('.setrow .n')[i]

describe('Set type sheet', () => {
  it('tap the number, pick Failure: the row gets failure and its number reads F in red', () => {
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }])
    act(() => numberBtn(1).click())
    const host = renderTop()
    expect(host.querySelector('h3').textContent).toBe('Set type')
    pick(host, 'Failure')
    expect(rows()[1].failure).toBe(true)
    expect(rows()[0].failure).toBeUndefined()
    expect(numberBtn(1).textContent).toBe('F')
    expect(numberBtn(1).className).toContain('k-failure')
    expect(numberBtn(0).textContent).toBe('1')
  })

  it('Drop set adds a drop and its number reads D; Normal set clears it again', () => {
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }])
    act(() => numberBtn(0).click())
    pick(renderTop(), 'Drop set')
    expect(rows()[0].type).toBe('dropset')
    expect(rows()[0].drops).toHaveLength(1)
    expect(numberBtn(0).textContent).toBe('D')
    act(() => numberBtn(0).click())
    pick(renderTop(), 'Normal set')
    expect(rows()[0].type).toBe('straight')
    expect(rows()[0].drops).toBeUndefined()
    expect(numberBtn(0).textContent).toBe('1')
  })

  it('More holds Rest-pause and Cluster, and Cluster cuts the reps into mini-sets', () => {
    mount([{ w: 80, r: 9, done: false }, { w: 80, r: 9, done: false }])
    act(() => numberBtn(0).click())
    const host = renderTop()
    act(() => host.querySelector('.menu-more').click())
    pick(host, 'Cluster')
    expect(rows()[0]).toMatchObject({ type: 'restpause', cluster: true, r: 9 })
    expect(rows()[0].clusters.map(c => c.r)).toEqual([3, 3, 3])
  })

  it('Warm-up goes through the phase move; the last work set has no Warm-up row', () => {
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }])
    act(() => numberBtn(1).click())
    pick(renderTop(), 'Warm-up')
    expect(rows()[0].phase).toBe('warmup')
    expect(numberBtn(0).textContent).toBe('W')
    act(() => numberBtn(1).click())
    const host = renderTop()
    expect([...host.querySelectorAll('.menu-item .tt')].map(el => el.textContent)).not.toContain('Warm-up')
  })

  it('Remove set sits last, in red, and removes the set', () => {
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }])
    act(() => numberBtn(0).click())
    const host = renderTop()
    const items = [...host.querySelectorAll('.menu-item')]
    expect(items.at(-1).classList.contains('danger')).toBe(true)
    pick(host, 'Remove set')
    expect(rows()).toHaveLength(1)
  })
})

describe('PREVIOUS column', () => {
  const past = [{ id: 'w1', d: '2026-10-01', start: 1, end: 2, name: 'Push', entries: [{ id: BENCH, target: { mode: 'reps' }, sets: [{ w: 75, r: 6, done: true }, { w: 70, r: 5, done: true }] }] }]
  it('shows the same set last time, "-" past it, and a tap copies it into the row', () => {
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }], past)
    const prev = [...container.querySelectorAll('.setrow .wk-prev')]
    expect(prev.map(b => b.textContent)).toEqual(['75 kg × 6', '70 kg × 5', '-'])
    expect(container.querySelector('.sethead .wk-prev-sp').textContent).toBe('Previous')
    act(() => prev[1].click())
    expect(rows()[1]).toMatchObject({ w: 70, r: 5 })
    expect(prev[2].disabled).toBe(true)
  })
})
