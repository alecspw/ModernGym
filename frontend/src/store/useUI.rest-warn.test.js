// @vitest-environment happy-dom
// #1895: the heads-up before a rest ends: one pip when the rest crosses 30 or 10 s left, only with
// the setting on, sound on, and a rest long enough (twice the warning) for it to help.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/mobile.js', async importOriginal => ({ ...(await importOriginal()), MOBILE: true }))
vi.mock('../lib/rest-alert.js', () => ({
  armRestAlert: vi.fn(() => Promise.resolve(true)), holdRestAlert: vi.fn(), disarmRestAlert: vi.fn(),
  bindNativeRest: vi.fn(), toneNative: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), prepareAudio: vi.fn(), beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({ ok: true })) }))

import { useUI } from './useUI.js'
import { useStore } from './useStore.js'
import { toneNative } from '../lib/rest-alert.js'

let original
beforeEach(() => {
  vi.useFakeTimers()
  original = useStore.getState().S
  useUI.setState({ timer: null })
  toneNative.mockClear()
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
})
afterEach(() => { useUI.getState().stopRest(); useStore.setState({ S: original }); vi.useRealTimers() })

const pips = () => toneNative.mock.calls.filter(c => c[0] === 'pip').length
const run = (over, total, ms) => {
  useStore.setState({ S: { ...original, sound: true, ...over }, user: null })
  useUI.getState().startRest(total)
  vi.advanceTimersByTime(ms)
}

describe('heads-up before the rest ends', () => {
  it('pips once at 30 s left', () => {
    run({ restWarnSec: 30 }, 90, 59000)
    expect(pips()).toBe(0)
    vi.advanceTimersByTime(2000)
    expect(pips()).toBe(1)
    vi.advanceTimersByTime(10000)
    expect(pips()).toBe(1)
  })
  it('is silent when off, with sound off, or on a rest too short for it', () => {
    run({ restWarnSec: 0 }, 90, 70000)
    expect(pips()).toBe(0)
    useUI.getState().stopRest()
    run({ restWarnSec: 30, sound: false }, 90, 70000)
    expect(pips()).toBe(0)
    useUI.getState().stopRest()
    run({ restWarnSec: 30 }, 45, 20000)
    expect(pips()).toBe(0)
  })
})
