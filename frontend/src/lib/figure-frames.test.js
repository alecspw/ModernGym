// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const fig = { render: vi.fn(), dispose: vi.fn() }
const createFigure = vi.fn((host) => { host.appendChild(document.createElement('canvas')); return fig })
vi.mock('./figure3d/scene.js', () => ({ createFigure }))
vi.mock('./figure3d/spec.js', () => ({ figureSpecFor: async id => id === 'own' ? null : { pattern: 'bench_press', params: { grip: 'wide' } } }))

import { framesFor, FRAMES, _clearForTest } from './figure-frames.js'

beforeEach(() => {
  _clearForTest(); createFigure.mockClear(); fig.dispose.mockClear()
  HTMLCanvasElement.prototype.getContext = () => ({ drawImage: vi.fn() })
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,QUJD'
})

describe('figure frames', () => {
  it('draws one frozen scene per phase, frees each, and caches', async () => {
    const f = await framesFor('0025')
    expect(f).toHaveLength(FRAMES)
    expect(f[0]).toBe('QUJD')
    expect(createFigure).toHaveBeenCalledTimes(FRAMES)
    expect(createFigure.mock.calls.map(c => c[1].freeze)).toEqual(Array.from({ length: FRAMES }, (_, i) => i / FRAMES))
    expect(fig.dispose).toHaveBeenCalledTimes(FRAMES)
    expect(document.body.children).toHaveLength(0)
    await framesFor('0025')
    expect(createFigure).toHaveBeenCalledTimes(FRAMES)
  })
  it('gives null without a pattern, and when WebGL fails', async () => {
    expect(await framesFor('own')).toBeNull()
    createFigure.mockImplementationOnce(() => { throw new Error('no webgl') })
    expect(await framesFor('0026')).toBeNull()
    expect(document.body.children).toHaveLength(0)
  })
})
