// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RestCard from './RestCard.jsx'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), prepareAudio: vi.fn(), beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn() }))

let host, root, originalS
beforeEach(() => {
  vi.useFakeTimers()
  originalS = useStore.getState().S
  useStore.setState({ S: { ...originalS, sound: false } })
  useUI.setState({ timer: null, work: null, countIn: null, sheets: [] })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => {
  act(() => root.render(null))
  useUI.getState().stopRest()
  useStore.setState({ S: originalS })
  host.remove(); vi.useRealTimers()
})
const mount = idx => act(() => root.render(<RestCard entryIdx={idx} />))

describe('the rest card', () => {
  it('shows only in the exercise that started the rest, with the clock and the buttons', () => {
    act(() => useUI.getState().startRest(90, 0))
    mount(1); expect(host.querySelector('.restcard')).toBeNull()
    mount(0)
    expect(host.querySelector('.rc-t').textContent).toBe('1:30')
    const [less, more, skip] = host.querySelectorAll('.rc-acts button')
    act(() => more.click()); expect(useUI.getState().timer.total).toBeGreaterThan(0); expect(useUI.getState().timer.left).toBe(105)
    act(() => less.click()); expect(useUI.getState().timer.left).toBe(90)
    act(() => skip.click()); expect(useUI.getState().timer).toBeNull()
  })
  it('steps aside for a rest that is over or paused', () => {
    act(() => useUI.getState().startRest(30, 0))
    act(() => useUI.getState().pauseRest())
    mount(0); expect(host.querySelector('.restcard')).toBeNull()
  })
})
