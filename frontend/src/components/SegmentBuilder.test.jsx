// @vitest-environment happy-dom
// The treadmill blocks editor: presets, a block's kind and speed, add and remove.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi, afterEach } from 'vitest'
import SegmentBuilder from './SegmentBuilder.jsx'
import { defaultCircuit } from '../lib/circuit.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root, box
function mount(cfg, S = {}) {
  const onChange = vi.fn()
  box = document.createElement('div'); document.body.appendChild(box)
  root = createRoot(box)
  act(() => root.render(<SegmentBuilder cfg={cfg} S={S} onChange={onChange} />))
  return onChange
}
afterEach(() => { act(() => root.unmount()); box.remove() })
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const byText = txt => [...box.querySelectorAll('button')].find(b => b.textContent.trim() === txt)

describe('SegmentBuilder', () => {
  it('lists every block with a kind, speed and incline', () => {
    mount(defaultCircuit('treadmill'))
    expect(box.querySelectorAll('.sb-seg')).toHaveLength(3)
    expect(box.querySelector('select').value).toBe('warm')
    expect(box.querySelector('[aria-label$="Speed"]')).not.toBe(null)
  })

  it('hands back a cleaned config for a preset, a new block, a kind and a removal', () => {
    const cfg = defaultCircuit('treadmill')
    const onChange = mount(cfg)
    click(byText('Hill intervals'))
    expect(onChange.mock.calls[0][0].segs.some(x => x.incline === 6)).toBe(true)
    click(byText('Add segment'))
    expect(onChange.mock.calls[1][0].segs).toHaveLength(4)
    const sel = box.querySelector('select')
    act(() => { sel.value = 'walk'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(onChange.mock.calls[2][0].segs[0].k).toBe('walk')
    click(box.querySelector('.sb-del'))
    expect(onChange.mock.calls[3][0].segs).toHaveLength(2)
  })

  it('makes a block open ("Just run") and back, and never removes the last block', () => {
    const onChange = mount(defaultCircuit('treadmill', 'open'))
    expect(box.querySelector('.sb-del').disabled).toBe(true)
    const open = box.querySelector('.sb-seg .sb-open')
    expect(open.getAttribute('aria-pressed')).toBe('true')
    click(open)
    expect(onChange.mock.calls[0][0].segs[0].sec).toBe(600)
  })
})
