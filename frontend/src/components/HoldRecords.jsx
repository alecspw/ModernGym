// Stats: the best hold of each timed exercise (lib/hold-records.ts), the top eight, with the added weight when there is one.
import { useMemo } from 'react'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { fmtNum, fmtVol, todayISO } from '../lib/format.ts'
import { holdForecast, isForecast } from '../lib/forecast.ts'
import { basedOn, AHEAD_WEEKS } from '../lib/forecast-view.js'
import { fmtSec } from '../lib/history.ts'
import { EXIDX } from '../lib/exercises.ts'
import { holdBest } from '../lib/hold-records.ts'

export function holdList(S) {
  const ids = new Set()
  for (const w of S?.workouts || []) for (const e of w?.entries || []) if (e?.id != null) ids.add(e.id)
  return [...ids].map(id => ({ id, best: holdBest(S, id) })).filter(x => x.best).sort((a, b) => b.best.sec - a.best.sec).slice(0, 8)
}

export default function HoldRecords({ S }) {
  const list = useMemo(() => holdList(S), [S.workouts]) // eslint-disable-line react-hooks/exhaustive-deps
  const fcs = useMemo(() => Object.fromEntries(list.map(({ id }) => [id, holdForecast(S, id, todayISO())])), [list]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null
  return <div className="card" data-hold-records>
    <h2>{t('Hold records')}</h2>
    {list.map(({ id, best }) => {
      const fc = fcs[id], ok = isForecast(fc)
      return <div key={id} data-hold-record={id}>
        <div className="row between">
          <span>{EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id}</span>
          <b>{fmtSec(best.sec)}{best.w > 0 && ` · +${fmtVol(best.w, S.unit)}`}</b>
        </div>
        {ok && <div className="small dim" data-hold-forecast>{t('Likely in {0} weeks: {1} to {2}', AHEAD_WEEKS, fmtSec(Math.round(fc.fit.at(AHEAD_WEEKS * 7).lo)), fmtSec(Math.round(fc.fit.at(AHEAD_WEEKS * 7).hi)))} · {basedOn(fc.n, fc.since)}</div>}
      </div>
    })}
  </div>
}
