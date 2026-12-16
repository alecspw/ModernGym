// @vitest-environment happy-dom
// A finished treadmill run: distance, average pace and speed, splits with the fastest marked, the
// records it set and the time in each heart-rate zone.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, afterEach } from 'vitest'
import RunSummary from './RunSummary.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// 3 km at 12 km/h (5:00 /km), then 3 km at 10 km/h (6:00 /km): 33 min, 6 km.
const run = { log: [
  { from: 0, to: 15 * 60_000, speed: 12, incline: 0 },
  { from: 15 * 60_000, to: 33 * 60_000, speed: 10, incline: 0 },
] }
const prior = { id: 'old', d: '2026-11-01', entries: [{ id: '0685', sets: [{ min: 40, speed: 8, done: true, at: 1 }] }] }
const mine = { id: 'new', d: '2026-11-06', entries: [{ id: '0685', sets: [{ min: 15, speed: 12, done: true, at: 1 }, { min: 18, speed: 10, done: true, at: 2 }] }] }

let root, box
function mount(S) {
  box = document.createElement('div'); document.body.appendChild(box)
  root = createRoot(box)
  act(() => root.render(<RunSummary S={S} run={run} />))
}
afterEach(() => { act(() => root.unmount()); box.remove() })

describe('RunSummary', () => {
  it('shows the distance, the average pace and speed', () => {
    mount({ workouts: [], active: mine })
    const text = box.textContent
    expect(text).toContain('6 km')
    expect(text).toContain('5:30 /km')
    expect(text).toContain('10.9 km/h')
  })

  it('lists a split per kilometre and marks the fastest', () => {
    mount({ workouts: [], active: mine })
    const items = [...box.querySelectorAll('.rs-splits li')]
    expect(items).toHaveLength(6)
    expect(items[0].textContent).toContain('5:00')
    expect(items[5].textContent).toContain('6:00')
    expect(box.querySelectorAll('.is-fastest')).toHaveLength(1)
    expect(items[0].classList.contains('is-fastest')).toBe(true)
  })

  it('splits by the mile in a miles profile', () => {
    mount({ workouts: [], active: mine, speedUnit: 'mph' })
    expect(box.querySelectorAll('.rs-splits li')).toHaveLength(3)
    expect(box.textContent).toContain('/mi')
  })

  it('names the records the run set against the history, and none without one', () => {
    mount({ workouts: [prior], active: mine })
    expect(box.textContent).toContain('New run records')
    expect(box.textContent).toContain('Longest run')
    act(() => root.unmount()); box.remove()
    mount({ workouts: [], active: mine })
    expect(box.textContent).not.toContain('New run records')
  })

  it('names a mile, not a kilometre, as the short record in a miles profile and the longest run in miles', () => {
    const big = { id: 'new', d: '2026-11-06', entries: [{ id: '0685', sets: [{ min: 15, speed: 14, done: true, at: 1 }, { min: 18, speed: 12, done: true, at: 2 }] }] }
    mount({ workouts: [prior], active: big, speedUnit: 'mph' })
    expect(box.textContent).toContain('Fastest 1 mi')
    expect(box.textContent).not.toContain('Fastest 1 km')
    expect(box.textContent).toMatch(/Longest run[\d.]+ mi/)
  })

  it('uses the zones counted live, and the workout\'s own once it has them', () => {
    const live = { ...run, hr: { ms: [0, 0, 120000, 60000, 0], last: [1, 140] } }
    act(() => root?.unmount?.()); 
    box = document.createElement('div'); document.body.appendChild(box); root = createRoot(box)
    act(() => root.render(<RunSummary S={{ workouts: [], active: mine }} run={live} />))
    expect(box.textContent).toContain('Zone 3')
    expect(box.textContent).toContain('2:00')
    act(() => root.render(<RunSummary S={{ workouts: [], active: { ...mine, hrZones: [600, 0, 0, 0, 0] } }} run={live} />))
    expect(box.textContent).toContain('Zone 1')
    expect(box.textContent).toContain('10:00 · 100%')
  })

  it('draws the heart-rate zones when the workout has them', () => {
    mount({ workouts: [], active: { ...mine, hrZones: [0, 60, 600, 300, 0] } })
    expect(box.querySelector('[aria-label^="Time in heart rate zones:"]')).not.toBe(null)
    expect(box.textContent).toContain('Zone 3')
    act(() => root.unmount()); box.remove()
    mount({ workouts: [], active: mine })
    expect(box.querySelector('.sstack')).toBe(null)
  })
})
