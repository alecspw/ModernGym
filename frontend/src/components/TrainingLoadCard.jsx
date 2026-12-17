import { lazy, Suspense, useMemo, useState } from 'react'
import '../analytics-cards.css'
import { t, tn } from '../lib/i18n.js'
import { fmtNum, fmtDate, fmtVol, todayISO } from '../lib/format.ts'
import { trainingLoad } from '../lib/training-load.ts'
import { Segmented } from './ui.jsx'
import { ChartLegend } from './StatBars.jsx'
import ColumnBars from './ColumnBars.jsx'

const ChartTable = lazy(() => import('./ChartTable.jsx'))

// Weekly volume (tonnage) or hard sets as 12 bars, and the acute:chronic ratio as its own tile.
// The two are separate marks on separate axes' worth of space, never one chart with two scales.
// Rules and counting: lib/training-load.ts. Self-contained: Stats mounts it lazily.
const STATUS = { easing: ['Easing off', ''], steady: ['Steady', 'ok'], rising: ['Building fast', 'warn'], jump: ['Big jump', 'warn'] }
const WHY = {
  short: 'Needs 4 weeks of training to show this.',
  stale: 'Nothing trained in the last 4 weeks.',
  sparse: 'Needs a few more training days in the last 4 weeks.',
}

export default function TrainingLoadCard({ S, today = todayISO(), effort = true }) {
  const [metric, setMetric] = useState('vol')
  const [sel, setSel] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const { weeks, acwr } = useMemo(() => trainingLoad(S, today), [S, today])
  const any = weeks.some(w => w.sessions > 0)
  const hasDeload = weeks.some(w => w.deload)
  const val = w => (metric === 'vol' ? Math.round(w.volume) : w.hard)
  const say = w => t('Week of {0}', fmtDate(w.wk)) + ': '
    + (w.sessions ? (metric === 'vol' ? fmtVol(val(w), S.unit) : tn('{0} hard set', '{0} hard sets', w.hard)) + ' · ' + tn('{0} session', '{0} sessions', w.sessions) : t('No data yet'))
    + (w.current ? ' · ' + t('This week so far') : '') + (w.deload ? ' · ' + t('Deload week') : '')
  const items = weeks.map((w, i) => ({
    key: w.wk, value: val(w), text: say(w), tone: w.deload ? 'muted' : w.current ? 'now' : undefined,
    label: i % 4 === 0 || w.current ? fmtDate(w.wk) : '',
  }))
  const st = acwr.ratio != null ? STATUS[acwr.status] : null
  return <div className="card" data-training-load>
    <h2>{t('Training load')}</h2>
    {acwr.ratio != null
      ? <div className="tile" data-acwr>
        <div className="l">{t('This week vs your 4-week average')}</div>
        <div className="v acwr-v">{fmtNum(acwr.ratio)}
          <span className={'acwr-s ' + st[1]}><i aria-hidden="true" />{t(st[0])}</span></div>
        <div className="small dim" style={{ marginTop: 6 }}>{t('Compares your last 7 days of training with your usual month. 1.0 means the same as usual; well above it is a big jump, so leave room to recover.')}
          {acwr.basis === 'sets' && ' ' + t('Counted in sets, since your lifts carry no weight.')}</div>
      </div>
      : <div className="muted small" data-acwr-hidden>{t(WHY[acwr.reason] || WHY.short)}</div>}
    <Segmented className="seg-range" of={t('Training load')} value={metric} onChange={v => { setMetric(v); setSel(null) }}
      options={[{ value: 'vol', label: t('Weekly volume') }, { value: 'hard', label: t('Hard sets') }]} />
    {any ? (asTable
      ? <Suspense fallback={null}><ChartTable name={t('Training load')} unit={metric === 'vol' ? S.unit : ''}
        pts={weeks.map(w => ({ iso: w.wk, v: val(w), note: [w.deload && t('Deload week'), w.current && t('This week so far')].filter(Boolean).join(' · ') }))} /></Suspense>
      : <ColumnBars items={items} sel={sel} onSel={setSel} ariaLabel={t('Training load')} />)
      : <div className="muted small">{t('No data yet')}</div>}
    {any && <ChartLegend items={[
      { key: 'w', mark: 'fill', color: 'var(--acc)', label: metric === 'vol' ? t('Weekly volume') : t('Hard sets') },
      ...(hasDeload ? [{ key: 'd', mark: 'fill', color: 'var(--label-3)', label: t('Deload week') }] : []),
    ]} />}
    {any && <button type="button" className="btn sm ghost dim" aria-pressed={asTable} onClick={() => setAsTable(v => !v)}>{asTable ? t('Show as chart') : t('Show as table')}</button>}
    {effort && <div className="small dim" style={{ marginTop: 6 }}>{t('Hard sets are sets at RIR 3 or harder, or not rated.')}</div>}
  </div>
}
