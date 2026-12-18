// Muscles a session would load that are already over this week's target and still recovering.
import { loadOfRoutine } from './muscles.ts'
import { weeklyMuscleSets } from './muscle-targets.js'
import { fatigueOf, LB_TO_KG } from './recovery.ts'
import { fatigueStateOf } from './recovery-view.js'
import { lastBW } from './history.ts'
import { activityStimuli } from './activities.js'
import { todayISO } from './format.ts'
import { t } from './i18n.js'
import { personalHalfLives } from './recovery-learn.js'

/** `exIds`: exercise ids or routine-style { id, sets } items. Returns [{ slug, name, sets, hi }]. */
export function overAndTired(S, exIds, { now = Date.now(), today = todayISO(), memo } = {}) {
  const ex = (exIds || []).map(x => (typeof x === 'string' ? { id: x } : x)).filter(x => x?.id)
  if (!ex.length) return []
  const load = loadOfRoutine({ ex })
  // `memo` ({}): the week's sets and the fatigue do not depend on the exercises, so a caller asking about many shares them.
  const week = memo ? (memo.week ||= weeklyMuscleSets(S, today)) : weeklyMuscleSets(S, today)
  const rows = week.filter(r => r.status === 'above' && (load[r.slug] || 0) > 0)
  if (!rows.length) return []
  const bw = lastBW(S)
  const bodyweightKg = bw && bw.w > 0 ? (S.unit === 'lb' ? bw.w * LB_TO_KG : bw.w) : undefined
  const calc = () => fatigueOf(S.workouts, now, { bodyweightKg, unit: S.unit, activities: activityStimuli(S, now), halfLives: personalHalfLives(S) })
  const fatigue = memo ? (memo.fatigue ||= calc()) : calc()
  return rows.filter(r => fatigueStateOf(fatigue[r.slug] || 0) !== 'ready').map(({ slug, name, sets, hi }) => ({ slug, name, sets, hi }))
}

export const fatigueWarningText = m => t('{0}: {1} of {2} sets this week and still recovering', m.name, m.sets, m.hi)
