// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h, useRef, act } from 'react'
import { createRoot } from 'react-dom/client'
import { useCountUp } from './use-count-up.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const fmt = v => String(Math.round(v))
function C({ v }) { const r = useRef(null); useCountUp(r, v, fmt); return h('span', { ref: r }, fmt(v)) }

afterEach(() => vi.unstubAllEnvs())
describe('useCountUp', () => {
  it('renders the final value in tests', () => {
    const el = document.createElement('div'); const root = createRoot(el)
    act(() => root.render(h(C, { v: 42 })))
    expect(el.textContent).toBe('42')
    act(() => root.unmount())
  })
  it('animates from 0 to the final value outside tests', () => {
    vi.stubEnv('MODE', 'production')
    let cb; vi.stubGlobal('requestAnimationFrame', f => { cb = f; return 1 }); vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const el = document.createElement('div'); const root = createRoot(el)
    act(() => root.render(h(C, { v: 100 })))
    expect(el.textContent).toBe('0')
    cb(0); cb(600)
    expect(el.textContent).toBe('100')
    act(() => root.unmount()); vi.unstubAllGlobals()
  })
  it('skips animation under reduced motion', () => {
    vi.stubEnv('MODE', 'production')
    const raf = vi.fn(); vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const el = document.createElement('div'); const root = createRoot(el)
    act(() => root.render(h(C, { v: 7 })))
    expect(el.textContent).toBe('7'); expect(raf).not.toHaveBeenCalled()
    act(() => root.unmount()); vi.unstubAllGlobals()
  })
})
