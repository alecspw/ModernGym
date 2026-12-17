// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Media, { NATURAL_MAX_PX, showsNatural } from './Media.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({ S: { gifSize: 'full' } }))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: mocks.S, update: () => {} })
  const useStore = selector => selector(snap())
  useStore.getState = snap
  return { useStore }
})

const EX = { id: 'bench', n: 'bench press', gif: 'bench.gif', img: 'bench.jpg' }
let host, root
beforeEach(() => {
  mocks.S = { gifSize: 'full' }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = props => act(() => root.render(<Media ex={EX} {...props} />))

describe('180 px media shown near its own size', () => {
  it('only builds with the 180 px files cap the picture', () => {
    expect(showsNatural(180)).toBe(true)
    expect(showsNatural(360)).toBe(false)
    expect(showsNatural(720)).toBe(false)
    expect(NATURAL_MAX_PX).toBeGreaterThanOrEqual(180)
    expect(NATURAL_MAX_PX).toBeLessThanOrEqual(240)
  })

  it('caps the full-size picture on the web build, centred by object-fit, never pixelated', () => {
    mount({})
    const box = host.querySelector('.exmedia')
    expect(box.hasAttribute('data-natural')).toBe(true)
    const img = box.querySelector('img')
    expect(img.style.maxHeight).toBe(NATURAL_MAX_PX + 'px')
    expect(img.style.imageRendering).toBe('')
  })

  it('leaves the compact and mini sizes alone', () => {
    mount({ compact: true })
    expect(host.querySelector('.exmedia').hasAttribute('data-natural')).toBe(false)
    expect(host.querySelector('.exmedia img').style.maxHeight).toBe('')
    mocks.S = { gifSize: 'mini' }
    mount({ minimizable: true })
    expect(host.querySelector('.exmedia').hasAttribute('data-natural')).toBe(false)
  })
})
