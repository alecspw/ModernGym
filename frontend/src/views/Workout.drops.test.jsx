// @vitest-environment happy-dom
// Drop sets in the set table: a sub-row per drop with its own weight and reps, + Drop, remove with Undo.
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

const rows = () => useStore.getState().S.active.entries[0].sets
const ABC = [{ w: 80, r: 8, done: false, type: 'dropset', drops: [{ w: 60, r: 8 }, { w: 45, r: 6 }] }, { w: 80, r: 8, done: false }]
const boxes = () => [...container.querySelectorAll('.subrow.drop input')]
const type = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v))
  el.dispatchEvent(new Event('input', { bubbles: true }))
})

describe('drop sub-rows', () => {
  it('draws one sub-row per drop with a weight and a reps box, and + Drop under the set', () => {
    mount(ABC)
    expect(container.querySelectorAll('.subrow.drop')).toHaveLength(2)
    expect(boxes().map(b => b.value)).toEqual(['60', '8', '45', '6'])
    expect([...container.querySelectorAll('.setextra .chip')].map(b => b.textContent)).toEqual(['+ Drop'])
  })

  it('+ Drop adds a drop lighter than the last, with its reps', () => {
    mount(ABC)
    act(() => container.querySelector('.setextra .chip').click())
    const d = rows()[0].drops
    expect(d).toHaveLength(3)
    expect(d[2].w).toBeLessThan(45)
    expect(d[2].r).toBe(8)
  })

  it('each drop edits on its own', () => {
    mount(ABC)
    type(boxes()[2], 40)
    type(boxes()[3], 5)
    expect(rows()[0].drops).toEqual([{ w: 60, r: 8 }, { w: 40, r: 5 }])
    expect(rows()[0]).toMatchObject({ w: 80, r: 8 })
  })

  it('removing a drop offers Undo, which puts it back; the last one turns the set straight and back', () => {
    mount(ABC)
    act(() => container.querySelectorAll('.subrow.drop .iconbtn')[0].click())
    expect(rows()[0].drops).toEqual([{ w: 45, r: 6 }])
    expect(useUI.getState().toastAction.label).toBe('Undo')
    act(() => useUI.getState().toastAction.run())
    expect(rows()[0].drops).toEqual(ABC[0].drops)
    act(() => container.querySelector('.subrow.drop .iconbtn').click())
    act(() => container.querySelector('.subrow.drop .iconbtn').click())
    expect(rows()[0].type).toBe('straight')
    act(() => useUI.getState().toastAction.run())
    expect(rows()[0].type).toBe('dropset')
    expect(rows()[0].drops.length).toBeGreaterThan(0)
  })

  it('ticking the set ticks its drops with it', () => {
    mount(ABC)
    act(() => container.querySelector('.setrow input[type=checkbox], .setrow .chk').click())
    expect(container.querySelectorAll('.subrow.drop.done')).toHaveLength(2)
  })

  it('PREVIOUS shows the whole chain of a drop set last time', () => {
    const past = [{ id: 'w1', d: '2026-10-01', start: 1, end: 2, name: 'Push', entries: [{ id: BENCH, target: { mode: 'reps' }, sets: [{ ...ABC[0], done: true }, { w: 70, r: 5, done: true }] }] }]
    mount([{ w: 80, r: 8, done: false }, { w: 80, r: 8, done: false }], past)
    expect([...container.querySelectorAll('.setrow .wk-prev')].map(b => b.textContent)).toEqual(['80 kg×8 ↘ 60×8 ↘ 45×6', '70 kg × 5'])
  })
})
