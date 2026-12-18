// @vitest-environment happy-dom
// The summary card under the workout's title bar: Duration | Volume | Sets.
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
const cells = () => [...container.querySelectorAll('.whdr .wk-sum > div')].map(d => [d.querySelector(':scope > span').textContent, d.querySelector(':scope > b').textContent])

describe('workout summary card', () => {
  it('reads Duration, Volume and the sets done', () => {
    mount([{ id: '0025', target: { mode: 'reps', sets: 3, reps: 5 }, sets: [{ w: 60, r: 5, done: true }, { w: 60, r: 5, done: true }, { w: 60, r: 5, done: false }] }])
    const got = cells()
    expect(got.map(c => c[0])).toEqual(['Duration', 'Volume', 'Sets'])
    expect(got[0][1]).toMatch(/^\d+:\d\d/)
    expect(got[1][1]).toBe('600 kg')
    expect(got[2][1]).toBe('2')
  })
  it('the title is the workout name and Finish and ⋯ stay in the bar', () => {
    mount([{ id: '0025', target: { mode: 'reps', sets: 1, reps: 5 }, sets: [{ w: 60, r: 5, done: false }] }])
    expect(container.querySelector('.wk-title .whdr-title').textContent).toBe('Push Day')
    expect(container.querySelector('.whdr-bar .whdr-finish')).toBeTruthy()
    expect(container.querySelector('.whdr-bar button[aria-label="Workout options"]')).toBeTruthy()
  })
})
