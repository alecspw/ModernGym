// @vitest-environment happy-dom
// The treadmill screen: time, distance, pace, the block's speed and incline with their buttons,
// the heart-rate zone chip, and the controls.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const m = vi.hoisted(() => ({ actions: { adjustSeg: vi.fn(), pause: vi.fn(), resume: vi.fn(), done: vi.fn(), stop: vi.fn() } }))
vi.mock('../store/useCircuit.js', () => ({ useCircuit: { getState: () => m.actions } }))
vi.mock('../lib/phone-workout.js', () => ({ liveHeartRate: () => ({ bpm: 150 }), onLiveHeartRate: () => () => {} }))

import TreadmillLive from './TreadmillLive.jsx'
import { startRun, tickRun, PREP_SEC } from '../lib/circuit.js'

const T0 = Date.now()
const cfg = { mode: 'segments', segs: [{ k: 'run', sec: 600, speed: 10, incline: 2 }, { k: 'walk', sec: null, speed: 5, incline: 0 }] }
const begun = () => tickRun(startRun({ unit: [0], cfg, stations: [{ idx: 0, id: 'x', mode: 'cardio' }] }, T0 - 1_800_000), T0 - 1_800_000 + PREP_SEC * 1000).run

let root, box
function mount(run, S = { birthYear: new Date().getFullYear() - 30 }) {
  box = document.createElement('div'); document.body.appendChild(box)
  root = createRoot(box)
  act(() => root.render(<TreadmillLive S={S} run={run} top={<div className="top" />} />))
}
beforeEach(() => { Object.values(m.actions).forEach(f => f.mockClear()) })
afterEach(() => { act(() => root.unmount()); box.remove() })
const btn = label => box.querySelector(`button[aria-label="${label}"]`)
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

describe('TreadmillLive', () => {
  it('shows the speed and incline of the block, the pace and the heart-rate zone', () => {
    mount(begun())
    const text = box.textContent
    expect(text).toContain('10 km/h')
    expect(text).toContain('2%')
    expect(text).toContain('6:00 /km')
    expect(text).toContain('6:00 /km average')
    expect(text).toContain('150')
    expect(text).toContain('Zone 4')
    expect(box.querySelector('[role="timer"]')).not.toBe(null)
  })

  it('changes the block\'s speed and incline through adjustSeg', () => {
    mount(begun())
    click(btn('Faster')); expect(m.actions.adjustSeg).toHaveBeenLastCalledWith({ speed: 10.5 })
    click(btn('Slower')); expect(m.actions.adjustSeg).toHaveBeenLastCalledWith({ speed: 9.5 })
    click(btn('More incline')); expect(m.actions.adjustSeg).toHaveBeenLastCalledWith({ incline: 2.5 })
    click(btn('Less incline')); expect(m.actions.adjustSeg).toHaveBeenLastCalledWith({ incline: 1.5 })
  })

  it('draws the zone bar only once the run has counted heart rate', () => {
    mount(begun())
    expect(box.querySelector('.tl-zones')).toBe(null)
    act(() => root.unmount()); box.remove()
    mount({ ...begun(), hr: { ms: [0, 60000, 120000, 0, 0], last: [1, 130] } })
    expect(box.querySelector('.tl-zones')).not.toBe(null)
    expect(box.querySelector('.tl-zones').getAttribute('aria-label')).toContain('Zone 3 2:00')
  })

  it('follows the profile\'s unit and keeps the buttons a thumb wide', () => {
    mount(begun(), { speedUnit: 'mph' })
    expect(box.textContent).toContain('6.2 mph')
    expect(box.textContent).toContain('/mi')
    expect(box.querySelectorAll('.tl-btn').length).toBe(4)
  })

  it('pause, next segment and stop reach the clock', () => {
    mount(begun())
    click([...box.querySelectorAll('.tl-ctrl button')][0]); expect(m.actions.pause).toHaveBeenCalled()
    click([...box.querySelectorAll('.tl-ctrl button')][1]); expect(m.actions.done).toHaveBeenCalled()
    click([...box.querySelectorAll('.tl-ctrl button')][2]); expect(m.actions.stop).toHaveBeenCalled()
  })
})
