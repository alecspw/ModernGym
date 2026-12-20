// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { savedWorkoutView, sessionWorkoutView, supersetLabels, stampSetDuration } from '../lib/workout-flow.js'

vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = v => JSON.parse(JSON.stringify(v))
const entry = (id, sg, n = 2) => ({ id, ...(sg ? { sg } : {}), target: { sets: n, reps: 5 }, sets: Array.from({ length: n }, () => ({ w: 20, r: 5, done: false })) })

let root, container
function render(entries, cur = 0) {
  const S = clone(DEF)
  S.theme = 'modern'
  S.restSec = 90
  S.active = { id: 'flow-test', d: '2026-12-20', start: Date.now(), routineId: null, name: 'Flow', bw: null, cur, entries }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const A = () => useStore.getState().S.active
const q = sel => container.querySelector(sel)
const byLabel = l => container.querySelector(`[aria-label="${l}"]`)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
})
afterEach(() => {
  if (root) act(() => root.unmount())
  container?.remove()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('flow layout choice', () => {
  it('is the Modern default until a layout is picked', () => {
    expect(savedWorkoutView({ theme: 'modern', workoutView: 'cards' })).toBe('flow')
    expect(savedWorkoutView({ theme: 'modern', workoutView: 'cards', workoutViewSet: true })).toBe('cards')
    expect(savedWorkoutView({ theme: 'modern', workoutView: 'list' })).toBe('list')
    expect(savedWorkoutView({ theme: 'dark', workoutView: 'cards' })).toBe('cards')
    expect(sessionWorkoutView({ theme: 'modern' }, { workoutView: 'cards' })).toBe('flow')
    expect(sessionWorkoutView({ theme: 'modern' }, { workoutView: 'cards', viewPicked: true })).toBe('cards')
  })
  it('labels superset members A1, A2 and leaves lone exercises alone', () => {
    expect(supersetLabels([[0], [1, 2], [3, 4]])).toEqual({ 1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2' })
  })
  it('stamps a running set with its duration', () => {
    const s = stampSetDuration({ t0: 1000, done: false }, 9400)
    expect(s.dur).toBe(8)
    expect(s.t0).toBeUndefined()
  })
})

describe('flow layout', () => {
  it('opens only the current exercise; the rest are single lines with their set count', () => {
    render([entry('1001'), entry('1002', null, 3), entry('1003')])
    expect(q('[data-testid="workout-flow"]')).toBeTruthy()
    expect(container.querySelectorAll('.wf-cur').length).toBe(1)
    const slims = container.querySelectorAll('.wf-slim')
    expect(slims.length).toBe(2)
    expect(slims[0].textContent).toContain('x3')
  })

  it('makes a tapped line current', () => {
    render([entry('1001'), entry('1002')])
    act(() => container.querySelector('.wf-slim').click())
    expect(A().cur).toBe(1)
    expect(q('.wf-cur').dataset.exidx).toBe('1')
  })

  it('times a set: start, then finish records its duration', () => {
    render([entry('1001'), entry('1002')])
    act(() => byLabel('Set 1: Start set').click())
    expect(A().entries[0].sets[0].t0).toBeGreaterThan(0)
    act(() => { vi.advanceTimersByTime(8000) })
    act(() => byLabel('Set 1: Finish set').click())
    const set = A().entries[0].sets[0]
    expect(set.done).toBe(true)
    expect(set.dur).toBe(8)
    expect(document.querySelector('.wf-clock.took[aria-label*="Took 0:08"]')).toBeTruthy()
  })

  it('keeps one-tap ticking, and the rest shows inline under the set', () => {
    render([entry('1001'), entry('1002')])
    act(() => byLabel('Set 1 done').click())
    expect(A().entries[0].sets[0].done).toBe(true)
    expect(useUI.getState().timer?.forIdx).toBe(0)
    expect(q('.wf-cur .wq-rest')).toBeTruthy()
  })

  it('holds the switch while a set is being timed', () => {
    render([entry('1001'), entry('1002')])
    act(() => byLabel('Set 1: Start set').click())
    act(() => container.querySelector('.wf-slim').click())
    expect(A().cur).toBe(0)
    expect(useUI.getState().sheets.length).toBe(1)
  })

  it('shows superset labels and the bracket', () => {
    render([entry('1001', 'g'), entry('1002', 'g'), entry('1003')])
    expect(q('.wf-group')).toBeTruthy()
    expect(q('.wf-ss-cur').textContent).toBe('A1')
    expect(q('.wf-group .wf-slim').textContent).toContain('A2')
  })

  it('makes a superset from the exercise menu', () => {
    render([entry('1001'), entry('1002'), entry('1003')])
    act(() => container.querySelector('button[aria-label="More"]').click())
    const sheet = useUI.getState().sheets.at(-1)
    const host = document.createElement('div'); document.body.appendChild(host)
    const r = createRoot(host)
    act(() => r.render(<MemoryRouter>{(sheet.render || sheet.fn || sheet.content)(() => {})}</MemoryRouter>))
    const add = [...host.querySelectorAll("button, [role=button], .item")].find(b => /^Add to superset/.test(b.textContent))
    expect(add).toBeTruthy()
    act(() => add.click())
    act(() => r.unmount()); host.remove()
    expect(A().entries[0].sg).toBeTruthy()
    expect(A().entries[0].sg).toBe(A().entries[1].sg)
  })
})
