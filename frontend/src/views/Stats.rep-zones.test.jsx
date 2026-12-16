// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: vi.fn(), goalSheet: vi.fn(), calendarSheet: vi.fn(), workoutDetailSheet: vi.fn(),
  exerciseHistorySheet: vi.fn(), WorkoutRow: () => React.createElement('div'), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
}))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => React.createElement('div') }))
vi.mock('../components/LineChart.jsx', () => ({ default: () => React.createElement('div') }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => React.createElement('div'), BodyMapLegend: () => null }))

import { RepZonesCard } from './Stats.jsx'

const DAY = 86400000
const day = n => { const start = Date.now() - n * DAY; return start }
const wk = (n, sets) => ({ id: 'w' + n, d: '2026-10-01', start: day(n), end: day(n) + 3600000, entries: [{ id: '0025', sets }] })
const S = { unit: 'kg', workouts: [
  wk(5, [{ w: 100, r: 3, done: true }, { w: 60, r: 10, done: true }, { w: 60, r: 10, done: true }]),
  wk(200, [{ w: 20, r: 20, done: true }]),
] }
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('Stats: Rep ranges', () => {
  it('splits sets and volume over the last 90 days, and All reaches further back', () => {
    act(() => root.render(<RepZonesCard S={S} />))
    expect(host.querySelectorAll('.sstack')).toHaveLength(2)
    expect(host.textContent).toContain('1 · 33%')
    expect(host.textContent).toContain('2 · 67%')
    expect(host.textContent).not.toContain('13+ ') || expect(host.querySelector('.sstack-bar').getAttribute('aria-label')).toContain('Endurance · 13+ –')
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'All').click())
    expect(host.querySelector('.sstack-bar').getAttribute('aria-label')).toContain('Endurance · 13+ 1')
  })
  it('says so when no set has reps', () => {
    act(() => root.render(<RepZonesCard S={{ unit: 'kg', workouts: [] }} />))
    expect(host.textContent).toContain('No working sets with reps in this period.')
  })
})
