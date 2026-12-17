import { useMemo, useState } from 'react'
import '../analytics-cards.css'
import { t, tn } from '../lib/i18n.js'
import { fmtDate, fmtDur, DAYN, DAYS, todayISO } from '../lib/format.ts'
import { consistencyOf, MIN_SESSIONS } from '../lib/consistency.ts'
import ColumnBars from './ColumnBars.jsx'
import LineChart from './LineChart.jsx'

// When and how long you train, over 12 weeks: a calendar strip of weeks, sessions by weekday and by
// time of day, and the median session length per week. Rules: lib/consistency.ts. Self-contained:
// Stats mounts it lazily.
const SLOT = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' }

export default function ConsistencyCard({ S, today = todayISO() }) {
  const c = useMemo(() => consistencyOf(S, today), [S, today])
  const [day, setDay] = useState(null)
  const [slot, setSlot] = useState(null)
  const sess = n => tn('{0} session', '{0} sessions', n)
  return <div className="card" data-consistency>
    <h2>{t('Consistency')}</h2>
    {c.total === 0 ? <div className="muted small">{t('No data yet')}</div> : <>
      <div className="small">{t('Trained in {0} of the last 12 weeks.', c.weeksTrained)}{c.run > 1 ? ' ' + t('{0} weeks in a row.', c.run) : ''}</div>
      <div className="cons-weeks" role="img" aria-label={c.weeks.map(w => t('Week of {0}', fmtDate(w.wk)) + ': ' + sess(w.n)).join('; ')}>
        {c.weeks.map(w => <span key={w.wk} className={(w.n ? 'n' + Math.min(3, w.n) : '') + (w.current ? ' now' : '')} />)}
      </div>
      <div className="cbars-x" aria-hidden="true" style={{ justifyContent: 'space-between' }}><span style={{ flex: 'none' }}>{fmtDate(c.weeks[0].wk)}</span><span style={{ flex: 'none' }}>{t('This week so far')}</span></div>
      {c.enough ? <>
        <h4 className="sec">{t('When you train')}</h4>
        <ColumnBars ariaLabel={t('When you train')} sel={day} onSel={setDay} height={80} peak
          items={c.weekday.map(d => ({ key: String(d.dow), value: d.n, label: t(DAYS[d.dow]), text: t(DAYN[d.dow]) + ': ' + sess(d.n) }))} />
        {c.topDay != null && <div className="small dim">{t('Most often: {0}', t(DAYN[c.topDay]))}</div>}
        {c.timed >= MIN_SESSIONS && <>
          <h4 className="sec">{t('Time of day')}</h4>
          <ColumnBars ariaLabel={t('Time of day')} sel={slot} onSel={setSlot} height={70} peak
            items={c.slots.map(s => ({ key: s.key, value: s.n, label: t(SLOT[s.key]), text: t(SLOT[s.key]) + ': ' + sess(s.n) }))} />
        </>}
        {c.length.length >= 3 && <>
          <h4 className="sec">{t('Session length')}</h4>
          <div className="small dim">{t('Median per week, {0} now', fmtDur(c.length.at(-1).min * 60000))}</div>
          <div className="chart"><LineChart h={120} unit="min" table ariaLabel={t('Session length')}
            points={c.length.map(l => ({ t: l.t, y: l.min, d: l.wk, note: sess(l.n) }))} /></div>
        </>}
      </> : <div className="muted small" style={{ marginTop: 8 }}>{t('Needs {0} workouts in the last 12 weeks for patterns. You have {1}.', MIN_SESSIONS, c.total)}</div>}
    </>}
  </div>
}
