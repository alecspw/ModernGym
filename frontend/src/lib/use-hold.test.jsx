// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { useHold, HOLD_MS } from './use-hold.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function mount(fn, onClick) {
  const host = document.createElement('div'); document.body.appendChild(host)
  function B() { return <button {...useHold(fn)} onClick={onClick}>x</button> }
  const root = createRoot(host); act(() => root.render(<B />))
  return host.querySelector('button')
}
const ev = (el, type, x = 0, y = 0) => act(() => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })) })

describe('useHold', () => {
  it('fires after a still hold and swallows the release click', () => {
    vi.useFakeTimers()
    const fn = vi.fn(), click = vi.fn(), b = mount(fn, click)
    ev(b, 'pointerdown'); act(() => { vi.advanceTimersByTime(HOLD_MS + 10) })
    expect(fn).toHaveBeenCalledTimes(1)
    ev(b, 'pointerup'); act(() => { b.click() })
    expect(click).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('lets a scroll or a quick tap go', () => {
    vi.useFakeTimers()
    const fn = vi.fn(), click = vi.fn(), b = mount(fn, click)
    ev(b, 'pointerdown'); ev(b, 'pointermove', 0, 30); act(() => { vi.advanceTimersByTime(HOLD_MS + 10) })
    ev(b, 'pointerdown'); ev(b, 'pointerup'); act(() => { b.click() })
    act(() => { vi.advanceTimersByTime(HOLD_MS + 10) })
    expect(fn).not.toHaveBeenCalled()
    expect(click).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
