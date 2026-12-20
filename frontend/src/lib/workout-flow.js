// The workout layouts, and the pieces of the 'flow' one that are plain data (components/WorkoutFlow.jsx).
//
// flow: one scrolling list, the current exercise open and every other one a single line. It is the
// Modern theme's layout until someone picks one (Settings > Workout > Layout, the first-workout
// question, the workout's own Layout menu), which sets S.workoutViewSet. A profile that saved
// List, Compact or Focus before flow existed keeps it; only the untouched 'cards' default moves.

export const WORKOUT_VIEWS = ['cards', 'list', 'compact', 'focus', 'flow']

const known = v => WORKOUT_VIEWS.includes(v)

/** The saved layout as Settings shows it. */
export function savedWorkoutView(S) {
  const v = S?.workoutView
  if (S?.workoutViewSet || S?.theme !== 'modern') return known(v) ? v : 'cards'
  return known(v) && v !== 'cards' ? v : 'flow'
}

/** The layout this session renders: its own pick from the Layout menu, else the saved one. A
 *  session's 'cards' is the snapshot beginWorkout takes of the default, so it follows the save. */
export function sessionWorkoutView(S, A) {
  const own = A?.workoutView
  if (!known(own)) return savedWorkoutView(S)
  if (A.viewPicked || own !== 'cards') return own
  return savedWorkoutView(S) === 'flow' ? 'flow' : 'cards'
}

/** "A1", "A2", "B1": a label per exercise of a superset, by entry index. Lone exercises have none. */
export function supersetLabels(units) {
  const out = {}
  let n = 0
  for (const u of units) {
    if (u.length < 2) continue
    const letter = n < 26 ? String.fromCharCode(65 + n) : String(n + 1)
    n++
    u.forEach((idx, k) => { out[idx] = letter + (k + 1) })
  }
  return out
}

/** A set's timer as it runs (set.t0) and as it ended (set.dur, whole seconds). */
export const setTiming = (set, now = Date.now()) => set?.t0 && !set.done
  ? { running: true, sec: Math.max(0, Math.floor((now - set.t0) / 1000)) }
  : { running: false, sec: Number.isFinite(set?.dur) ? set.dur : null }

/** Stamps the duration on a set being ticked while its timer runs. Mutates; returns the set. */
export function stampSetDuration(set, now = Date.now()) {
  if (!set || set.done || !set.t0) return set
  set.dur = Math.max(0, Math.round((now - set.t0) / 1000))
  delete set.t0
  return set
}

/** Whether a set of this exercise is being timed: switching away is held until it is done. */
export const timingSetIn = entry => !!entry?.sets?.some(x => x.t0 && !x.done)

export const fmtClock = sec => Math.floor(Math.max(0, sec) / 60) + ':' + String(Math.max(0, sec) % 60).padStart(2, '0')
