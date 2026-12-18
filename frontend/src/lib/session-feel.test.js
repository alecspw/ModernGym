import { describe, expect, it } from 'vitest'
import { feelOf, pickFeel } from './session-feel.js'

describe('session feel', () => {
  it('picks, changes and clears with a second tap', () => {
    const w = {}
    pickFeel(w, 3); expect(feelOf(w)).toBe(3)
    pickFeel(w, 5); expect(w.feel).toBe(5)
    pickFeel(w, 5); expect('feel' in w).toBe(false)
  })
  it('ignores anything off the scale', () => {
    expect(feelOf({ feel: 9 })).toBeNull()
    expect(feelOf({ feel: '3' })).toBeNull()
    const w = { feel: 2 }; pickFeel(w, 7); expect('feel' in w).toBe(false)
    expect(() => pickFeel(null, 1)).not.toThrow()
  })
})
