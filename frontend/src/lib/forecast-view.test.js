import { describe, it, expect } from 'vitest'
import { hiddenText, goalLine, rangeText } from './forecast-view.js'

const r = { status: 'range' }
describe('forecast wording', () => {
  it('says why a forecast is hidden', () => {
    expect(hiddenText('few', { have: 4 })).toBe('Needs 6 workouts in the last 16 weeks for a forecast. You have 4.')
    expect(hiddenText('stale')).toBe('Not enough recent data for a forecast.')
  })
  it('tells too far, not at this rate and a range apart', () => {
    expect(goalLine('120 kg', { status: 'far' })).toBe('Goal 120 kg: more than 12 weeks away at this pace')
    expect(goalLine('120 kg', { status: 'no' })).toBe('Goal 120 kg: not at this rate')
    expect(goalLine('120 kg', r, { earliest: '2027-02-03', latest: '2027-02-24' })).toMatch(/^Goal 120 kg: likely .+ to .+$/)
    expect(goalLine('120 kg', r, { earliest: '2027-02-03', latest: null })).toMatch(/^Goal 120 kg: likely after /)
  })
  it('a round number is only named when there is a date', () => {
    expect(goalLine('120 kg', { status: 'far' }, null, true)).toBeNull()
    expect(goalLine('120 kg', r, { earliest: '2027-02-03', latest: '2027-02-24' }, true)).toMatch(/^Next round number 120 kg: likely/)
    expect(goalLine('x', null)).toBeNull()
  })
  it('range', () => { expect(rangeText(114.6, 125.2, 'kg')).toContain('115') })
})
