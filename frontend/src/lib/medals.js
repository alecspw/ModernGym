// Medals: bronze, silver and gold for what a lifter has done, never for what they bought.
//
// Two groups:
//   lift        per exercise, by how many personal records it holds in the PR timeline
//               (lib/pr-timeline.js): 3, 10 and 25. A record is a set that beat the history before
//               it, so these come steadily for a lift trained often and never for one done once.
//   milestone   workouts logged (25, 100, 250), the best week streak (lib/streak.ts best: 4, 12,
//               26 weeks) and total volume lifted (50,000, 250,000 and 1,000,000 kg, or 100,000,
//               500,000 and 2,000,000 lb in a pound profile: rounder numbers than a conversion).
// Bodyweight multiples are left out on purpose: they mean something on a squat and nothing on a
// curl, and a per-lift table of them would be one more thing to keep honest.
export const MEDAL_TIERS = ['bronze', 'silver', 'gold']
export const LIFT_PR_STEPS = [3, 10, 25]
export const WORKOUT_STEPS = [25, 100, 250]
export const STREAK_STEPS = [4, 12, 26]
export const VOLUME_STEPS = { kg: [50000, 250000, 1000000], lb: [100000, 500000, 2000000] }

/** The tier `value` reaches on `steps` (null below the first) and the next step (null at gold). */
export function tierOf(value, steps) {
  const v = Number(value) || 0
  let i = -1
  steps.forEach((s, k) => { if (v >= s) i = k })
  return { tier: i >= 0 ? MEDAL_TIERS[i] : null, next: i + 1 < steps.length ? steps[i + 1] : null, value: v }
}

/**
 * Every medal, earned or not: `[{ id, group, kind, exId?, tier, value, next, steps }]`. Milestones
 * first (workouts, streak, volume), then the lifts with at least one record, most records first.
 * `{ workouts, bestStreak, volume, unit, liftPrs: { [exId]: n } }`.
 */
export function medalsOf({ workouts = 0, bestStreak = 0, volume = 0, unit = 'kg', liftPrs = {} } = {}) {
  const vSteps = VOLUME_STEPS[unit === 'lb' ? 'lb' : 'kg']
  const out = [
    { id: 'workouts', group: 'milestone', kind: 'workouts', steps: WORKOUT_STEPS, ...tierOf(workouts, WORKOUT_STEPS) },
    { id: 'streak', group: 'milestone', kind: 'streak', steps: STREAK_STEPS, ...tierOf(bestStreak, STREAK_STEPS) },
    { id: 'volume', group: 'milestone', kind: 'volume', steps: vSteps, ...tierOf(Math.round(volume), vSteps) },
  ]
  const lifts = Object.entries(liftPrs || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
  for (const [exId, n] of lifts) out.push({ id: 'lift:' + exId, group: 'lift', kind: 'lift', exId, steps: LIFT_PR_STEPS, ...tierOf(n, LIFT_PR_STEPS) })
  return out
}

/** How many medals of each tier are earned (a gold counts once, as gold). */
export function medalTally(list) {
  const out = { bronze: 0, silver: 0, gold: 0 }
  for (const m of list || []) if (m.tier) out[m.tier]++
  return out
}
