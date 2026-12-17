// The guided plan builder (Plan → Build a plan): a few answers in, a weekly plan out. Pure: it
// picks a split from the days and the experience, takes that split's routines from the starter
// plans (api/coach/core/starter-plans.js, the same data the starter chooser loads), fits them to
// the equipment (lib/starter.js fitRoutines), trims them to the session length and sets sets ×
// reps from the goal and a progression rule from the experience. Nothing here writes to S:
// materializePlan mints the routines and applyBuiltPlan puts them in a draft state.
import { uid } from './format.ts'
import { STARTER_PLANS } from '../../../api/coach/core/starter-plans.js'
import { fitRoutines, starterEntry } from './starter.js'

export const GOALS = ['strength', 'muscle', 'general']
export const LEVELS = ['beginner', 'intermediate', 'advanced']
export const LENGTHS = [30, 45, 60, 90]
export const DAYS_MIN = 2
export const DAYS_MAX = 6

// The weekdays (0 = Sunday) a plan of n days lands on: spread out, with the weekend kept for
// last so a short week has rest days between its sessions.
export const WEEKDAYS = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] }

/** The split for this many days at this experience. */
export function pickSplit(days, level) {
  if (days <= 3) return 'full-body'
  if (days === 4 || level === 'beginner') return 'upper-lower'
  return 'ppl'
}

// The routine keys of a split, one per training day, in week order. Six days of push / pull /
// legs runs it twice; five adds an upper and a lower day after it.
function dayKeys(split, days) {
  const cycle = split === 'full-body' ? ['fb-a', 'fb-b', 'fb-c']
    : split === 'upper-lower' ? ['upper-a', 'lower-a', 'upper-b', 'lower-b']
      : days === 5 ? ['push', 'pull', 'legs', 'upper-a', 'lower-a'] : ['push', 'pull', 'legs']
  return Array.from({ length: days }, (_, i) => cycle[i % cycle.length])
}

// How many exercises fit in a session of this many minutes.
export const exercisesFor = minutes => (minutes <= 30 ? 4 : minutes <= 45 ? 5 : minutes <= 60 ? 6 : 8)

// Sets × reps by goal: the first two lifts of a routine are its main lifts, the rest accessories.
const SCHEME = {
  strength: { main: [5, 5], acc: [3, 8] },
  muscle: { main: [4, 8], acc: [3, 12] },
  general: { main: [3, 10], acc: [2, 12] },
}

/** The progression rule for an experience level (lib/progression.ts ROUTINE_POLICIES). */
export const progressionFor = level => (level === 'beginner' ? 'linear' : level === 'intermediate' ? 'double' : 'undulating')

// All the routines a split may use, by key, from every starter plan that holds them.
const ROUTINES = Object.fromEntries(Object.values(STARTER_PLANS).flatMap(p => p.routines).map(r => [r[0], r]))

/**
 * The proposed plan, or null for answers that are not complete.
 * answers = { goal, days, minutes, level, equipment?: string[] | null, machines?: string[] }
 * → { split, prog, routines: [{ key, name, emoji, lines: [[exId, sets, reps|sec, mode?]] }], schedule: [{ day, key }], fit? }
 */
export function generatePlan({ goal, days, minutes, level, equipment = null, machines } = {}) {
  if (!GOALS.includes(goal) || !LEVELS.includes(level) || !WEEKDAYS[days] || !(minutes > 0)) return null
  const split = pickSplit(days, level)
  const keys = dayKeys(split, days)
  const unique = [...new Set(keys)].map(k => ROUTINES[k])
  const fit = equipment ? fitRoutines(unique, equipment, machines) : null
  const source = fit ? fit.routines : unique
  const max = exercisesFor(minutes)
  const scheme = SCHEME[goal]
  const routines = source.map(([key, name, emoji, list]) => ({
    key, name, emoji,
    lines: list.slice(0, max).map(([id, , amount, mode], i) => {
      if (mode === 'time') return [id, 3, amount, 'time']
      const [sets, reps] = i < 2 ? scheme.main : scheme.acc
      return [id, level === 'beginner' ? Math.min(sets, 3) : sets, reps]
    }),
  }))
  const have = new Set(routines.map(r => r.key))
  const schedule = keys.map((key, i) => ({ day: WEEKDAYS[days][i], key })).filter(s => have.has(s.key))
  return { split, prog: progressionFor(level), routines, schedule, ...(fit && { fit: { swapped: fit.swapped, dropped: fit.dropped } }) }
}

/** Fresh routine objects (new ids) and the weekdays they go on. */
export function materializePlan(plan) {
  const idOf = {}
  const routines = plan.routines.map(r => {
    const id = uid()
    idOf[r.key] = id
    return { id, name: r.name, emoji: r.emoji, prog: plan.prog, ex: r.lines.map(starterEntry) }
  })
  return { routines, week: plan.schedule.map(({ day, key }) => ({ day, routineId: idOf[key] })) }
}

/**
 * Adds the routines and makes the week exactly the plan's: its days get their routine, every
 * other day becomes a rest day, and the schedule switches to a fixed week. Returns what the
 * Undo needs to put the week back.
 */
export function applyBuiltPlan(s, built) {
  const before = { week: JSON.parse(JSON.stringify(s.week || {})), scheduleMode: s.scheduleMode ?? null, ids: built.routines.map(r => r.id) }
  s.routines.push(...built.routines)
  const week = {}
  for (const { day, routineId } of built.week) week[day] = [routineId]
  for (const d of [0, 1, 2, 3, 4, 5, 6]) s.week[d] = week[d] || []
  if (s.scheduleMode === 'rotation') s.scheduleMode = 'week'
  return before
}

/** Takes a built plan back out: its routines go, the week and the schedule mode come back. */
export function undoBuiltPlan(s, before) {
  const ids = new Set(before.ids)
  s.routines = s.routines.filter(r => !ids.has(r.id))
  for (const d of [0, 1, 2, 3, 4, 5, 6]) s.week[d] = before.week[d] ?? []
  if (before.scheduleMode == null) delete s.scheduleMode
  else s.scheduleMode = before.scheduleMode
}
