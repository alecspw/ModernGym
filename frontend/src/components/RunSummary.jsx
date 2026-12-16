// What a finished treadmill run shows beyond its time (CircuitPlayer's result): distance, average
// pace and speed, the split of every kilometre (or mile) with the fastest marked, the records the
// run set, and the time in each heart-rate zone when the workout has them. All from the blocks the
// run logged (lib/circuit.js runRows) and lib/run-records.ts; nothing is stored here.
import { t } from '../lib/i18n.js'
import { runRows } from '../lib/circuit.js'
import { fmtClock } from '../lib/circuit-copy.js'
import { splitsOf, runPrs } from '../lib/run-records.ts'
import { distUnitOf, fmtDist, fmtPace, distanceKmOf } from '../lib/distance.js'
import { speedUnitOf, fmtSpeed, KMH_PER_MPH } from '../lib/speed.js'
import { zoneSecondsOf } from '../lib/hr-zones.ts'
import { StackBar } from './StatBars.jsx'
import './RunSummary.css'

// The pace of a record in s/km shown per kilometre or mile (a run of 100 km keeps the rounding out).
const paceOf = (v, unit) => fmtPace({ km: 100, min: v * 100 / 60 }, unit)

export function prText(p, unit) {
  if (p.kind === 'longest') return [t('Longest run'), fmtDist(p.v, unit)]
  if (p.kind === 'pace') return [t('Best pace'), paceOf(p.v, unit)]
  // The shortest record is a mile for a miles profile (lib/run-records.ts); 5 and 10 km are race names everywhere.
  const label = p.kind === 'k1' ? (unit === 'mi' ? '1 mi' : '1 km') : p.kind === 'k5' ? '5 km' : '10 km'
  return [t('Fastest {0}', label), fmtClock(p.v)]
}

export default function RunSummary({ S, run }) {
  const rows = runRows(run)
  const unit = distUnitOf(S)
  const min = rows.reduce((a, r) => a + r.min, 0)
  const km = rows.reduce((a, r) => a + distanceKmOf(r), 0)
  if (!(km > 0) || !(min > 0)) return null
  const splits = splitsOf(rows, unit === 'mi' ? KMH_PER_MPH : 1)
  const fastest = splits.length > 1 ? splits.indexOf(Math.min(...splits)) : -1
  const widest = Math.max(...splits, 1)
  const A = S?.active
  // The run as a workout, for the records it beats in the history.
  const prs = A ? runPrs(S, { id: A.id, d: A.d, entries: A.entries }, unit) : []
  // The workout's own zones (from the health data) win over what the run counted live.
  const own = Array.isArray(A?.hrZones) ? A.hrZones : []
  const zones = own.some(v => v > 0) ? own : zoneSecondsOf(run.hr)
  const zoneTotal = zones.reduce((a, v) => a + (Number(v) || 0), 0)
  const parts = zones.map((v, i) => ({ key: i, label: t('Zone {0}', i + 1), n: Number(v) || 0, share: (Number(v) || 0) / (zoneTotal || 1), color: 'var(--acc)', opacity: 0.25 + 0.15 * i }))
  return <div className="rs">
    <dl className="rs-stats">
      <div><dt>{t('Distance')}</dt><dd className="cp-num">{fmtDist(km, unit)}</dd></div>
      <div><dt>{t('Average pace')}</dt><dd className="cp-num">{fmtPace({ km, min }, unit) || '-'}</dd></div>
      <div><dt>{t('Average speed')}</dt><dd className="cp-num">{fmtSpeed(km / (min / 60), speedUnitOf(S))}</dd></div>
    </dl>
    {prs.length > 0 && <section className="rs-sec" aria-label={t('New run records')}>
      <h3 className="cp-next-h">{t('New run records')}</h3>
      <ul className="rs-prs">{prs.map(p => { const [name, v] = prText(p, unit); return <li key={p.kind}><span>{name}</span><span className="cp-num">{v}</span></li> })}</ul>
    </section>}
    {splits.length > 0 && <section className="rs-sec" aria-label={t('Splits')}>
      <h3 className="cp-next-h">{t('Splits')}</h3>
      <ol className="rs-splits">{splits.map((s, i) => <li key={i} className={i === fastest ? 'is-fastest' : ''}>
        <span className="rs-n cp-num">{i + 1}</span>
        <span className="rs-bar"><span style={{ width: Math.round(s / widest * 100) + '%' }} /></span>
        <span className="cp-num">{fmtClock(s)}</span>
        {i === fastest && <span className="rs-tag">{t('Fastest')}</span>}
      </li>)}</ol>
    </section>}
    {zoneTotal > 0 && <section className="rs-sec" aria-label={t('Time in heart rate zones')}>
      <h3 className="cp-next-h">{t('Time in heart rate zones')}</h3>
      <StackBar parts={parts} ariaLabel={t('Time in heart rate zones')} fmtValue={p => (p.n ? fmtClock(p.n) + ' · ' + Math.round(p.share * 100) + '%' : '–')} />
    </section>}
  </div>
}
