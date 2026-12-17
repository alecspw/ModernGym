// Stats → Lifts → Lift goals: every estimated-1RM goal (S.liftGoals, lib/lift-goals.js) with the
// estimate now, a bar towards the goal, the gain since it was set and, with a date, whether the
// recent trend gets there in time. Each lift in its own unit. Tapping a goal edits or removes it.
import { useMemo } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { exView, exUnitOf, shownWeight } from '../lib/ex-unit.js'
import { e1rmSeries } from '../lib/onerm.ts'
import { goalStatus } from '../lib/lift-goals.js'
import { fmtNum, fmtDate, todayISO } from '../lib/format.ts'
import { Button } from './ui.jsx'
import LiftGoalSheet from './LiftGoalSheet.jsx'
import './LiftGoalsCard.css'

const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.abs(n))

export default function LiftGoalsCard({ S, lifts, labelOf }) {
  const today = todayISO()
  const rows = useMemo(() => Object.entries(S.liftGoals || {})
    .filter(([, g]) => Number(g?.w) > 0)
    .map(([id, g]) => {
      const XS = exView(S, id)
      const st = goalStatus({
        series: e1rmSeries(XS, id), target: shownWeight(S, id, Number(g.w)),
        from: g.from > 0 ? shownWeight(S, id, Number(g.from)) : null, setAt: g.set || g._ts, by: g.by, today,
      })
      return { id, g, st, target: shownWeight(S, id, Number(g.w)), unit: exUnitOf(S, id) }
    })
    .filter(r => r.st), [S, today])
  const open = id => useUI.getState().openSheet(close => id
    ? <LiftGoalSheet exId={id} name={labelOf(id)} best={rows.find(r => r.id === id)?.st.current || 0} close={close} />
    : <LiftGoalSheet lifts={lifts} close={close} />)
  return <div className="card lift-goals" data-lift-goals>
    <h2>{t('Lift goals')}</h2>
    {rows.length ? <ul className="lift-goals-list">
      {rows.map(({ id, g, st, target, unit }) => {
        const pct = Math.round(st.pct * 100)
        return <li key={id}>
          <button type="button" className="lift-goal" onClick={() => open(id)} aria-label={t('Edit goal for {0}', labelOf(id))}>
            <span className="lift-goal-top">
              <span className="lift-goal-name">{labelOf(id)}</span>
              <span className="lift-goal-nums">{st.current != null ? fmtNum(st.current) : '–'} / {fmtNum(target)} {unit}</span>
            </span>
            <span className="lift-goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
              aria-label={t('Progress towards {0}', fmtNum(target) + ' ' + unit)}><i style={{ width: pct + '%' }} /></span>
            <span className="lift-goal-sub muted small">
              {st.reached ? t('Goal reached') : t('{0} since set', signed(st.gain) + ' ' + unit)}
              {!st.reached && g.by && <> · {t('by {0}', fmtDate(g.by))}</>}
              {st.pace === 'on' && <> · {t('On pace')}</>}
              {st.pace === 'behind' && <> · {t('Behind')}</>}
            </span>
          </button>
        </li>
      })}
    </ul> : <p className="muted small">{t('Set an estimated 1RM to work towards and see how close you are.')}</p>}
    {lifts.length > 0 && <Button size="sm" variant="ghost" icon="plus" onClick={() => open(null)}>{t('Add goal')}</Button>}
  </div>
}
