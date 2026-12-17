import { describe, it, expect, vi, afterEach } from 'vitest'
import { haptic, setHaptics, _setNative, hapticsSupported } from './haptics.js'

afterEach(() => { setHaptics(true); _setNative(null); vi.unstubAllGlobals() })

describe('haptics', () => {
  it('routes the kind to the native seam', () => {
    const fn = vi.fn(); _setNative(fn)
    haptic('success'); haptic()
    expect(fn.mock.calls).toEqual([['success'], ['light']])
  })
  it('is silent when switched off', () => {
    const fn = vi.fn(); _setNative(fn); setHaptics(false)
    haptic('medium')
    expect(fn).not.toHaveBeenCalled()
  })
  it('is silent under reduced motion', () => {
    const fn = vi.fn(); _setNative(fn)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    haptic('light')
    expect(fn).not.toHaveBeenCalled()
  })
  it('falls back to navigator.vibrate on the web', () => {
    const v = vi.fn(); vi.stubGlobal('navigator', { vibrate: v })
    haptic('warning')
    expect(v).toHaveBeenCalledWith([24, 60, 24])
    expect(hapticsSupported()).toBe(true)
  })
  it('does nothing without a buzzer', () => {
    vi.stubGlobal('navigator', {})
    expect(() => haptic('light')).not.toThrow()
    expect(hapticsSupported()).toBe(false)
  })
})
