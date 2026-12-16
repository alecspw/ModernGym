// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import FormChecks from './FormChecks.jsx'

const mount = () => { const el = document.createElement('div'); document.body.append(el); const r = createRoot(el); act(() => r.render(<FormChecks exId="0043" />)); return { el, r } }
afterEach(() => { document.body.innerHTML = '' })

describe('FormChecks', () => {
  it('renders nothing without notes or videos', () => {
    useStore.setState({ S: { ...DEF, workouts: [] } })
    const { el } = mount()
    expect(el.innerHTML).toBe('')
  })
  it('lists the latest notes under a title', () => {
    useStore.setState({ S: { ...DEF, workouts: [{ d: '2026-09-01', entries: [{ id: '0043', sets: [{ w: 60, r: 5, note: 'grip slipped' }] }] }] } })
    const { el } = mount()
    expect(el.querySelector('h4').textContent).toBe('Form checks')
    expect(el.querySelectorAll('li')).toHaveLength(1)
    expect(el.textContent).toContain('grip slipped')
  })
})
