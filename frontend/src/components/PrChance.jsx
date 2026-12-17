// Workout card: "PR chance today: about 40%" under the next open set, from the e1RM forecast (lib/forecast.ts).
// Quiet: shown only between 10 and 90 %, and only with enough recent sessions to have a forecast.
import { useMemo } from 'react'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.ts'
import { prChance } from '../lib/forecast.ts'

/** The forecast's PR chance for today, as a whole percent, or null when it should stay quiet. */
export function usePrChance(S, exId) {
  return useMemo(() => prChance(S, exId, todayISO())?.shown ?? null, [S.workouts, S.oneRmFormula, S.dbLoad, exId]) // eslint-disable-line react-hooks/exhaustive-deps
}

export default function PrChance({ S, exId }) {
  const shown = usePrChance(S, exId)
  if (shown == null) return null
  return <div className="setrec-hint" data-pr-chance><Icon name="trophy" /><span>{t('PR chance today: about {0}%', shown)}</span></div>
}
