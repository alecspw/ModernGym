// Stats: the fastest 1 km (or mile), 5 km and 10 km, the longest run and the best pace, each with its day
// (lib/run-records.ts). Nothing before the first run.
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.ts'
import { fmtSec } from '../lib/history.ts'
import { fmtDist, distLabel } from '../lib/distance.js'
import { KMH_PER_MPH } from '../lib/speed.js'

const clock = s => { const n = Math.round(s); return n >= 3600 ? Math.floor(n / 3600) + ':' + fmtSec(n % 3600).padStart(5, '0') : fmtSec(n) }

export default function RunRecords({ records: r, unit }) {
  if (!r || !['k1', 'k5', 'k10', 'longest', 'pace'].some(k => r[k])) return null
  const one = '1 ' + distLabel(unit)
  const rows = [
    ['k1', t('Fastest {0}', one), clock(r.k1?.v)],
    ['k5', t('Fastest {0}', '5 km'), clock(r.k5?.v)],
    ['k10', t('Fastest {0}', '10 km'), clock(r.k10?.v)],
    ['longest', t('Longest run'), fmtDist(r.longest?.v, unit)],
    ['pace', t('Best pace'), `${fmtSec((r.pace?.v || 0) * (unit === 'mi' ? KMH_PER_MPH : 1))} /${distLabel(unit)}`],
  ].filter(([k]) => r[k])
  return <div className="card" data-run-records>
    <h2>{t('Running records')}</h2>
    {rows.map(([k, label, val]) => <div key={k} className="row between" data-run-record={k}>
      <span>{label}</span>
      <span><b>{val}</b>{r[k].d && <span className="small muted"> · {fmtDate(r[k].d, true)}</span>}</span>
    </div>)}
  </div>
}
