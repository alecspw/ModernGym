import { describe, expect, test } from 'vitest'
import { setNoteOf, withSetNote, setNotesFor, SET_NOTE_MAX } from './set-notes.js'

describe('a note on one set', () => {
  test('is kept trimmed and short, and a blank one is no note', () => {
    expect(withSetNote({ w: 80, r: 8 }, '  grip slipped \n')).toEqual({ w: 80, r: 8, note: 'grip slipped' })
    expect(withSetNote({ w: 80, r: 8, note: 'x' }, '  ')).toEqual({ w: 80, r: 8 })
    expect(withSetNote({}, 'a'.repeat(300)).note).toHaveLength(SET_NOTE_MAX)
    expect(setNoteOf({ note: ' easy ' })).toBe('easy')
    expect(setNoteOf({})).toBe('')
    expect(setNoteOf(null)).toBe('')
  })
})

describe('setNotesFor', () => {
  const S = { workouts: [
    { d: '2026-08-01', entries: [{ id: 'a', sets: [{ w: 50, r: 5, note: 'old' }] }] },
    { d: '2026-09-01', entries: [{ id: 'a', sets: [{ w: 60, r: 5 }, { w: 62, r: 5, note: ' twinge ' }, { w: 64, r: 4, note: 'easy', warm: true }] }, { id: 'b', sets: [{ note: 'other' }] }] },
    { d: '2026-09-05', entries: [{ id: 'a', sets: [{ w: 70, r: 3, note: 'grip' }] }] },
  ] }
  test('newest first, skips empty notes and other exercises, caps at n', () => {
    expect(setNotesFor(S, 'a', 3).map(x => x.note)).toEqual(['grip', 'easy', 'twinge'])
    expect(setNotesFor(S, 'a', 2)).toHaveLength(2)
    expect(setNotesFor(S, 'a')[0]).toMatchObject({ date: '2026-09-05', w: 70, r: 3 })
    expect(setNotesFor(S, 'zzz')).toEqual([])
    expect(setNotesFor(null, 'a')).toEqual([])
  })
})
