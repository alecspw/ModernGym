// @vitest-environment happy-dom
// The stat tiles under the workout's title bar: Tonnage | Rest | Duration.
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
let root, container
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null })
function mount(entries) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: 'list' })
  S.active = { id: 'h', d: '2026-10-09', start: Date.now() - 125_000, routineId: null, name: 'Push Day', bw: null, cur: 0, workoutView: 'list', entries }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const cells = () => [...container.querySelectorAll('.whdr .wq-tile')].map(d => [d.querySelector(':scope > span').textContent, d.querySelector(':scope > b').textContent])

describe('workout summary card', () => {
  it('reads Tonnage, Rest and Duration', () => {
    mount([{ id: '0025', target: { mode: 'reps', sets: 3, reps: 5 }, sets: [{ w: 60, r: 5, done: true }, { w: 60, r: 5, done: true }, { w: 60, r: 5, done: false }] }])
    const got = cells()
    expect(got.map(c => c[0])).toEqual(['Tonnage', 'Rest', 'Duration'])
    expect(got[0][1]).toBe('600 kg')
    expect(got[2][1]).toMatch(/^\d+:\d\d/)
  })
  it('the title is the workout name and Finish and ⋯ stay in the bar', () => {
    mount([{ id: '0025', target: { mode: 'reps', sets: 1, reps: 5 }, sets: [{ w: 60, r: 5, done: false }] }])
    expect(container.querySelector('.wk-title .whdr-title').textContent).toBe('Push Day')
    expect(container.querySelector('.whdr-bar .whdr-finish')).toBeTruthy()
    expect(container.querySelector('.whdr-bar button[aria-label="Workout options"]')).toBeTruthy()
  })
})

describe('the quick bits in a live workout', () => {
  const two = () => [{ id: '0025', target: { mode: 'reps', sets: 2, reps: 5 }, sets: [{ w: 60, r: 5, done: true }, { w: 60, r: 5, done: false }] }]
  it('a held set number opens Mark as warm-up, Add drop set and Delete set', () => {
    vi.useFakeTimers()
    try {
      mount(two())
      const n = container.querySelectorAll('.setrow .n')[1]
      act(() => n.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 })))
      act(() => vi.advanceTimersByTime(500))
      const items = [...container.querySelectorAll('.wq-menu [role=menuitem]')].map(b => b.textContent)
      expect(items).toEqual(['Mark as warm-up', 'Add drop set', 'Delete set'])
    } finally { vi.useRealTimers() }
  })
  it('the rest of a ticked set shows as a row right under it', () => {
    mount(two())
    act(() => useUI.setState({ timer: { forIdx: 0, forSet: 0, left: 80, total: 90, endsAt: Date.now() + 80000 } }))
    const rest = container.querySelector('.wq-rest')
    expect(rest).toBeTruthy()
    expect(container.querySelector('.restcard')).toBeNull()
  })
})

