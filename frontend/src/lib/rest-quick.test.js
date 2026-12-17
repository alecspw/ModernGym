import { describe, it, expect } from 'vitest'
import { quickRestsOf, addQuickRest, removeQuickRest, quickLabel, QUICK_DEFAULT } from './rest-quick.js'

describe('quick rest times', () => {
  it('defaults when nothing is saved', () => {
    expect(quickRestsOf(undefined)).toEqual(QUICK_DEFAULT)
    expect(quickRestsOf(null)).toEqual(QUICK_DEFAULT)
  })
  it('keeps an empty list empty', () => expect(quickRestsOf([])).toEqual([]))
  it('cleans, sorts, dedupes and caps', () => {
    expect(quickRestsOf([300, 60, '90', 60, 2, 99999, 'x', 45.4])).toEqual([45, 60, 90, 300])
    expect(quickRestsOf([10, 20, 30, 40, 50, 60, 70])).toHaveLength(6)
  })
  it('adds and removes', () => {
    expect(addQuickRest([60], 45)).toEqual([45, 60])
    expect(addQuickRest([60], 60)).toEqual([60])
    expect(addQuickRest([10, 20, 30, 40, 50, 60], 5)).toEqual([10, 20, 30, 40, 50, 60])
    expect(removeQuickRest(undefined, 90)).toEqual([60, 120, 180, 300])
  })
  it('labels', () => {
    expect(quickLabel(45)).toBe('45s')
    expect(quickLabel(120)).toBe('2m')
    expect(quickLabel(150)).toBe('2m30s')
  })
})
