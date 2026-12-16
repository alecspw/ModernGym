// The stretches of a gym session worth counting steps in: the session minus its cardio rows, so a
// treadmill block is not added to the gym's steps (it has its own run record). A row's window is
// the minutes (or seconds) it was done for, ending at its `at` stamp.
import { sessionType } from './health-connect.js'
import { hasCompletedWork, modeForSet } from './workout-model.ts'

const MAX_MS = 24 * 3600e3
// shortcut: a distance row with no time is guessed at 3 m/s (a brisk walk); upgrade if rows log a time.
const M_PER_S = 3

function rowMs(s) {
  const min = Number(s.min), sec = Number(s.sec), m = Number(s.m)
  const ms = min > 0 ? min * 60e3 : sec > 0 ? sec * 1e3 : m > 0 ? (m / M_PER_S) * 1e3 : 0
  return Math.min(ms, MAX_MS)
}

/** [[fromMs, toMs], ...] of the session outside its cardio rows; [] if it is all cardio or has no window. */
export function stepWindows(w) {
  const start = Number(w?.start), end = Number(w?.end)
  if (!(start > 0) || !(end > start)) return []
  if (sessionType(w) !== 'strength_training') return []
  const cut = []
  for (const e of w.entries || []) {
    for (const s of e?.sets || []) {
      if (!s || !hasCompletedWork(s)) continue
      const mode = modeForSet(s, e.target)
      if (mode !== 'cardio' && mode !== 'distance') continue
      const at = Number(s.at), ms = rowMs(s)
      if (!(at > 0) || !(ms > 0)) continue
      cut.push([Math.max(start, at - ms), Math.min(end, at)])
    }
  }
  cut.sort((a, b) => a[0] - b[0])
  const out = []
  let from = start
  for (const [a, b] of cut) {
    if (b <= a) continue
    if (a > from) out.push([from, a])
    from = Math.max(from, b)
  }
  if (end > from) out.push([from, end])
  return out
}
