// The words for the forecasts (lib/forecast.ts): one place, so Stats, the exercise sheet and the
// workout card say the same thing. Pure. Every forecast names the data it rests on and says why it is
// hidden; "likely", never "will".
import { t } from './i18n.js'
import { fmtDate, fmtNum } from './format.ts'
import { isoRun } from './bidi.js'

/** Weeks the "likely" ranges look ahead (the chart draws 56 days). */
export const AHEAD_WEEKS = 8

/** Why there is no forecast, from the engine's gate code (`have` of `need` sessions in the last `weeks` weeks). */
export function hiddenText(code, { have = null, need = 6, weeks = 16 } = {}) {
  if (code === 'few' && have != null) return t('Needs {0} workouts in the last {1} weeks for a forecast. You have {2}.', need, weeks, have)
  return t('Not enough recent data for a forecast.')
}

/** "115–125 kg" from the band (`dec` decimals: 1 for body weight). */
export const rangeText = (lo, hi, unit = '', dec = 0) => {
  const r = v => fmtNum(Math.round(v * 10 ** dec) / 10 ** dec)
  return isoRun(r(lo) + '–' + r(hi)) + (unit ? ' ' + unit : '')
}

/** "Based on 9 workouts since 2 Oct. An estimate from your recent trend, not a promise." */
export const basedOn = (n, since, kind = 'workouts') => {
  const from = fmtDate(since, true)
  const data = kind === 'weighins' ? t('Based on {0} weigh-ins since {1}.', n, from) : kind === 'runs' ? t('Based on {0} runs since {1}.', n, from) : t('Based on {0} workouts since {1}.', n, from)
  return data + ' ' + t('An estimate from your recent trend, not a promise.')
}

/**
 * One line for a goal window (`goalWindow` + `goalDates`): a range, "likely after" when the latest date is past
 * 12 weeks, "more than 12 weeks away" or "not at this rate". `what` is the target with its unit; `next` words it
 * as the next round number (no goal set), which says nothing at all when there is no date to give.
 */
export function goalLine(what, w, dates, next = false) {
  if (!w) return null
  if (w.status === 'range') {
    const from = fmtDate(dates.earliest, true)
    if (dates.latest == null) return next ? t('Next round number {0}: likely after {1}', what, from) : t('Goal {0}: likely after {1}', what, from)
    const to = fmtDate(dates.latest, true)
    return next ? t('Next round number {0}: likely {1} to {2}', what, from, to) : t('Goal {0}: likely {1} to {2}', what, from, to)
  }
  if (next) return null
  return w.status === 'far' ? t('Goal {0}: more than 12 weeks away at this pace', what) : t('Goal {0}: not at this rate', what)
}
