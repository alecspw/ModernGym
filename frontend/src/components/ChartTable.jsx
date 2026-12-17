import { useState } from 'react'
import '../chart-table.css'
import { fmtDate, fmtNum, isoOf } from '../lib/format.ts'
import { t } from '../lib/i18n.js'
import { csvField } from '../lib/export-csv.js'
import { copyText } from '../lib/clipboard.js'

// The numbers behind a chart, as a table (the relief for colour-only reading and for a screen
// reader) and as CSV. Lazy: LineChart imports it only when someone opens the table.
// pts: LineChart's hover points ({ iso, v, note, lo, hi, f, t }); series: its drawn lines, when several.
// rows: [{ date: 'YYYY-MM-DD', value, note?, lo?, hi?, forecast?, series? }]
export function chartCsv(rows, unit = '') {
  const has = k => rows.some(r => r[k] != null && r[k] !== '' && r[k] !== false)
  const cols = [
    has('series') && ['series', t('Series')],
    ['date', t('Date')],
    ['value', unit ? t('Value') + ' (' + unit + ')' : t('Value')],
    has('lo') && ['lo', t('Low')], has('hi') && ['hi', t('High')],
    has('forecast') && ['forecast', t('Forecast')],
    has('note') && ['note', t('Note')],
  ].filter(Boolean)
  // Dates ISO and numbers plain with a dot, whatever the language, as the history export does.
  const cell = (r, k) => (k === 'forecast' ? (r.forecast ? 'yes' : '') : typeof r[k] === 'number' ? Math.round(r[k] * 100) / 100 : r[k] ?? '')
  return [cols.map(c => csvField(c[1])), ...rows.map(r => cols.map(c => csvField(cell(r, c[0]))))].map(l => l.join(',')).join('\r\n') + '\r\n'
}

export default function ChartTable({ pts, series = null, unit = '', name = '' }) {
  const rows = series
    ? series.flatMap(s => s.points.map(p => ({ date: p.d || isoOf(new Date(p.t)), value: p.y, series: s.label || '', t: p.t })))
      .sort((a, b) => a.t - b.t)
    : pts.map(p => ({ date: p.iso, value: p.v, note: p.note, lo: p.lo, hi: p.hi, forecast: !!p.f }))
  const [copied, setCopied] = useState(false)
  const range = rows.some(r => r.lo != null)
  const multi = rows.some(r => r.series)
  const years = new Set(rows.map(r => r.date.slice(0, 4))).size > 1
  return <div className="chart-table">
    <div className="chart-table-scroll" tabIndex={0} role="region" aria-label={name || t('Chart data')}>
      <table>
        <thead><tr>
          <th scope="col">{t('Date')}</th>
          {multi && <th scope="col">{t('Series')}</th>}
          <th scope="col">{unit ? t('Value') + ' (' + unit + ')' : t('Value')}</th>
          {range && <th scope="col">{t('Range')}</th>}
        </tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={r.forecast ? 'fc' : undefined}>
          <th scope="row">{fmtDate(r.date, true, years)}{r.forecast ? ' · ' + t('Forecast') : ''}</th>
          {multi && <td>{r.series}</td>}
          <td>{fmtNum(r.value)}{r.note ? ' · ' + r.note : ''}</td>
          {range && <td>{r.lo != null ? fmtNum(r.lo) + ' – ' + fmtNum(r.hi) : ''}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <button type="button" className="btn sm ghost dim"
      onClick={async () => { if (await copyText(chartCsv(rows, unit))) { setCopied(true); setTimeout(() => setCopied(false), 1800) } }}>
      {copied ? t('Copied') : t('Copy as CSV')}
    </button>
  </div>
}
