// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReorderSheet } from './ReorderSheet.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null })

describe('ReorderSheet', () => {
  it('lists the units with a handle each, in order, and a superset is one row', () => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
    act(() => root.render(<ReorderSheet units={[{ key: 'a', name: 'Bench' }, { key: 'b', name: 'Row + Curl' }, { key: 'c', name: 'Squat' }]} onMove={vi.fn()} close={vi.fn()} />))
    expect([...container.querySelectorAll('.wk-reorder-n')].map(n => n.textContent)).toEqual(['Bench', 'Row + Curl', 'Squat'])
    expect(container.querySelectorAll('.wk-grip')).toHaveLength(3)
    expect(container.querySelector('.wk-grip').getAttribute('aria-label')).toBe('Move Bench')
  })
  it('a grip drag is the same gesture as every other list: the arrow keys move the row and report the new place', () => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
    const onMove = vi.fn()
    act(() => root.render(<ReorderSheet units={[{ key: 'a', name: 'Bench' }, { key: 'b', name: 'Row' }]} onMove={onMove} close={vi.fn()} />))
    const grip = container.querySelectorAll('.wk-grip')[0]
    act(() => { grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
    expect(onMove).toHaveBeenCalledWith(0, 1)
    expect([...container.querySelectorAll('.wk-reorder-n')].map(n => n.textContent)).toEqual(['Row', 'Bench'])
  })
})
