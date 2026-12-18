// A smooth SVG path through chart points (the Modern look's curved lines, LineChart.jsx).
// Monotone cubic (Fritsch-Carlson): the curve passes through every point and never bends above
// or below its neighbours, so a chart never shows a peak or dip that was not lifted.

/** pts: [[x, y], ...] in screen units, x increasing. Returns an SVG path "M... C..." string. */
export function smoothPath(pts) {
  const n = pts.length
  if (!n) return ''
  const f = v => Math.round(v * 10) / 10
  if (n < 3) return 'M' + pts.map(([x, y]) => f(x) + ',' + f(y)).join(' L')
  const dx = [], s = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0]
    s[i] = dx[i] ? (pts[i + 1][1] - pts[i][1]) / dx[i] : 0
  }
  // tangents: the mean of the two slopes, flat at a turn, then limited so no segment overshoots
  const m = [s[0]]
  for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2
  m[n - 1] = s[n - 2]
  for (let i = 0; i < n - 1; i++) {
    if (!s[i]) { m[i] = 0; m[i + 1] = 0; continue }
    const a = m[i] / s[i], b = m[i + 1] / s[i], h = a * a + b * b
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * s[i]; m[i + 1] = t * b * s[i] }
  }
  let d = 'M' + f(pts[0][0]) + ',' + f(pts[0][1])
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3
    d += ' C' + f(x0 + h) + ',' + f(y0 + m[i] * h) + ' ' + f(x1 - h) + ',' + f(y1 - m[i + 1] * h) + ' ' + f(x1) + ',' + f(y1)
  }
  return d
}
