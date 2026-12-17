import { describe, it, expect, vi } from 'vitest'

const made = []
vi.mock('three', async (orig) => ({
  ...(await orig()),
  WebGLRenderer: class { constructor() { made.push(this); this.shadowMap = {}; this.dispose = vi.fn(); this.forceContextLoss = vi.fn() } setPixelRatio() {} setScissorTest() {} },
}))
const { acquireGL, sharedUsers } = await import('./shared-gl.js')

// Every figure on screen shares one WebGL context (phones allow only a few); it is let go a moment after the
// last figure goes, so flipping between exercises does not rebuild it.
describe('figure3d shared renderer', () => {
  it('shares one renderer and releases it after the last figure', () => {
    vi.useFakeTimers()
    const a = acquireGL(), b = acquireGL()
    expect(made.length).toBe(1)
    expect(a.renderer).toBe(b.renderer)
    expect(sharedUsers()).toBe(2)
    a.release(); a.release() // twice is harmless
    expect(sharedUsers()).toBe(1)
    b.release()
    expect(made[0].dispose).not.toHaveBeenCalled()
    const c = acquireGL() // back within the grace period: the same renderer
    expect(c.renderer).toBe(made[0])
    c.release()
    vi.advanceTimersByTime(5000)
    expect(made[0].dispose).toHaveBeenCalled()
    acquireGL().release()
    expect(made.length).toBe(2)
    vi.useRealTimers()
  })
})
