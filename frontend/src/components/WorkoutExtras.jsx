// What a saved workout adds beyond its sets, under the PR lines of the finish summary and in the
// workout detail: hold records, run records and splits of the run entries, time in HR zones.
import { t, exerciseNameFor } from '../lib/i18n.js'
import { fmtClock } from '../lib/circuit-copy.js'
import { holdPrs } from '../lib/hold-records.ts'
import { runPrs, runsOf, splitsOf } from '../lib/run-records.ts'
import { distUnitOf } from '../lib/distance.js'
import { KMH_PER_MPH } from '../lib/speed.js'
import { EXIDX } from '../lib/exercises.ts'
import { StackBar } from './StatBars.jsx'
import { prText } from './RunSummary.jsx'
import './RunSummary.css'

const fastest = splits => (splits.length > 1 ? splits.indexOf(Math.min(...splits)) : -1)

export default function WorkoutExtras({ w, st }) {
  const unit = distUnitOf(st)
  const holds = holdPrs(st, w.entries || [], { skipId: w.id })
  const prs = runPrs(st, w, unit)
  const runs = runsOf(st, w).map(rows => splitsOf(rows, unit === 'mi' ? KMH_PER_MPH : 1)).filter(s => s.length)
  const zones = Array.isArray(w.hrZones) ? w.hrZones.map(v => Number(v) || 0) : []
  const zoneTotal = zones.reduce((a, v) => a + v, 0)
  const parts = zones.map((n, i) => ({ key: i, label: t('Zone {0}', i + 1), n, share: n / (zoneTotal || 1), color: 'var(--acc)', opacity: 0.25 + 0.15 * i }))
  if (!holds.length && !prs.length && !runs.length && !(zoneTotal > 0)) return null
  return <div style={{ textAlign: 'start', marginBottom: 12 }} data-wx>
    {holds.map(p => <div key={p.exId} className="small accent" data-fin-hold>{t('New hold record:')} {EXIDX[p.exId] ? exerciseNameFor(EXIDX[p.exId]) : p.exId} {fmtClock(p.sec)}</div>)}
    {prs.map(p => { const [name, v] = prText(p, unit); return <div key={p.kind} className="small accent" data-fin-run-pr>{name} · {v}</div> })}
    {runs.map((splits, k) => <ol key={k} className="rs-splits" data-fin-splits aria-label={t('Splits')}>{splits.map((s, i) => <li key={i} className={i === fastest(splits) ? 'is-fastest' : ''}><span className="rs-n cp-num">{i + 1}</span><span className="cp-num">{fmtClock(s)}</span>{i === fastest(splits) && <span className="rs-tag">{t('Fastest')}</span>}</li>)}</ol>)}
    {zoneTotal > 0 && <div data-fin-hrzones>
      <h4 className="sec">{t('Time in heart rate zones')}</h4>
      <StackBar parts={parts} ariaLabel={t('Time in heart rate zones')} fmtValue={p => (p.n ? fmtClock(p.n) + ' · ' + Math.round(p.share * 100) + '%' : '–')} />
    </div>}
  </div>
}
