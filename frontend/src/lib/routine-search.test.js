import { describe, it, expect } from 'vitest'
import { filterRoutines } from './routine-search.js'

const text = e => ({ a: 'Bench Press', b: 'Sentadilla Búlgara', c: 'Row' })[e.id]
const rs = [
  { id: 1, name: 'Push Day', folder: 'Étapes', ex: [{ id: 'a' }] },
  { id: 2, name: 'Legs', ex: [{ id: 'b' }] },
  { id: 3, name: 'Pull', ex: [{ id: 'c' }] },
]
const ids = q => filterRoutines(rs, q, text).map(r => r.id)

describe('filterRoutines', () => {
  it('returns everything for a blank query', () => expect(ids('  ')).toEqual([1, 2, 3]))
  it('matches name, folder and exercise, ignoring case and accents', () => {
    expect(ids('PUSH')).toEqual([1])
    expect(ids('etapes')).toEqual([1])
    expect(ids('bulgara')).toEqual([2])
    expect(ids('bench')).toEqual([1])
  })
  it('needs every word', () => {
    expect(ids('push bench')).toEqual([1])
    expect(ids('push row')).toEqual([])
  })
})
