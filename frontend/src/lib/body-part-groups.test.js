import { describe, it, expect } from 'vitest'
import { bodyGroupOf, groupByBodyPart, BODY_GROUPS } from './body-part-groups.js'

describe('body part groups', () => {
  it('maps catalogue body parts', () => {
    expect(bodyGroupOf({ bp: 'upper arms' })).toBe('Arms')
    expect(bodyGroupOf({ bp: 'waist' })).toBe('Core')
    expect(bodyGroupOf({ bp: 'lower legs' })).toBe('Legs')
    expect(bodyGroupOf({ bp: 'cardio' })).toBe('Cardio and other')
  })
  it('falls back to muscles, then other', () => {
    expect(bodyGroupOf({ bp: '', tg: 'lats' })).toBe('back')
    expect(bodyGroupOf({})).toBe('Cardio and other')
  })
  it('groups in order, keeps item order, drops empty sections', () => {
    const list = [{ id: 1, bp: 'waist' }, { id: 2, bp: 'chest' }, { id: 3, bp: 'waist' }]
    const g = groupByBodyPart(list)
    expect(g.map(x => x.group)).toEqual(['Chest', 'Core'])
    expect(g[1].items.map(x => x.id)).toEqual([1, 3])
    expect(BODY_GROUPS).toHaveLength(7)
  })
})
