// Stats → an exercise → Goal, or Stats → Lift goals → Add: the estimated 1RM to work towards
// (S.liftGoals[exId] = { w, from, by, _ts }, lib/lift-goals.js). Typed in the exercise's unit, kept in the
// profile's like every other weight. `from` is the estimate when the goal was set, for the gain since then;
// `by` an optional date to reach it by.
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { shownWeight, storedWeight, exUnitOf, exView } from '../lib/ex-unit.js'
import { best1RM } from '../lib/onerm.ts'
import { fmtNum, todayISO } from '../lib/format.ts'
import { Stepper, Button, SelectRow, Row, Switch } from './ui.jsx'
import DateField from './DateField.jsx'

const bestOf = (S, id) => (id ? best1RM(exView(S, id), id)?.est || 0 : 0)
const startOf = (best) => Math.ceil((best || 40) * 1.1 / 2.5) * 2.5

/** `lifts` ([{ value, label }]): when given, the lift is picked here (the goals card's Add). */
export default function LiftGoalSheet({ exId: fixedId, name, best: fixedBest, lifts, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [exId, setExId] = useState(fixedId || lifts?.[0]?.value || null)
  const best = fixedId ? fixedBest : bestOf(S, exId)
  const unit = exId ? exUnitOf(S, exId) : S.unit
  const goal = exId ? S.liftGoals?.[exId] : null
  const saved = goal?.w
  const [v, setV] = useState(() => (saved > 0 ? shownWeight(S, exId, saved) : startOf(best)))
  const [by, setBy] = useState(goal?.by || '')
  const [hasBy, setHasBy] = useState(!!goal?.by)
  const pick = id => {
    setExId(id)
    const g = S.liftGoals?.[id]
    setV(g?.w > 0 ? shownWeight(S, id, g.w) : startOf(bestOf(S, id)))
    setBy(g?.by || ''); setHasBy(!!g?.by)
  }
  const label = name || lifts?.find(o => o.value === exId)?.label || ''
  const save = () => {
    if (!exId) return
    update(s => {
      const old = s.liftGoals?.[exId]
      const w = storedWeight(s, exId, v, saved)
      // The start stays what it was while the goal is only edited; a new goal starts at today's best.
      const from = old?.from > 0 ? old.from : best > 0 ? storedWeight(s, exId, best) : undefined
      const next = { w, _ts: Date.now() }
      if (from > 0) next.from = from
      next.set = old?.set > 0 ? old.set : old?._ts > 0 ? old._ts : Date.now()
      if (hasBy && by) next.by = by
      s.liftGoals = { ...(s.liftGoals || {}), [exId]: next }
    })
    close()
  }
  const clear = () => {
    update(s => { const m = { ...(s.liftGoals || {}) }; delete m[exId]; s.liftGoals = m })
    close()
  }
  return <>
    <h3>{label ? t('Goal for {0}', label) : t('Lift goal')}</h3>
    <p className="intg-lead">{t('The estimated 1RM you are working towards. It is drawn as a dashed line on the Est. 1RM chart.')}</p>
    {lifts && !fixedId && <div className="sect-b">
      <SelectRow title={t('Exercise')} sheetTitle={t('Exercise')} value={exId} options={lifts} onChange={pick} stackedValue />
    </div>}
    <Stepper label={t('Est. 1RM')} ariaLabel={t('Goal ({0})', unit)} unit={unit} value={v} step={2.5} min={1} max={2000} onChange={setV} />
    {best > 0 && <p className="muted small">{t('Best so far: {0}', fmtNum(best) + ' ' + unit)}</p>}
    <div className="sect-b">
      <Row title={t('Target date')} accessory="none">
        <Switch checked={hasBy} onChange={on => { setHasBy(on); if (on && !by) setBy(todayISO()) }} />
      </Row>
      {hasBy && <Row title={t('Reach it by')}><DateField compact value={by || todayISO()} min={todayISO()} onChange={setBy} label={t('Reach it by')} /></Row>}
    </div>
    <Button variant="primary" onClick={save} disabled={!exId}>{t('Save goal')}</Button>
    {saved > 0 && <Button variant="danger" onClick={clear}>{t('Remove goal')}</Button>}
  </>
}
