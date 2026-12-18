import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { fmtNum, fmtDate, MONTHS, isoOf } from '../lib/format.ts'
import { smoothPath } from '../lib/smooth-path.js'
import { t } from '../lib/i18n.js'

// Not in the startup chunk: only a chart whose table is opened pays for it (and for the CSV export).
const ChartTable = lazy(() => import('./ChartTable.jsx'))

const W = 340   // viewBox width; the svg stretches to its container, height comes from `h`

// points: [{ t: ms, y: num, d?: iso, m?: 0..1, note?: str }] sorted by t.
//   m    marks the point — a second reading carried by the same dot (bigger and more solid =
//        more of it). Used for effort on the weight curve, where the two belong on one line:
//        the same weight with less left in the tank is not the same session.
//   note extra text for that point's tooltip.
// opts: { h, unit, color, axes, goal, invert, series }
//   invert flips the y axis, for a scale that counts down as it gets harder (RIR). Without it
//   a curve of reps-in-reserve reads upside down, with the hardest sets at the floor.
//   yHint names the direction of the y axis in words ({ hi: 'Harder' }), drawn over the axis, for a
//   scale whose numbers alone read the wrong way round (RIR, where 0 is the hardest set).
//   tickPrefix goes in front of every y tick ("RIR 0"), so the axis says which scale it counts.
//   series draws several lines instead of one: [{ points, color, label? }] (issue #145, one per set
//   number). `points` then only anchors the hover — one per date, its `note` the tooltip — and
//   the y axis spans every series. A `label` names that line to a screen reader.
//   band [{ t, lo, hi }] shades a range (the forecast's 80 % band) and forecast [{ t, y }] draws the
//   projection after the last point: same hue, dashed, behind a thin rule at `today` (ms, default the
//   last point). Both feed the hover, the keyboard and the spoken summary. The gradient under the line
//   is dropped while either is drawn.
//   table adds a "Show as table" switch under the chart (the rows, and the same rows as CSV).
//   Every line is 2 px whatever their number; with up to four series each is named at its end.
//   ariaLabel names the whole chart out loud (role="img"), the way StackBar names its bar. Without
//   it the chart is shapes and axis ticks: the numbers only come out of a hover, which needs a
//   pointer. Same prop name and same reading as StackBar, so the two chart kinds say themselves
//   the same way.
export default function LineChart({ points, h = 150, unit = '', color = 'var(--acc)', axes = true, goal = null, invert = false, series = null, yHint = null, tickPrefix = '', ariaLabel = null, band = null, forecast = null, today = null, table = false }) {
  const svgRef = useRef(null)
  const wrapRef = useRef(null)
  const tipRef = useRef(null)
  const [hover, setHover] = useState(null)   // { x, y, iso, v, f?, lo?, hi? }
  const [asTable, setAsTable] = useState(false)

  // A new dataset has different coordinates and meaning, so never carry the previous
  // point selection into it. Layout timing removes the marker before the new chart paints.
  useLayoutEffect(() => {
    setHover(null)
  }, [points])

  // The tooltip is placed after layout, from its measured size, because the chart
  // lives in an overflow-clipped box: a fixed half-width offset (what this used to
  // do) hangs the label off the edge on the first and last point, and the clip then
  // eats it. Reading offsetWidth here also covers translated labels, which are not
  // all the same length. Writing straight to the node's style keeps this off the
  // render path — hover fires on every mouse move.
  useLayoutEffect(() => {
    const tip = tipRef.current, wrap = wrapRef.current
    if (!hover || !tip || !wrap) return
    const cw = wrap.clientWidth, ch = wrap.clientHeight
    const tw = tip.offsetWidth, th = tip.offsetHeight
    const M = 4                                   // breathing room against the clip
    const cx = hover.x / W * cw, cy = hover.y / h * ch
    tip.style.left = Math.max(M, Math.min(cw - tw - M, cx - tw / 2)) + 'px'
    // Parked at the top, but dropped below the point when the point sits high
    // enough that the label would cover the very value it is reporting.
    tip.style.top = (cy < th + 14 ? Math.min(ch - th - M, cy + 14) : M) + 'px'
  })

  if (!points || points.length === 0) return <div className="empty small">{t('No data yet')}</div>
  const H = h
  const multi = Array.isArray(series) && series.length > 0
  const drawnSeries = multi ? series.filter(s => s.points && s.points.length) : []
  const endLabels = multi && drawnSeries.length <= 4 && drawnSeries.some(s => s.label)
  const P = { l: axes ? (tickPrefix ? 44 : 34) : 8, r: endLabels ? 46 : 12, t: yHint?.hi ? 24 : 10, b: axes ? 22 : 8 }
  const single = points.length === 1
  const pts = single ? [points[0], points[0]] : points
  const fc = !multi && forecast?.length ? forecast : null
  const bd = !multi && band?.length ? band : null
  const ys = [...(multi ? series.flatMap(s => s.points.map(p => p.y)) : pts.map(p => p.y)),
    ...(fc ? fc.map(p => p.y) : []), ...(bd ? bd.flatMap(p => [p.lo, p.hi]) : [])]
  let ymin = Math.min(...ys), ymax = Math.max(...ys)
  if (goal != null && isFinite(goal)) { ymin = Math.min(ymin, goal); ymax = Math.max(ymax, goal) }
  if (ymin === ymax) { ymin -= 1; ymax += 1 }
  const pad = (ymax - ymin) * 0.12; ymin -= pad; ymax += pad
  const t0 = pts[0].t
  const t1 = Math.max(pts[pts.length - 1].t, ...(fc ? fc.map(p => p.t) : []), ...(bd ? bd.map(p => p.t) : [])) || t0 + 1
  const X = t => (t1 === t0 ? (P.l + W - P.r) / 2 : P.l + (t - t0) / (t1 - t0) * (W - P.l - P.r))
  const Y = y => {
    const f = (y - ymin) / (ymax - ymin)
    return P.t + (invert ? f : 1 - f) * (H - P.t - P.b)
  }

  const gridlines = []
  if (axes) {
    const range = ymax - ymin, raw = range / 3
    const pow = Math.pow(10, Math.floor(Math.log10(raw)))
    let step = 10 * pow
    for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * pow) { step = m * pow; break }
    for (let v0 = Math.ceil(ymin / step) * step; v0 <= ymax + 1e-9; v0 += step) {
      // Snapped to the step, so adding it up never drifts, and `|| 0` turns the -0 that
      // Math.ceil gives a range just under zero into a plain 0 instead of a "-0" label.
      const v = Math.round(v0 / step) * step || 0
      const y = Y(v)
      gridlines.push(<g key={'y' + v}>
        <line x1={P.l} y1={y} x2={W - P.r} y2={y} stroke="var(--sep-op)" strokeWidth="1" />
        <text x={P.l - 5} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="var(--label-2)">{tickPrefix}{fmtNum(v)}</text>
      </g>)
    }
    const d0 = new Date(t0), d1 = new Date(t1)
    const ticks = []
    let m = new Date(d0.getFullYear(), d0.getMonth() + 1, 1)
    while (m <= d1) { ticks.push({ t: +m, txt: t(MONTHS[m.getMonth()]) }); m = new Date(m.getFullYear(), m.getMonth() + 1, 1) }
    if (ticks.length === 0 && !single) {
      // Start, middle and end. A span of a day or two gives the same date twice ("16 Oct | 17 Oct |
      // 17 Oct"), so each date is written once: the end kept over a middle that reads the same,
      // and a span inside one day gets one date, in the middle.
      for (let i = 0; i <= 2; i++) {
        const tv = t0 + (t1 - t0) * i / 2, dd = new Date(tv)
        const tk = { t: tv, txt: dd.getDate() + ' ' + t(MONTHS[dd.getMonth()]), anchor: i === 0 ? 'start' : i === 2 ? 'end' : 'middle' }
        if (ticks.length && ticks[ticks.length - 1].txt === tk.txt) { if (i === 2) ticks[ticks.length - 1] = tk; continue }
        ticks.push(tk)
      }
      if (ticks.length === 1) ticks[0] = { ...ticks[0], t: (t0 + t1) / 2, anchor: 'middle' }
    } else if (ticks.length >= 13) {
      // Twelve month names come round again from the thirteenth month on ("Apr | … | Mar | Apr"),
      // so each month then says its year: "Apr '25". Counted in months, not milliseconds, so a span
      // of exactly a year and a day, or one across a clock change, is caught as well.
      for (const tk of ticks) tk.txt += " '" + String(new Date(tk.t).getFullYear()).slice(2)
    }
    const every = Math.max(1, Math.ceil(ticks.length / 7))
    ticks.forEach((tk, i) => {
      if (i % every) return
      const x = X(tk.t)
      gridlines.push(<g key={'x' + i}>
        <line x1={x} y1={P.t} x2={x} y2={H - P.b} stroke="var(--sep-op)" strokeWidth="1" />
        <text x={x} y={H - 7} textAnchor={tk.anchor || 'middle'} fontSize="9.5" fill="var(--label-2)">{tk.txt}</text>
      </g>)
    })
  }

  const poly = pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')
  // The Modern look draws curves (Repio's charts); smoothPath never overshoots a point.
  const curved = typeof document !== 'undefined' && document.documentElement.dataset.look === 'modern'
  const curve = ps => smoothPath(ps.map(p => [X(p.t), Y(p.y)]))
  const last = pts[pts.length - 1]
  const gid = 'g' + Math.round(t0 % 1e7) + '_' + H
  const hoverSource = single ? [points[0]] : points
  const hoverDates = hoverSource.map(p => p.d || isoOf(new Date(p.t)))
  const showYear = new Set(hoverDates.map(iso => new Date(iso + 'T12:00:00').getFullYear())).size > 1
  const hoverPts = hoverSource.map((p, i) => ({ x: X(p.t), y: Y(p.y), t: p.t, iso: hoverDates[i], v: p.y, note: p.note }))
  // The forecast points join the hover, flagged, each with the band's range at its day.
  const bandAt = tm => bd?.find(b => b.t === tm)
  if (fc) for (const p of fc) {
    const b = bandAt(p.t)
    hoverPts.push({ x: X(p.t), y: Y(p.y), t: p.t, iso: isoOf(new Date(p.t)), v: p.y, f: true, lo: b?.lo, hi: b?.hi })
  }
  const marked = points.some(p => p.m != null)

  // Spoken for a screen reader: the two ends of the line, not every point. A year of weigh-ins
  // read point by point is a minute of numbers that says what the curve already said in a second,
  // and the points in between are still reachable by hover. Endpoints and the goal line, because
  // those are what the eye takes in; the goal is drawn, so it is said too.
  const withUnit = v => fmtNum(v) + (unit ? ' ' + unit : '')
  const day = (p, withYear = showYear) => fmtDate(p.d || isoOf(new Date(p.t)), true, withYear)
  const yearOf = p => new Date((p.d || isoOf(new Date(p.t))) + 'T12:00:00').getFullYear()
  const ends = (a, b, say) => (a === b ? say(a) : t('{0} to {1}', say(a), say(b)))
  // One line: date and value together, since nothing else anchors the value to a day.
  const lineRun = ps => {
    const a = ps[0], b = ps[ps.length - 1]
    return ends(a, b, p => day(p) + ' ' + withUnit(p.y))
  }
  // Several lines share one x axis, so the days are said once for all of them and each line brings
  // only its own two values. Repeating them per line, the five sets of a 5×5 read as ten dates and
  // no shape, and two sessions on one day say that day twice per line. The span is the axis's own,
  // so it is the widest of the lines, not whichever happens to come first, and the days are compared
  // as written rather than as timestamps: two sessions on one day are two points but one day, and
  // "Saturday to Saturday" is noise. Same rule the axis ticks follow for the same reason.
  //
  // Only the lines that carry points are described. A blood-pressure entry may hold the top number
  // without the bottom one (the pair is checked in the form, not in the stored entry), and
  // measurementSeries drops the missing key, so a series can arrive empty: nothing drawn, nothing
  // to say, and no value to reach for.
  const drawn = drawnSeries
  const valueRun = (ps, name) => {
    const a = ps[0], b = ps[ps.length - 1]
    return (name ? name + ' ' : '') + ends(a, b, p => withUnit(p.y))
  }
  const spanOf = ps => {
    const a = ps.reduce((m, p) => (p.t < m.t ? p : m), ps[0])
    const b = ps.reduce((m, p) => (p.t > m.t ? p : m), ps[0])
    // showYear comes from the points the hover walks, which need not cover every series: a lone
    // diastolic reading sits in one series and not in those points, and would be said inside the
    // other year's range. These two ends are the earliest and the latest point there is, so when
    // they share a year nothing on the chart is outside it, and only the span needs the year.
    const withYear = showYear || yearOf(a) !== yearOf(b)
    const dFrom = day(a, withYear), dTo = day(b, withYear)
    return dFrom === dTo ? dFrom : t('{0} to {1}', dFrom, dTo)
  }
  const spoken = multi ? drawn.map(s => valueRun(s.points, s.label)).join(', ') : lineRun(pts)
  const span = multi && drawn.length ? ' (' + spanOf(drawn.flatMap(s => s.points)) + ')' : ''
  // The projection is part of what the chart says, so it is spoken too, as the range it ends in.
  let willSay = ''
  if (fc) {
    const fl = fc[fc.length - 1], b = bandAt(fl.t) || bd?.[bd.length - 1]
    const fd = isoOf(new Date(fl.t))
    const when = fmtDate(fd, true, showYear || new Date(fd + 'T12:00:00').getFullYear() !== yearOf(last))
    // A forecast with no band is never drawn, so the range is always there to say.
    willSay = t('Likely {0} to {1} by {2}', fmtNum(b ? b.lo : fl.y), withUnit(b ? b.hi : fl.y), when)
  }
  const said = [spoken, goal != null && isFinite(goal) ? t('Goal') + ' ' + withUnit(goal) : '', willSay]
    .filter(Boolean).join(', ')
  // A name with nothing to report stays the bare label: "Blood pressure:" and then silence reads
  // as a broken chart.
  const aria = ariaLabel ? ariaLabel + span + (said ? ': ' + said : '') : null

  const onMove = e => {
    const c = e.touches ? e.touches[0] : e
    if (!c || c.clientX === undefined) return
    const r = svgRef.current.getBoundingClientRect()
    const w = r.width || W
    const vx = (c.clientX - r.left) / w * W
    let best = hoverPts[0]
    hoverPts.forEach(p => { if (Math.abs(p.x - vx) < Math.abs(best.x - vx)) best = p })
    setHover(best)
  }

  // Left and Right walk the points (Home and End jump to the ends), Escape lets go: the numbers
  // behind a hover are reachable without a pointer. The svg stays left to right in any language.
  const onKey = e => {
    const n = hoverPts.length
    const cur = hover ? hoverPts.findIndex(p => p.t === hover.t && !!p.f === !!hover.f) : -1
    const to = { ArrowRight: cur + 1, ArrowLeft: cur < 0 ? n - 1 : cur - 1, Home: 0, End: n - 1 }[e.key]
    if (e.key === 'Escape') { if (hover) { e.preventDefault(); setHover(null) } return }
    if (to == null) return
    e.preventDefault()
    setHover(hoverPts[Math.max(0, Math.min(n - 1, to))])
  }
  const range = h => (h.lo != null ? ' (' + fmtNum(h.lo) + ' – ' + fmtNum(h.hi) + ')' : '')
  const tipText = h => multi
    ? fmtDate(h.iso, true, showYear) + (h.note ? ' · ' + h.note : '')
    : fmtDate(h.iso, true, showYear) + ' · ' + fmtNum(h.v) + (unit ? ' ' + unit : '') + range(h) + (h.f ? ' · ' + t('Forecast') : '') + (h.note ? ' · ' + h.note : '')

  // End labels, nudged apart so lines that finish close together stay readable.
  const ends4 = endLabels ? (() => {
    const L = drawnSeries.map(s => ({ s, y: Y(s.points[s.points.length - 1].y) })).sort((a, b) => a.y - b.y)
    for (let i = 1; i < L.length; i++) L[i].y = Math.max(L[i].y, L[i - 1].y + 11)
    return L
  })() : []

  const tblBtn = table && <button type="button" className="btn sm ghost dim chart-tbl-btn" aria-pressed={asTable}
    onClick={() => setAsTable(v => !v)}>{asTable ? t('Show as chart') : t('Show as table')}</button>
  if (asTable && table) return <>
    <Suspense fallback={<div className="empty small">{t('Loading…')}</div>}>
      <ChartTable pts={hoverPts} series={multi ? drawnSeries : null} unit={unit} name={ariaLabel || ''} />
    </Suspense>
    {tblBtn}
  </>

  const chart = (
    <div className="chart-i" ref={wrapRef}
      {...(aria && hoverPts.length > 1 ? { tabIndex: 0, role: 'group', 'aria-label': ariaLabel } : {})}
      onKeyDown={onKey} onBlur={() => setHover(null)}
      onMouseMove={onMove} onMouseDown={onMove}
      onMouseLeave={() => setHover(null)}
      onTouchStart={onMove} onTouchMove={onMove}>
      {/* Named, so the subtree is presentational and the axis ticks are not read out a second
          time as loose numbers next to the name. Unnamed charts stay a plain svg. */}
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role={aria ? 'img' : undefined}
        aria-label={aria || undefined} style={{ aspectRatio: `${W}/${H}` }}>
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".18" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient></defs>
        {gridlines}
        {yHint?.hi && <text x="2" y="11" fontSize="9.5" fill="var(--label-2)">↑ {yHint.hi}</text>}
        {goal != null && isFinite(goal) && <>
          <line x1={P.l} y1={Y(goal)} x2={W - P.r} y2={Y(goal)} stroke="var(--gold-ink)" strokeWidth="1.6" strokeDasharray="7 4" />
          <text x={W - P.r - 2} y={Y(goal) - 5} textAnchor="end" fontSize="9.5" fontWeight="700" fill="var(--gold-ink)">{fmtNum(goal)}</text>
        </>}
        {(fc || bd) && <line className="ctoday" x1={X(today ?? last.t)} y1={P.t} x2={X(today ?? last.t)} y2={H - P.b} stroke="var(--label-3)" strokeWidth="1" />}
        {bd && <polygon className="cband" fill={color} fillOpacity=".16"
          points={bd.map(p => X(p.t).toFixed(1) + ',' + Y(p.hi).toFixed(1)).concat([...bd].reverse().map(p => X(p.t).toFixed(1) + ',' + Y(p.lo).toFixed(1))).join(' ')} />}
        {/* Every line is 2 px: one weight, so lines that share a value overlap instead of nesting into
            stripes, and the end label (not the thickness) says which is which. */}
        {multi ? series.map((s, k) => {
          const end = s.points[s.points.length - 1]
          return <g key={'s' + k}>
            {s.points.length > 1 && (curved
              ? <path d={curve(s.points)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              : <polyline points={s.points.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}
                fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
            {s.points.slice(0, -1).map((p, i) => <circle key={i} cx={X(p.t)} cy={Y(p.y)} r="2.5" fill={s.color} />)}
            {end && <circle cx={X(end.t)} cy={Y(end.y)} r="4" fill={s.color} stroke="var(--bg)" strokeWidth="2" />}
          </g>
        }) : <>
          {!fc && !bd && (curved
            ? <path d={`${curve(pts)} L${X(last.t).toFixed(1)},${H - P.b} L${X(pts[0].t).toFixed(1)},${H - P.b} Z`} fill={`url(#${gid})`} />
            : <polygon points={`${P.l},${H - P.b} ${poly} ${X(last.t).toFixed(1)},${H - P.b}`} fill={`url(#${gid})`} />)}
          {curved
            ? <path className="cline" pathLength="1" d={curve(pts)} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            : <polyline className="cline" pathLength="1" points={poly} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
          {fc && <polyline className="cfc" points={[last, ...fc].map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}
            fill="none" stroke={color} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />}
          {marked && pts.map((p, i) => (p.m == null ? null :
            <circle key={'m' + i} cx={X(p.t)} cy={Y(p.y)} r={2.4 + p.m * 3} fill={color} opacity={0.3 + p.m * 0.7} />))}
          <circle cx={X(last.t)} cy={Y(last.y)} r="4" fill={color} stroke="var(--bg)" strokeWidth="2" />
        </>}
        {ends4.map((l, i) => <text key={'e' + i} className="cend" x={W - P.r + 7} y={l.y + 3.5} fontSize="9.5" fill="var(--label-2)">
          {l.s.label}</text>)}
        {hover && <g>
          <line className="cvl" x1={hover.x} y1={P.t} x2={hover.x} y2={H - P.b} stroke="var(--label-3)" strokeWidth="1" strokeDasharray="3 3" />
          {multi
            ? series.map((s, k) => s.points.filter(p => p.t === hover.t).map((p, i) =>
              <circle key={k + '_' + i} cx={X(p.t)} cy={Y(p.y)} r="4.5" fill={s.color} stroke="var(--bg)" strokeWidth="2" />))
            : <>
              <line className="chl" x1={P.l} y1={hover.y} x2={W - P.r} y2={hover.y} stroke="var(--label-3)" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx={hover.x} cy={hover.y} r="5" fill={color} stroke="var(--bg)" strokeWidth="2" />
            </>}
        </g>}
      </svg>
      {hover && <div className="ctip" ref={tipRef}>{tipText(hover)}</div>}
      {/* The same words the tooltip shows, for a screen reader: a pointer is not needed to hear a point. */}
      <div className="chart-live" role="status" aria-live="polite">{hover ? tipText(hover) : ''}</div>
    </div>
  )
  return tblBtn ? <>{chart}{tblBtn}</> : chart
}
