// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { haptic, setHaptics, _setNative, hapticsSupported, installTapHaptics, tapKind } from './haptics.js'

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
  it('ticks on any tap, by kind, through one document listener', async () => {
    const fn = vi.fn(); _setNative(fn)
    document.body.innerHTML = '<button id="b">x</button><div role="tab" id="t">t</div><button class="btn primary" id="p">go</button><span id="s">text</span>'
    const off = installTapHaptics(document)
    const wait = () => new Promise(r => setTimeout(r, 90))
    await wait(); document.getElementById('b').click(); await wait()
    document.getElementById('t').click(); await wait()
    document.getElementById('p').click(); await wait()
    document.getElementById('s').click()
    off()
    expect(fn.mock.calls).toEqual([['light'], ['selection'], ['medium']])
  })
  it('stands down when the control already buzzed', () => {
    const fn = vi.fn(); _setNative(fn)
    document.body.innerHTML = '<button id="b">x</button>'
    document.getElementById('b').addEventListener('click', () => haptic('success'))
    const off = installTapHaptics(document)
    document.getElementById('b').click()
    off()
    expect(fn.mock.calls).toEqual([['success']])
  })
  it('skips disabled controls and switches', () => {
    const fn = vi.fn(); _setNative(fn)
    document.body.innerHTML = '<button id="d" aria-disabled="true">x</button><label class="sw"><button id="k">k</button></label>'
    const off = installTapHaptics(document)
    document.getElementById('d').click(); document.getElementById('k').click()
    off()
    expect(fn).not.toHaveBeenCalled()
  })
  it('names the kind from the control', () => {
    const el = c => Object.assign(document.createElement('button'), { className: c })
    expect(tapKind(el('chk'))).toBe('medium')
    expect(tapKind(el('chip'))).toBe('selection')
    expect(tapKind(el('iconbtn'))).toBe('light')
  })
})