// Stats: lifts that have not improved for 3+ weeks (lib/plateau.js), each with one suggested fix.
import { useMemo } from 'react'
import { useUI } from '../store/useUI.js' // eslint-disable-line no-unused-vars -- load order: breaks the useStore/useUI cycle
import { useStore } from '../store/useStore.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { EXIDX } from '../lib/exercises.ts'
import { plateaus } from '../lib/plateau.js'
import { addDeload, plusWeeks } from '../lib/deload-cycle.js'
import { weekKey, weekStartOf, todayISO } from '../lib/format.ts'
import { exerciseHistorySheet } from '../sheets.jsx'
import { Button } from './ui.jsx'

const nameOf = id => (EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id)

export function plateauHint(p) {
  const s = p.suggestion
  if (s.kind === 'deload') return t('Deload for a week')
  if (s.kind === 'range') return t('Change the rep range: try {0} reps instead of {1}', s.to, s.from)
  return s.alts.length ? t('Try a variation: {0}', s.alts.map(nameOf).join(', ')) : t('Try a variation')
}

export default function PlateauCard({ S }) {
  const update = useStore(s => s.update)
  const list = useMemo(() => plateaus(S), [S.workouts, S.deloadCycle, S.weekStart, S.unit]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null
  const deload = () => update(s => { addDeload(s, plusWeeks(weekKey(todayISO(), weekStartOf(s)), 1)) })
  return <div className="card" data-plateaus>
    <h2>{t('Plateaus')}</h2>
    {list.slice(0, 5).map(p => <div key={p.exId} data-plateau={p.exId} style={{ marginBottom: 10 }}>
      <div className="row between"><b>{nameOf(p.exId)}</b><span className="muted small">{t('{0} weeks without progress', p.weeks)}</span></div>
      <div className="muted small">{plateauHint(p)}</div>
      <div className="row" style={{ gap: 8, marginTop: 4 }}>
        <Button size="sm" variant="ghost" onClick={() => exerciseHistorySheet(p.exId)}>{t('Open')}</Button>
        {p.suggestion.kind === 'deload' && <Button size="sm" variant="tinted" onClick={deload}>{t('Make next week a deload')}</Button>}
      </div>
    </div>)}
  </div>
}
