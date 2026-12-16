// Stats: the best hold of each timed exercise (lib/hold-records.ts), the top eight, with the added weight when there is one.
import { t, exerciseNameFor } from '../lib/i18n.js'
import { fmtNum, fmtVol } from '../lib/format.ts'
import { fmtSec } from '../lib/history.ts'
import { EXIDX } from '../lib/exercises.ts'
import { holdBest } from '../lib/hold-records.ts'

export function holdList(S) {
  const ids = new Set()
  for (const w of S?.workouts || []) for (const e of w?.entries || []) if (e?.id != null) ids.add(e.id)
  return [...ids].map(id => ({ id, best: holdBest(S, id) })).filter(x => x.best).sort((a, b) => b.best.sec - a.best.sec).slice(0, 8)
}

export default function HoldRecords({ S }) {
  const list = holdList(S)
  if (!list.length) return null
  return <div className="card" data-hold-records>
    <h2>{t('Hold records')}</h2>
    {list.map(({ id, best }) => <div key={id} className="row between" data-hold-record={id}>
      <span>{EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id}</span>
      <b>{fmtSec(best.sec)}{best.w > 0 && ` · +${fmtVol(best.w, S.unit)}`}</b>
    </div>)}
  </div>
}
