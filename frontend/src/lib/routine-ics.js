// "Add to calendar" for a routine (upstream #2141): the routine as an iCalendar (.ics) event the
// phone's or computer's calendar imports. One way only: nothing in the calendar ever comes back.
//
// A routine on fixed weekdays repeats weekly on those days; one in the rotation repeats every N
// days, N being the loop's length with its rest days. The first event is the next day the plan
// has it. An all-day event unless a start time is picked; its length is the average of the last
// few workouts of that routine, else an hour. RFC 5545: CRLF line ends, text escaped, lines
// folded at 75 octets.
import { isoOf } from './format.ts'
import { sequenceOf } from './rotation.js'
import { loopIds } from './queue.ts'
import { cycleLength, cycleWeekIndex, weekdayIdsAt } from './week-cycle.js'

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
export const DEFAULT_MINUTES = 60

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
const compact = iso => iso.replace(/-/g, '')

/** TEXT value escaping (RFC 5545 3.3.11): backslash, semicolon, comma, newline. */
export function escapeText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')
}

/** One content line folded at 75 octets (UTF-8), never inside a character; CRLF + space between. */
export function foldLine(line) {
  const enc = new TextEncoder()
  const parts = []
  let cur = '', bytes = 0
  for (const ch of String(line)) {
    const n = enc.encode(ch).length
    // The first line holds 75 octets; each continuation 74 after its leading space.
    if (bytes + n > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; bytes = 0 }
    cur += ch; bytes += n
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

/** Average length in whole minutes of the last `n` timed workouts of a routine, or null. */
export function averageMinutes(workouts, routineId, n = 5) {
  const mins = (workouts || [])
    .filter(w => (Array.isArray(w?.routineIds) ? w.routineIds : [w?.routineId]).includes(routineId))
    .filter(w => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .sort((a, b) => b.start - a.start)
    .slice(0, n)
    .map(w => (w.end - w.start) / 60000)
    .filter(m => m >= 1 && m <= 600)
  return mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null
}

/**
 * When a routine comes round: `{ start, rrule }` with `start` the next ISO date it is planned on
 * from `today` (looking `horizon` days ahead through `dayRoutines(iso)`, the day plan) and
 * `rrule` the repeat, or null for a routine on no weekday and in no loop (one event on `today`).
 * Fixed weekdays come from `S.week` (or each week of a multi-week cycle, every N weeks); a routine in the loop repeats every loop length.
 * A routine that is twice in the loop gives one entry per place.
 */
export function routineSchedule(S, routineId, today, dayRoutines, horizon = 60) {
  const next = (from = today) => {
    for (let i = 0; i < horizon; i++) {
      const iso = addDays(from, i)
      if ((dayRoutines(iso) || []).includes(routineId)) return iso
    }
    return null
  }
  if (loopIds(S).has(routineId)) {
    const seq = sequenceOf(S)
    const len = seq.length
    const places = seq.map((id, i) => (id === routineId ? i : -1)).filter(i => i >= 0)
    const first = next() || today
    if (!places.length || len < 1) return [{ start: first, rrule: null }]
    // The first place it holds after today anchors the rest by their distance in the loop.
    return places.map(p => ({
      start: addDays(first, (p - places[0] + len) % len),
      rrule: `FREQ=DAILY;INTERVAL=${len}`,
    }))
  }
  // A multi-week schedule (lib/week-cycle.js): one weekly event every N weeks per weekday of
  // each week of the cycle that holds it, from the next date that is that week's.
  const n = cycleLength(S)
  if (n > 1) {
    const out = []
    for (let i = 0; i < 7 * n; i++) {
      const iso = addDays(today, i)
      const wd = new Date(iso + 'T12:00:00').getDay()
      if (weekdayIdsAt(S, cycleWeekIndex(S, iso), wd).includes(routineId)) out.push({ start: iso, rrule: `FREQ=WEEKLY;INTERVAL=${n};BYDAY=${BYDAY[wd]}` })
    }
    return out.length ? out : [{ start: today, rrule: null }]
  }
  const days = BYDAY.map((_, wd) => wd).filter(wd => [].concat(S?.week?.[wd] || []).includes(routineId))
  if (!days.length) return [{ start: today, rrule: null }]
  // The next weekday it is on, counted from today (the day plan may have moved this week's).
  let start = today
  for (let i = 0; i < 7; i++) { const iso = addDays(today, i); if (days.includes(new Date(iso + 'T12:00:00').getDay())) { start = iso; break } }
  return [{ start, rrule: 'FREQ=WEEKLY;BYDAY=' + days.map(d => BYDAY[d]).join(',') }]
}

/** The routine as plain text for the event's description: one exercise a line. */
export function routineDescription(routine, nameOf, setsLabel) {
  const lines = (routine?.ex || []).map((e, i) => {
    const what = setsLabel ? setsLabel(e) : ''
    return `${i + 1}. ${nameOf(e.id)}${what ? ', ' + what : ''}`
  })
  const note = String(routine?.note || '').trim()
  return (note ? [note, '', ...lines] : lines).join('\n')
}

const pad = n => String(n).padStart(2, '0')
const stampOf = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z` }

/**
 * The calendar file. `events`: `{ start: 'YYYY-MM-DD', rrule }` (routineSchedule); `time`:
 * 'HH:MM' local (floating) or null for all-day; `minutes` the length of a timed event.
 */
export function buildRoutineIcs({ name, description = '', events, time = null, minutes = DEFAULT_MINUTES, uidBase, now = Date.now() }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ModernGym//Routine//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  const len = Math.max(1, Math.round(Number(minutes) || DEFAULT_MINUTES))
  const hm = typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : null
  events.forEach((ev, i) => {
    lines.push('BEGIN:VEVENT', `UID:${uidBase}-${i}@moderngym`, `DTSTAMP:${stampOf(now)}`)
    if (hm) {
      const [h, m] = hm.split(':').map(Number)
      const s = new Date(ev.start + 'T00:00:00'); s.setHours(h, m, 0, 0)
      const e = new Date(s.getTime() + len * 60000)
      const local = d => `${isoOf(d).replace(/-/g, '')}T${pad(d.getHours())}${pad(d.getMinutes())}00`
      lines.push(`DTSTART:${local(s)}`, `DTEND:${local(e)}`)
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(ev.start)}`, `DTEND;VALUE=DATE:${compact(addDays(ev.start, 1))}`)
    }
    if (ev.rrule) lines.push(`RRULE:${ev.rrule}`)
    lines.push(`SUMMARY:${escapeText(name)}`)
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`)
    lines.push('TRANSP:' + (hm ? 'OPAQUE' : 'TRANSPARENT'), 'END:VEVENT')
  })
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** A file name for it: the routine's name, safe on every file system. */
export const icsFileName = name => (String(name || 'routine').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'routine') + '.ics'

