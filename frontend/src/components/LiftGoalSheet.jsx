// Stats → an exercise → Goal: the estimated 1RM to work towards (S.liftGoals[exId], lib/lift-goals.js).
// Typed in the exercise's unit, kept in the profile's like every other weight.
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { shownWeight, storedWeight, exUnitOf } from '../lib/ex-unit.js'
import { fmtNum } from '../lib/format.ts'
import { Stepper, Button } from './ui.jsx'

export default function LiftGoalSheet({ exId, name, best, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const unit = exUnitOf(S, exId)
  const saved = S.liftGoals?.[exId]?.w
  const [v, setV] = useState(() => (saved > 0 ? shownWeight(S, exId, saved) : Math.ceil((best || 40) * 1.1 / 2.5) * 2.5))
  const save = () => {
    update(s => { s.liftGoals = { ...(s.liftGoals || {}), [exId]: { w: storedWeight(s, exId, v, saved), _ts: Date.now() } } })
    close()
  }
  const clear = () => {
    update(s => { const m = { ...(s.liftGoals || {}) }; delete m[exId]; s.liftGoals = m })
    close()
  }
  return <>
    <h3>{t('Goal for {0}', name)}</h3>
    <p className="intg-lead">{t('The estimated 1RM you are working towards. It is drawn as a dashed line on the Est. 1RM chart.')}</p>
    <Stepper label={t('Est. 1RM')} ariaLabel={t('Goal ({0})', unit)} unit={unit} value={v} step={2.5} min={1} max={2000} onChange={setV} />
    {best > 0 && <p className="muted small">{t('Best so far: {0}', fmtNum(best) + ' ' + unit)}</p>}
    <Button variant="primary" onClick={save}>{t('Save goal')}</Button>
    {saved > 0 && <Button variant="danger" onClick={clear}>{t('Remove goal')}</Button>}
  </>
}
