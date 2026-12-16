import { describe, expect, it } from 'vitest'
import { cueAt, cueCrossed } from './countdown-cues.ts'

describe('countdown cues', () => {
  it('names the cue due at each second', () => {
    expect([10, 5, 3, 2, 1, 0, 7].map(l => cueAt(l, 60))).toEqual(['ten', 'five', 3, 2, 1, 'end', null])
  })
  it('skips the 10 s cue in a hold under 20 s', () => {
    expect(cueAt(10, 19)).toBeNull()
    expect(cueAt(10, 20)).toBe('ten')
  })
  it('fires each cue once, also over a skipped tick', () => {
    expect(cueCrossed(11, 10, 60)).toEqual(['ten'])
    expect(cueCrossed(10, 10, 60)).toEqual([])
    expect(cueCrossed(6, 2, 60)).toEqual(['five', 3, 2])
    expect(cueCrossed(1.2, 0, 30)).toEqual([1, 'end'])
  })
})
