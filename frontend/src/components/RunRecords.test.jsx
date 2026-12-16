// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import RunRecords from './RunRecords.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const render = el => { const host = document.createElement('div'); act(() => createRoot(host).render(el)); return host }

describe('RunRecords', () => {
  it('hides without runs', () => expect(render(<RunRecords records={{ k1: null, k5: null, k10: null, longest: null, pace: null }} unit="km" />).innerHTML).toBe(''))
  it('lists what exists, in the profile unit', () => {
    const h = render(<RunRecords unit="mi" records={{ k1: { v: 300, d: '2026-10-01', wid: 'a' }, k5: null, k10: null, longest: { v: 8, d: '2026-10-02', wid: 'b' }, pace: { v: 300, d: null, wid: 'a' } }} />)
    expect(h.querySelectorAll('[data-run-record]').length).toBe(3)
    expect(h.textContent).toContain('5:00')
    expect(h.textContent).toContain('/mi')
  })
})
