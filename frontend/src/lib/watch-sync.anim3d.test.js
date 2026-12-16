import { describe, it, expect } from 'vitest'
import { with3d } from './watch-sync.ts'
import { readWatchPrefs, writeWatchPrefs } from './watch-settings.js'

describe('3D figure animations for the watch', () => {
  it('sends frames when drawn, holds back while drawing, keeps the drawing when it failed', () => {
    const clips = [{ exId: 'a', path: 'a.webp' }, { exId: 'b', path: 'b.webp' }, { exId: 'c', path: 'c.webp' }, { exId: 'd', path: 'd.webp' }]
    const ready = new Map([['a', ['AA', 'BB']], ['b', null], ['c', false]])
    const out = with3d(clips, ready)
    expect(out).toEqual([{ exId: 'a', frames: ['AA', 'BB'], delay: 0.2 }, { exId: 'c', path: 'c.webp' }])
  })
  it('the watch animation choice defaults to the drawing and keeps 3d', () => {
    expect(readWatchPrefs().anim).toBe('drawing')
    expect(writeWatchPrefs({ anim: '3d' }).anim).toBe('3d')
    expect(writeWatchPrefs({ anim: 'x' }).anim).toBe('drawing')
  })
})
