// Today's readiness in words, for Home's card (components/ReadinessCard.jsx) and the widgets
// (lib/widgets.js): the same inputs, the same sentences. Pure.
import { t } from './i18n.js'
import { fmtNum } from './format.ts'
import { readiness, plannedFatigue } from './readiness.ts'
import { fatigueOf, LB_TO_KG } from './recovery.ts'
import { loadOfRoutine } from './muscles.ts'
import { effectiveRoutines, lastBW } from './history.ts'
import { activityStimuli } from './activities.js'
import { readForm, formScore } from './daily-form.js'
import { isOn } from './modules.js'
import { personalHalfLives } from './recovery-learn.js'

export const readinessTitle = l => (l === 'push' ? t('Ready to push') : l === 'easy' ? t('Go easy today') : t('Normal day'))
export const readinessHint = l => (l === 'push' ? t('Good day to push a little') : l === 'easy' ? t('Consider a lighter session or swap') : t('Keep today’s weights'))
const hm = n => fmtNum(Math.round(n * 10) / 10)
const gap = x => (x.base == null ? '' : hm(Math.abs(x.v - x.base)))

// One signal in words; `good` picks the wording. Literal t() calls so the source-string check sees them.
export function readinessWords (x, good) {
  const g = gap(x)
  switch (x.key) {
    case 'sleep': return good ? t('Slept {0} h, {1} h above your usual', hm(x.v), g) : t('Slept {0} h, {1} h below your usual', hm(x.v), g)
    case 'rhr': return good ? t('Resting heart rate {0} bpm, {1} below your usual', fmtNum(x.v), g) : t('Resting heart rate {0} bpm, {1} above your usual', fmtNum(x.v), g)
    case 'hrv': return good ? t('HRV {0} ms, {1} above your usual', fmtNum(x.v), g) : t('HRV {0} ms, {1} below your usual', fmtNum(x.v), g)
    case 'load': return good ? t('Today’s muscles are well rested') : t('Today’s muscles are still recovering')
    default: return good ? t('Your check-in says a good day') : t('Your check-in says a rough day')
  }
}

/** Readiness for `today` from the phone's vitals `days` (lib/health-sync.js), or null (Health module off, fewer than two signals). */
export function readinessToday (S, days, today, now = Date.now()) {
  if (!days || !isOn(S, 'health')) return null
  const bw = lastBW(S)
  const bodyweightKg = bw && bw.w > 0 ? (S.unit === 'lb' ? bw.w * LB_TO_KG : bw.w) : undefined
  const routines = effectiveRoutines(S, today).filter(x => (x?.ex || []).length)
  const load = routines.length ? plannedFatigue(
    fatigueOf(S.workouts, now, { bodyweightKg, unit: S.unit, activities: activityStimuli(S, now), halfLives: personalHalfLives(S) }),
    loadOfRoutine({ ex: routines.flatMap(x => x.ex || []) })) : null
  return readiness(days, { today, load, check: formScore(readForm(S.dayForm?.[today])) })
}
