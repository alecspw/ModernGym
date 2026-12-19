import { describe, it, expect } from 'vitest'
import { escapeText, foldLine, averageMinutes, routineSchedule, routineDescription, buildRoutineIcs, icsFileName, DEFAULT_MINUTES } from './routine-ics.js'

describe('routine-ics', () => {
  it('escapes text values', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })
  it('folds at 75 octets without splitting characters', () => {
    const long = 'DESCRIPTION:' + 'é'.repeat(80)
    const folded = foldLine(long)
    const enc = new TextEncoder()
    for (const part of folded.split('\r\n')) expect(enc.encode(part).length).toBeLessThanOrEqual(75)
    expect(folded.split('\r\n').map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(long)
    expect(foldLine('SHORT:x')).toBe('SHORT:x')
  })
  it('averages recent workouts of the routine', () => {
    const w = (rid, min, start) => ({ routineIds: [rid], start, end: start + min * 60000 })
    expect(averageMinutes([w('a', 40, 1e12), w('a', 50, 2e12), w('b', 90, 3e12)], 'a')).toBe(45)
    expect(averageMinutes([{ routineId: 'a', start: 1e12, end: 1e12 + 30 * 60000 }], 'a')).toBe(30)
    expect(averageMinutes([], 'a')).toBe(null)
  })
  it('weekly routine: BYDAY and next matching day', () => {
    const S = { routines: [{ id: 'a' }], week: { 1: ['a'], 4: ['a'] } }
    // 2026-12-19 is a Saturday; next Monday is the 21st.
    expect(routineSchedule(S, 'a', '2026-12-19', () => [])).toEqual([{ start: '2026-12-21', rrule: 'FREQ=WEEKLY;BYDAY=MO,TH' }])
  })
  it('rotation routine: every N days from the next planned day', () => {
    const S = { routines: [{ id: 'a' }, { id: 'b' }], rotation: { id: 'r', sequence: ['a', 'rest', 'b'] }, queue: { ids: ['a', 'b'], rotationId: 'r', since: 0, startsOn: '2026-12-01' } }
    const plan = iso => (iso === '2026-12-21' ? ['b'] : [])
    expect(routineSchedule(S, 'b', '2026-12-19', plan)).toEqual([{ start: '2026-12-21', rrule: 'FREQ=DAILY;INTERVAL=3' }])
  })
  it('unscheduled routine: one event today', () => {
    expect(routineSchedule({ routines: [{ id: 'a' }], week: {} }, 'a', '2026-12-19', () => [])).toEqual([{ start: '2026-12-19', rrule: null }])
  })
  it('describes the routine', () => {
    expect(routineDescription({ note: 'Go', ex: [{ id: 'x' }, { id: 'y' }] }, id => id.toUpperCase(), () => '3 × 8')).toBe('Go\n\n1. X, 3 × 8\n2. Y, 3 × 8')
  })
  it('builds an all-day and a timed calendar with CRLF', () => {
    const allDay = buildRoutineIcs({ name: 'Push, day', description: 'a\nb', events: [{ start: '2026-12-21', rrule: 'FREQ=WEEKLY;BYDAY=MO' }], uidBase: 'r1', now: Date.UTC(2026, 11, 19) })
    expect(allDay).toContain('DTSTART;VALUE=DATE:20261221\r\nDTEND;VALUE=DATE:20261222\r\n')
    expect(allDay).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO\r\n')
    expect(allDay).toContain('SUMMARY:Push\\, day\r\n')
    expect(allDay).toContain('DESCRIPTION:a\\nb\r\n')
    expect(allDay).toContain('DTSTAMP:20261219T000000Z')
    expect(allDay.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(allDay.replace(/\r\n/g, '')).not.toMatch(/\n/)
    const timed = buildRoutineIcs({ name: 'P', events: [{ start: '2026-12-21', rrule: null }], time: '18:30', minutes: 45, uidBase: 'r1' })
    expect(timed).toContain('DTSTART:20261221T183000\r\nDTEND:20261221T191500\r\n')
    expect(timed).not.toContain('RRULE')
    expect(DEFAULT_MINUTES).toBe(60)
  })
  it('makes a safe file name', () => {
    expect(icsFileName('Push / Pull: A')).toBe('Push-Pull-A.ics')
    expect(icsFileName('')).toBe('routine.ics')
  })
})
