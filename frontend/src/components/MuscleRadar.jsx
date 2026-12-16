// Weekly load per muscle group against the target range (lib/muscle-radar.ts): 100% is the middle
// of the range. `groups` and `prev` are groupBalance() rows; `prev` null draws no overlay.
import { ChartLegend } from './StatBars.jsx'
import { radarPoints } from '../lib/muscle-radar.ts'
import { t } from '../lib/i18n.js'

const CAP = 1.5, R = 60, C = 120, LABEL_R = 74
const RINGS = [0.5, 1, 1.5]
const pct = v => Math.round(v * 100)

export default function MuscleRadar({ groups, prev = null }) {
  const n = groups.length
  const at = (i, r) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [C + r * Math.cos(a), C + r * Math.sin(a)] }
  const label = groups.map((g, i) => prev
    ? t('{0}: {1}% of target, {2}% before', t(g.name), pct(g.v), pct(prev[i].v))
    : t('{0}: {1}% of target', t(g.name), pct(g.v))).join('. ')
  return <div className="mradar">
    <svg viewBox="0 0 240 240" role="img" aria-label={label} style={{ overflow: 'visible' }}>
      {RINGS.map(k => <polygon key={k} points={radarPoints(Array(n).fill(k), CAP, R, C, C)} className={'mradar-ring' + (k === 1 ? ' target' : '')} />)}
      {groups.map((g, i) => { const [x, y] = at(i, R); return <line key={g.id} x1={C} y1={C} x2={x} y2={y} className="mradar-axis" /> })}
      {prev && <polygon points={radarPoints(prev.map(g => g.v), CAP, R, C, C)} className="mradar-prev" />}
      <polygon points={radarPoints(groups.map(g => g.v), CAP, R, C, C)} className="mradar-cur" />
      {groups.map((g, i) => {
        const [x, y] = at(i, LABEL_R)
        const anchor = Math.abs(x - C) < 2 ? 'middle' : x > C ? 'start' : 'end'
        return <text key={g.id} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className="mradar-l" data-axis={g.id}>{t(g.name)}</text>
      })}
    </svg>
    <ChartLegend items={[
      { key: 'c', mark: 'fill', color: 'var(--acc)', opacity: 0.5, label: t('This period') },
      ...(prev ? [{ key: 'p', mark: 'tick', color: 'var(--label-3)', label: t('Previous period') }] : []),
    ]} />
    <div className="small dim">{t('100% is the middle of your weekly target range.')}</div>
  </div>
}
