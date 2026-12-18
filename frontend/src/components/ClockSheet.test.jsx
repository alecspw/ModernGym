// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../store/useStore.js', () => ({ useStore: { getState: () => ({ S: {} }) } }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ({ openSheet: vi.fn() }) } }))
vi.mock('../lib/cue-tone.js', () => ({ cueTone: vi.fn(), sayCount: vi.fn() }))
vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), vibrate: vi.fn(), prepareAudio: vi.fn() }))
vi.mock('../lib/clock-alert.js', () => ({ scheduleClockEnd: vi.fn(), cancelClockEnd: vi.fn() }))
import ClockSheet from './ClockSheet.jsx'
import ClockCapsule from './ClockCapsule.jsx'
import { useClock } from '../store/useClock.js'

let host, root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); useClock.getState().swReset(); useClock.getState().tmReset() })
afterEach(() => { act(() => root.unmount()); host.remove() })
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const btn = txt => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === txt)

describe('ClockSheet', () => {
  it('starts, laps and resets the stopwatch', () => {
    act(() => root.render(<ClockSheet />))
    click(btn('Start')); click(btn('Lap'))
    expect(host.querySelectorAll('.clk-laps li')).toHaveLength(1)
    click(btn('Pause')); click(btn('Reset'))
    expect(host.querySelector('.clk-laps')).toBe(null)
    expect(host.querySelector('[role=timer]').textContent).toBe('0:00.0')
  })
  it('the capsule shows only while running', () => {
    act(() => root.render(<ClockCapsule />))
    expect(host.querySelector('.clk-cap')).toBe(null)
    act(() => useClock.getState().swStart())
    expect(host.querySelector('.clk-cap')).not.toBe(null)
    act(() => useClock.getState().swReset())
  })
})
