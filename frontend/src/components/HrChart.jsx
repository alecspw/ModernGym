import { hrTimeline } from '../lib/hr-timeline.js'
import { smoothPath } from '../lib/smooth-path.js'
import { t } from '../lib/i18n.js'

// The workout's heart rate over time (upstream #1391), in the workout detail: one curve through
// each set's and rest's average, a faint one through their peaks, a minute axis. Drawn only when
// the watch (or the phone's health hub) left at least three readings (lib/hr-timeline.js).
const W = 340, H = 120, PAD = { l: 28, r: 6, t: 8, b: 18 }

export default function HrChart({ w }) {
  const tl = hrTimeline(w)
  if (!tl) return null
  // The scale covers every reading (a resting 35 is drawn, not cut off below the axis) and is
  // never flat, so a session of near-equal low readings still has a height to divide by.
  const lo = Math.max(10, Math.floor((tl.min - 8) / 10) * 10)
  const hi = Math.max(lo + 20, Math.ceil((tl.max + 5) / 10) * 10)
  const x = m => PAD.l + (m / Math.max(1, tl.dur)) * (W - PAD.l - PAD.r)
  const y = v => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const avg = smoothPath(tl.points.map(p => [x(p.min), y(p.avg)]))
  const peak = smoothPath(tl.points.map(p => [x(p.min), y(p.max)]))
  const area = `${avg} L${x(tl.points.at(-1).min)},${H - PAD.b} L${x(tl.points[0].min)},${H - PAD.b} Z`
  const mid = Math.round((lo + hi) / 2 / 10) * 10
  const mins = [0, Math.round(tl.dur / 2), Math.round(tl.dur)]
  const label = t('Heart rate over the workout: {0} to {1} bpm, peak {2}.', Math.min(...tl.points.map(p => p.avg)), Math.max(...tl.points.map(p => p.avg)), tl.max)
  return <div className="hr-chart" data-hr-chart>
    <div className="row between small"><span className="muted">{t('Heart rate')}</span><span className="dim">{t('Max')} {tl.max}</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
      <defs><linearGradient id="hrc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--red)" stopOpacity=".28" /><stop offset="1" stopColor="var(--red)" stopOpacity="0" /></linearGradient></defs>
      {[hi, mid, lo].map(v => <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="hrc-grid" /><text x={PAD.l - 5} y={y(v) + 3.5} textAnchor="end" className="hrc-tick">{v}</text></g>)}
      <path d={area} fill="url(#hrc-fill)" />
      <path d={peak} className="hrc-peak" />
      <path d={avg} className="hrc-line" />
      {tl.points.filter(p => p.kind === 'set').map((p, i) => <circle key={i} cx={x(p.min)} cy={y(p.avg)} r="2.4" className="hrc-dot" />)}
      {mins.map((m, i) => <text key={i} x={x(m)} y={H - 4} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} className="hrc-tick">{t('{0} min', m)}</text>)}
    </svg>
  </div>
}
