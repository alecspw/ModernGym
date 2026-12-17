// The exercise sheet's forecast: where the estimated 1RM is heading, the goal date as a range and the
// chance of a record next session, each with the data it rests on (lib/forecast.ts). Lazy: the sheet is
// startup code, this is not. Nothing is drawn below the minimum data; an exercise without an estimate says nothing.
import { useMemo } from 'react'
import { t } from '../lib/i18n.js'
import { fmtNum, todayISO } from '../lib/format.ts'
import { e1rmForecast, e1rmPoints, goalTarget, goalWindow, goalDates, isForecast } from '../lib/forecast.ts'
import { windowOf, prChanceOf, PRESETS } from '../../../api/coach/core/forecast.js'
import { hiddenText, rangeText, basedOn, goalLine, AHEAD_WEEKS } from '../lib/forecast-view.js'

export default function ForecastBlock({ S, exId }) {
  const today = todayISO()
  const info = useMemo(() => {
    const pts = e1rmPoints(S, exId)
    if (!pts.length) return null
    const f = e1rmForecast(S, exId, today)
    if (!isForecast(f)) return { hidden: hiddenText(f.hidden, { have: windowOf(pts, today, PRESETS.e1rm).length }) }
    const now = f.fit.at(0), ahead = f.fit.at(AHEAD_WEEKS * 7)
    const w = goalWindow(f.fit, goalTarget(S, exId, f.best))
    const set = Number(S.liftGoals?.[exId]?.w) > 0
    return { f, now, ahead, goal: goalLine(fmtNum(goalTarget(S, exId, f.best)) + ' ' + S.unit, w, goalDates(w, today), !set), pr: prChanceOf(f.fit, f.best)?.shown }
  }, [S.workouts, S.liftGoals, S.unit, S.dbLoad, S.oneRmFormula, exId, today]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return null
  return <div className="fc-block" data-forecast-block>
    <h4 className="sec">{t('Forecast')}</h4>
    {info.hidden ? <div className="small dim">{info.hidden}</div> : <>
      <div>{t('e1RM {0}, likely {1} in {2} weeks', fmtNum(Math.round(info.now.y)) + ' ' + S.unit, rangeText(info.ahead.lo, info.ahead.hi, S.unit), AHEAD_WEEKS)}</div>
      {info.goal && <div className="small" style={{ marginTop: 2 }}>{info.goal}</div>}
      {info.pr != null && <div className="small" style={{ marginTop: 2 }}>{t('PR chance today: about {0}%', info.pr)}</div>}
      <div className="small dim" style={{ marginTop: 4 }}>{basedOn(info.f.n, info.f.since)}</div>
    </>}
  </div>
}
