// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { routineIcs } from './CalendarExport.jsx'

describe('Add to calendar', () => {
  it('writes the routine with its weekdays, average length and exercises', () => {
    const r = { id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, w: 60 }] }
    const now = Date.now()
    const S = { unit: 'kg', routines: [r], week: { 2: ['r1'] }, dayPlan: {}, workouts: [{ routineIds: ['r1'], start: now - 864e5, end: now - 864e5 + 50 * 60000, d: '2026-01-01', entries: [] }] }
    const ics = routineIcs(S, r, '07:00')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU')
    expect(ics).toMatch(/DTSTART:\d{8}T070000\r\nDTEND:\d{8}T075000/)
    expect(ics).toMatch(/DESCRIPTION:1\. .+/)
    expect(ics).toContain('SUMMARY:Push')
  })
})
