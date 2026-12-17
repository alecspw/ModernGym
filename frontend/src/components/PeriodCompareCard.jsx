import { useMemo, useState } from 'react'
import '../analytics-cards.css'
import { t } from '../lib/i18n.js'
import { fmtNum, fmtVol, fmtDur, todayISO } from '../lib/format.ts'
import { comparePeriods, rangeOf, blocksOf, rangeLabel } from '../lib/period-compare.ts'
import { dayNum } from '../lib/training-load.ts'
import { Segmented } from './ui.jsx'
import { BarRow, ChartLegend } from './StatBars.jsx'
import DateField from './DateField.jsx'

// This period against the one before it: a table with a Change column, the median key-lift e1RM
// change, and one small bar row per muscle (bar = this period, tick = before). More is not "good"
// here (a deload is meant to be less), so changes are plain signed numbers, never green or red.
// Rules: lib/period-compare.ts. Self-contained: Stats mounts it lazily.
const DAYS = { w: 7, m: 28, q: 84 }
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '')
const pctText = p => (p == null ? '' : ' (' + sign(p) + fmtNum(Math.round(Math.abs(p) * 100)) + '%)')

export default function PeriodCompareCard({ S, today = todayISO() }) {
  const [kind, setKind] = useState('m')
  const [from, setFrom] = useState(() => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() - 13); return d.toISOString().slice(0, 10) })
  const [to, setTo] = useState(today)
  const blocks = useMemo(() => blocksOf(S, today), [S, today])
  const haveBlocks = blocks.length >= 2
  const cmp = useMemo(() => {
    if (kind === 'b' && haveBlocks) return comparePeriods(S, blocks.at(-1), blocks.at(-2))
    if (kind === 'c') return comparePeriods(S, rangeOf(to, Math.max(1, dayNum(to) - dayNum(from) + 1)))
    return comparePeriods(S, rangeOf(today, DAYS[kind] || 28))
  }, [S, today, kind, from, to, blocks, haveBlocks])
  const L = { sessions: t('Sessions'), sets: t('Work sets'), volume: t('Volume'), length: t('Session length') }
  const fmt = (k, v) => (v == null ? '–' : k === 'volume' ? fmtVol(Math.round(v), S.unit) : k === 'length' ? fmtDur(v * 60000) : fmtNum(v))
  const chg = r => {
    if (r.delta == null) return '–'
    const d = r.key === 'volume' ? Math.round(r.delta) : r.key === 'length' ? Math.round(r.delta) : r.delta
    return d === 0 ? '0' : sign(d) + fmt(r.key, Math.abs(d)) + pctText(r.pct)
  }
  const maxM = Math.max(0, ...cmp.muscles.map(m => Math.max(m.cur, m.prev)))
  const lifts = cmp.lifts
  return <div className="card" data-period-compare>
    <h2>{t('Compare periods')}</h2>
    <Segmented className="seg-range" of={t('Compare periods')} value={kind} onChange={setKind}
      options={[{ value: 'w', label: '7d' }, { value: 'm', label: '4w' }, { value: 'q', label: '12w' },
        ...(haveBlocks ? [{ value: 'b', label: t('Blocks') }] : []), { value: 'c', label: t('Custom') }]} />
    {kind === 'c' && <div className="cmp-range">
      <DateField value={from} max={to} onChange={setFrom} label={t('From')} />
      <DateField value={to} min={from} max={today} onChange={setTo} label={t('To')} />
    </div>}
    <div className="small dim">{rangeLabel(cmp.cur)} {t('vs')} {rangeLabel(cmp.prev)}{cmp.perWeek ? ' · ' + t('Averages per week, since the periods differ in length.') : ''}</div>
    {cmp.enough ? <>
      <table className="cmp-t" data-compare-table>
        <thead><tr><th scope="col" aria-label={t('Compare periods')} /><th scope="col">{t('This period')}</th><th scope="col">{t('Previous period')}</th><th scope="col">{t('Change')}</th></tr></thead>
        <tbody>{cmp.rows.map(r => <tr key={r.key}>
          <th scope="row">{L[r.key]}</th><td>{fmt(r.key, r.cur)}</td><td>{fmt(r.key, r.prev)}</td><td className="d">{chg(r)}</td>
        </tr>)}
        {lifts.n > 0 && <tr data-lifts><th scope="row">{t('Key lifts, est. 1RM')}</th><td colSpan="2" className="dim">{t('Median of {0} lifts', lifts.n)}</td>
          <td className="d">{sign(lifts.medianPct)}{fmtNum(Math.round(Math.abs(lifts.medianPct) * 1000) / 10)}%</td></tr>}
        </tbody>
      </table>
      {cmp.muscles.length > 0 && <>
        <h4 className="sec">{t('Sets per muscle')}</h4>
        <div className="sbar-list">{cmp.muscles.slice(0, 6).map(m => <BarRow key={m.slug} tone="acc" fill={maxM ? m.cur / maxM : 0} tick={maxM ? m.prev / maxM : null}
          label={t(m.name)} value={fmtNum(m.cur) + ' / ' + fmtNum(m.prev)} />)}</div>
        <ChartLegend items={[{ key: 'c', mark: 'fill', color: 'var(--acc)', label: t('This period') }, { key: 'p', mark: 'tick', label: t('Previous period') }]} />
      </>}
    </> : <div className="muted small" style={{ marginTop: 8 }}>{t('Needs workouts in both periods to compare.')}</div>}
  </div>
}
