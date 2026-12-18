// @vitest-environment happy-dom
import React, { act } from 'react'
import { describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import CountUp from './CountUp.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('CountUp', () => {
  it('shows the value at once in tests, formatted, and follows changes', () => {
    const el = document.createElement('div')
    const root = createRoot(el)
    act(() => root.render(<CountUp value={1200} from={0} fmt={v => v + ' kg'} />))
    expect(el.textContent).toBe('1200 kg')
    act(() => root.render(<CountUp value={1350} fmt={v => v + ' kg'} />))
    expect(el.textContent).toBe('1350 kg')
    act(() => root.unmount())
  })
})
