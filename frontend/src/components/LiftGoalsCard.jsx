// Stats → Lifts → Lift goals: every estimated-1RM goal (S.liftGoals, lib/lift-goals.js) with the
// estimate now, a bar towards the goal, the gain since it was set and, with a date, whether the
// recent trend gets there in time. Each lift in its own unit. Tapping a goal edits or removes it.
import { useMemo } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { exView, exUnitOf, shownWeight } from '../lib/ex-unit.js'
import { e1rmSeries } from '../lib/onerm.ts'
import { goalStatus, goalPlan } from '../lib/lift-goals.js'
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
      const target = shownWeight(S, id, Number(g.w))
      const plan = st && !st.reached ? goalPlan({ start: st.start, target, current: st.current, setAt: g.set || g._ts, by: g.by, today }) : null
      return { id, g, st, plan, target, unit: exUnitOf(S, id) }
    })
    .filter(r => r.st), [S, today])
  const open = id => useUI.getState().openSheet(close => id
    ? <LiftGoalSheet exId={id} name={labelOf(id)} best={rows.find(r => r.id === id)?.st.current || 0} close={close} />
    : <LiftGoalSheet lifts={lifts} close={close} />)
  return <div className="card lift-goals" data-lift-goals>
    <h2>{t('Lift goals')}</h2>
    {rows.length ? <ul className="lift-goals-list">
      {rows.map(({ id, g, st, plan, target, unit }) => {
        const pct = Math.round(st.pct * 100)
        const span = target - (st.start ?? 0)
        // the plan marker sits where the plan is today, on the same start..goal scale as the bar
        const planAt = plan && span > 0 ? Math.min(100, Math.max(0, ((plan.planToday - st.start) / span) * 100)) : null
        const ahead = plan ? plan.ahead >= 0 : null
        return <li key={id}>
          <button type="button" className="lift-goal" onClick={() => open(id)} aria-label={t('Edit goal for {0}', labelOf(id))}>
            <span className="lift-goal-name">{labelOf(id)}</span>
            <span className="lift-goal-top">
              <span className="lift-goal-big"><b>{st.current != null ? fmtNum(st.current) : '–'}</b> <span className="lift-goal-of">{t('of {0}', fmtNum(target) + ' ' + unit)}</span></span>
              <span className="lift-goal-pct">{pct}%</span>
            </span>
            {st.reached ? <span className="lift-goal-pill on">{t('Goal reached')}</span>
              : ahead != null && <span className={'lift-goal-pill ' + (ahead ? 'on' : 'off')}>{ahead ? '↗ ' + t('Ahead of plan') : '↘ ' + t('Behind plan')}</span>}
            <span className="lift-goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
              aria-label={t('Progress towards {0}', fmtNum(target) + ' ' + unit)}>
              <i style={{ width: pct + '%' }} />
              {planAt != null && <em className="lift-goal-plan" style={{ insetInlineStart: planAt + '%' }} aria-hidden="true" />}
            </span>
            {planAt != null && <span className="lift-goal-plan-l muted small">▾ {t('Plan for today ≈{0}', fmtNum(Math.round(plan.planToday * 10) / 10) + ' ' + unit)}</span>}
            {plan ? <span className="lift-goal-stats">
              <span><span className="muted small">{t('Remaining')}</span><b>{fmtNum(Math.round(plan.remaining * 10) / 10)} {unit}</b></span>
              <span><span className="muted small">{t('Required pace')}</span><b>{t('{0} / wk', fmtNum(Math.round(plan.perWeek * 10) / 10) + ' ' + unit)}</b></span>
              <span><span className="muted small">{t('Goal deadline')}</span><b>{fmtDate(g.by)}</b></span>
            </span> : <span className="lift-goal-sub muted small">
              {st.reached ? null : t('{0} since set', signed(st.gain) + ' ' + unit)}
              {!st.reached && g.by && <> · {t('by {0}', fmtDate(g.by))}</>}
            </span>}
          </button>
        </li>
      })}
    </ul> : <p className="muted small">{t('Set an estimated 1RM to work towards and see how close you are.')}</p>}
    {lifts.length > 0 && <Button size="sm" variant="ghost" icon="plus" onClick={() => open(null)}>{t('Add goal')}</Button>}
  </div>
}
