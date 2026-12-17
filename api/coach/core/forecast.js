/* The forecast engine (HANDOFF-analytics-plan section 2): one robust trend fit and what is read off it.
 * Plain JS, pure, no clock (`today` is passed in), no stored state, no node or DOM imports, so the
 * app (frontend/src/lib/forecast.ts, lift-goals.js) and the phones' coach run the same code.
 *
 * Fit: Theil-Sen (median of pairwise slopes), a diminishing-returns projection g(h) = tau ln(1 + h/tau)
 * and an 80 % band from a robust residual scale. Never past 84 days, never without the band, and
 * null (the caller says why, see `gateOf`) when there is too little recent data.
 */
export const DAY = 86400000
export const HORIZON_DAYS = 84
export const CHART_DAYS = 56
// Band multiplier for the 80 % interval, calibrated by the backtest (1.28 is the Gaussian value; the real
// residuals are heavier tailed and the fit's own error adds to them). Pooled coverage is checked to stay in 72-88 %.
export const BAND_K = 1.75
// The same for the trend line itself (goal dates): the true crossing should fall inside the shown range.
export const TREND_K = 1.28

// Per-series settings. `pct` clamps |slope| per week to that share of the level; `floor` is the
// smallest residual scale (share of the level), so a run of lucky identical numbers is no certainty.
export const PRESETS = {
  e1rm: { scale: 'lin', recentDays: 56, maxWeeklyPct: 0.015, minScalePct: 0.01, minPoints: 6, minSpanDays: 21 },
  hold: { scale: 'log', recentDays: 56, maxWeeklyPct: 0.04, minScalePct: 0.01, minPoints: 6, minSpanDays: 21 },
  run: { scale: 'log', recentDays: 56, maxWeeklyPct: 0.02, minScalePct: 0.01, minPoints: 5, minSpanDays: 21, windowDays: 84, extendDays: 84, lower: true },
  bodyweight: { scale: 'lin', slope: 'ols', maxWeeklyPct: 0.015, minScalePct: 0.003, minPoints: 8, minSpanDays: 14, windowDays: 20, extendDays: 20, staleDays: 10, horizon: 56 },
}

const sortNum = a => a.slice().sort((x, y) => x - y)
export function median(a) {
  if (!a.length) return NaN
  const s = sortNum(a), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const ms = d => (typeof d === 'number' ? d : Date.parse(d + 'T12:00:00Z'))
export const isoOfMs = t => new Date(t).toISOString().slice(0, 10)

/** Weighted median: the value where the weight on either side is half the total. Plain median without weights. */
export function wmedian(a, w) {
  if (!w) return median(a)
  const ix = a.map((v, i) => i).sort((i, j) => a[i] - a[j])
  const tot = w.reduce((p, c) => p + c, 0)
  let acc = 0
  for (let k = 0; k < ix.length; k++) {
    acc += w[ix[k]]
    if (acc > tot / 2 + 1e-12) return a[ix[k]]
    if (Math.abs(acc - tot / 2) <= 1e-12) return (a[ix[k]] + a[ix[k + 1]]) / 2
  }
  return a[ix[ix.length - 1]]
}

/** Theil-Sen on x (days) and y: slope b and the median intercept a (y at x = 0). Pairs sharing an x are skipped. */
export function theilSen(xs, ys, ws) {
  const sl = [], sw = []
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) { sl.push((ys[j] - ys[i]) / (xs[j] - xs[i])); sw.push(ws ? ws[i] * ws[j] : 1) }
  const b = sl.length ? wmedian(sl, ws && sw) : 0
  return { b, a: wmedian(ys.map((y, i) => y - b * xs[i]), ws) }
}

/** Robust scale of residuals: 1.4826 MAD. */
export function robustScale(res) {
  const m = median(res)
  return 1.4826 * median(res.map(r => Math.abs(r - m)))
}

/** The points the fit would use (window rule), or null with the reason a forecast is not shown. */
export function windowOf(points, today, opts = {}) {
  const o = { windowDays: 112, minPoints: 6, extendDays: 182, gapDays: 21, ...opts }
  const now = ms(today)
  const pts = (points || []).filter(p => Number.isFinite(p?.t) && Number.isFinite(p?.y) && p.t <= now + DAY).sort((a, b) => a.t - b.t)
  let win = pts.filter(p => p.t >= now - o.windowDays * DAY)
  if (win.length < o.minPoints) win = pts.filter(p => p.t >= now - o.extendDays * DAY).slice(-o.minPoints)
  // A break of 3 weeks or more restarts the series: what came before it does not describe the level now.
  let k = win.length - 1
  while (k > 0 && win[k].t - win[k - 1].t < o.gapDays * DAY) k--
  return win.slice(k)
}

/** Why there is no forecast: 'few' (fewer than minPoints), 'span', 'stale', 'flat' (under 3 distinct values), or null. */
export function gateOf(points, today, opts = {}) {
  const o = { minPoints: 6, minSpanDays: 21, staleDays: 21, ...opts }
  const win = windowOf(points, today, opts)
  if (win.length < o.minPoints) return 'few'
  if ((win[win.length - 1].t - win[0].t) / DAY < o.minSpanDays) return 'span'
  if (ms(today) - win[win.length - 1].t > o.staleDays * DAY) return 'stale'
  if (new Set(win.map(p => p.y)).size < 3) return 'flat'
  return null
}

// The damped shape: G(x) = tau (1 - e^(-x / tau)), slope 1 today, the gain to come levelling off at b tau
// (Holt's damped trend in continuous time). tau = Infinity is the straight line.
const shapeOf = tau => (Number.isFinite(tau) ? x => tau * (1 - Math.exp(-x / tau)) : x => x)

/** Ordinary least squares slope and intercept (the body-weight rate's method). */
function ols(xs, ys) {
  const n = xs.length, mx = xs.reduce((p, c) => p + c, 0) / n, my = ys.reduce((p, c) => p + c, 0) / n
  let sxy = 0, sxx = 0
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2 })
  const b = sxx > 0 ? sxy / sxx : 0
  return { b, a: my - b * mx }
}

/** A robust line through (xs, ys): Theil-Sen (or OLS), then Tukey bisquare passes so a session far off the line
 * (an outlier, a deload week) loses its say. ws: the final weights. */
function lineFit(xs, ys, o, floor) {
  const line = o.slope === 'ols' ? ols : theilSen
  let ws = xs.map(() => 1), { a, b } = line(xs, ys)
  for (let it = 0; it < o.robustPasses; it++) {
    const r = ys.map((y, i) => y - (a + b * xs[i]))
    const c = 4.685 * Math.max(robustScale(r), floor)
    ws = r.map(v => Math.max(0, 1 - (v / c) ** 2) ** 2)
    ;({ a, b } = line(xs, ys, ws))
  }
  return { a, b, ws }
}
const wsum = (ws, f) => ws.reduce((p, w, i) => p + w * f(i), 0)
/** Weighted spread of x: sum w (x - mean)^2, and the mean. */
function spreadOf(xs, ws) {
  const W = wsum(ws, () => 1) || 1, mx = wsum(ws, i => xs[i]) / W
  return { W, mx, sxx: wsum(ws, i => (xs[i] - mx) ** 2) || 1 }
}

/**
 * fitTrend(points, { today, ...preset }) -> { a, b, s, n, tau, changed, from, to, clamped, scale, at(h) } or null.
 * `points`: [{ t (ms), y }] one per session. `h` of `at` counts days from `today` (0..horizon):
 * at(h) -> { y, lo, hi } (the 80 % range of one session) and { tlo, thi } (the 80 % range of the trend itself,
 * which goal dates read). b is per day today, in the fit's scale (log for 'log'); a is the level at the last point.
 *
 * Adaptive, per series (`recentDays` set): the line through the whole window is checked against the line through
 * its last `recentDays`. When the recent slope is flatter by more than `changeZ` standard errors (a change point:
 * a plateau, gains slowing down), the recent line is used and its slope decays into the future at the rate it
 * decayed across the window: G(h) = tau (1 - e^(-h / tau)) with tau = (gap between the two windows' centres) /
 * ln(b_all / b_recent), a damped trend whose damping is measured on the series. Otherwise the straight line stands.
 */
export function fitTrend(points, opts = {}) {
  const o = { staleDays: 21, horizon: HORIZON_DAYS, k: BAND_K, kTrend: TREND_K, robustPasses: 2, changeZ: 1.64, ...opts }
  const { today } = o
  if (gateOf(points, today, o)) return null
  const win = windowOf(points, today, o)
  const log = o.scale === 'log'
  if (log && win.some(p => !(p.y > 0))) return null
  const last = win[win.length - 1].t, now = ms(today)
  const xs = win.map(p => (p.t - last) / DAY), ys = win.map(p => (log ? Math.log(p.y) : p.y))
  const floor = o.minScalePct * (log ? 1 : Math.abs(median(ys)) || 1)
  let fit = lineFit(xs, ys, o, floor), from = 0, tau = Infinity
  const sAll = Math.max(robustScale(ys.map((y, i) => y - (fit.a + fit.b * xs[i]))), floor)
  if (o.recentDays) {
    const i0 = xs.findIndex(x => x >= -o.recentDays)
    if (i0 > 0 && xs.length - i0 >= o.minPoints) {
      const rx = xs.slice(i0), ry = ys.slice(i0), rec = lineFit(rx, ry, o, floor)
      const A = spreadOf(xs, fit.ws), R = spreadOf(rx, rec.ws)
      const se = sAll * Math.sqrt(Math.max(1 / R.sxx - 1 / A.sxx, 0))
      const sg = Math.sign(fit.b) || 1
      if ((fit.b - rec.b) * sg > o.changeZ * se) {
        const ratio = Math.max(rec.b / fit.b, 0.05) // a flat or turned slope: damped hard, never projected far
        tau = ratio < 1 ? (R.mx - A.mx) / -Math.log(ratio) : Infinity
        fit = rec; from = i0
      }
    }
  }
  const G = shapeOf(tau)
  const us = xs.slice(from), yy = ys.slice(from), ws = fit.ws, n = us.length
  let { a, b } = fit
  const level = log ? 1 : Math.abs(a) || 1 // log: |b| is already a fraction
  const cap = o.maxWeeklyPct * level / 7
  const clamped = Math.abs(b) > cap
  if (clamped) { b = Math.sign(b) * cap; a = wmedian(yy.map((y, j) => y - b * us[j]), ws) }
  const s = Math.max(robustScale(yy.map((y, j) => y - (a + b * us[j]))), o.minScalePct * (log ? 1 : Math.abs(a)))
  // Least squares variances with the bisquare weights: the level's share and the slope's.
  const { W, mx, sxx } = spreadOf(us, ws)
  const q0 = wsum(ws, i => ws[i]) / (W * W), q1 = wsum(ws, i => ws[i] * (us[i] - mx) ** 2) / (sxx * sxx)
  const off = Math.max(0, (now - last) / DAY)
  const conv = v => (log ? Math.exp(v) : v)
  const at = h => {
    const g = G(Math.min(Math.max(0, h), o.horizon) + off), mid = a + b * g
    // The slope's uncertainty grows with the distance from the data's centre, counted in days, damped like the line.
    const lev = q0 + (g - mx) ** 2 * q1
    const w = o.k * s * Math.sqrt(1 + lev), wt = o.kTrend * s * Math.sqrt(lev)
    return { y: conv(mid), lo: conv(mid - w), hi: conv(mid + w), tlo: conv(mid - wt), thi: conv(mid + wt) }
  }
  return { a, b, s, n, tau, changed: from > 0, from: win[from].t, to: last, clamped, scale: o.scale || 'lin', lower: !!o.lower, horizon: o.horizon, at }
}

/** The curve to draw: [{ h, t, y, lo, hi }] every `step` days up to `days` from today. */
export function curveOf(fit, todayIso, days = CHART_DAYS, step = 7) {
  if (!fit) return []
  const out = []
  for (let h = 0; h <= Math.min(days, fit.horizon); h += step) out.push({ h, t: ms(todayIso) + h * DAY, ...fit.at(h) })
  return out
}

const ymd = (todayIso, h) => isoOfMs(ms(todayIso) + h * DAY)

/**
 * When the trend reaches `target` (daily steps, 0..84): { status, likely, earliest, latest } as days from today,
 * the range read off the trend's own 80 % band (tlo/thi), since the date is when the trend gets there.
 * status 'range' (the earliest date is within 84 days; likely and latest are null when they are beyond it, the UI
 * then says "likely after <earliest>"), 'far' (even the earliest is beyond 84: no date), 'no' (flat or moving away). `lower`: a smaller number is progress (times).
 */
export function goalWindow(fit, target, opts = {}) {
  if (!fit || !Number.isFinite(target)) return null
  const lower = opts.lower ?? fit.lower
  const first = pick => { for (let h = 0; h <= fit.horizon; h++) if (pick(fit.at(h))) return h; return null }
  const hit = lower ? (k) => (p => p[k] <= target) : (k) => (p => p[k] >= target)
  const earliest = first(hit(lower ? 'tlo' : 'thi'))
  const moving = lower ? fit.b < 0 : fit.b > 0
  if (!moving || earliest == null) return { status: moving ? 'far' : 'no', likely: null, earliest: null, latest: null }
  return { status: 'range', likely: first(hit('y')), earliest, latest: first(hit(lower ? 'thi' : 'tlo')) }
}
export const goalDates = (w, todayIso) => w && ({
  likely: w.likely == null ? null : ymd(todayIso, w.likely),
  earliest: w.earliest == null ? null : ymd(todayIso, w.earliest),
  latest: w.latest == null ? null : ymd(todayIso, w.latest),
})

const erf = x => { // Abramowitz-Stegun 7.1.26, |error| < 1.5e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
  return x >= 0 ? y : -y
}
export const phi = z => 0.5 * (1 + erf(z / Math.SQRT2))

/** Readiness (0-100) moves the expected session by at most this many residual scales either way. */
export const READINESS_CAP = 0.5

/**
 * Chance the next session beats `best` (an e1RM above everything so far): P = 1 - Phi((best - mu) / s) with
 * mu = yhat(0) + delta, delta = clamp((score - 50) / 25, -1, 1) * 0.5 s (0 without readiness). `shown` is the
 * rounded-to-10 % chance, or null outside 10-90 % (the UI shows nothing there).
 * @param {any} fit
 * @param {number} best
 * @param {number | null} [readiness]
 */
export function prChanceOf(fit, best, readiness = null) {
  if (!fit || !(best > 0)) return null
  const sc = Number(readiness)
  const delta = readiness == null || !Number.isFinite(sc) ? 0 : Math.max(-1, Math.min(1, (sc - 50) / 25)) * READINESS_CAP * fit.s
  const p = 1 - phi((best - (fit.at(0).y + delta)) / fit.s)
  const r = Math.round(p * 10) * 10
  return { p, shown: r >= 10 && r <= 90 ? r : null }
}

/** Time-aware EWMA (alpha = 1 - exp(-dd / 10) with dd the days since the previous point): [{ t, y }] of the same length. */
export function ewma(points, tauDays = 10) {
  const out = []
  let v = null, prev = null
  for (const p of points || []) {
    v = v == null ? p.y : v + (1 - Math.exp(-Math.max(0, (p.t - prev) / DAY) / tauDays)) * (p.y - v)
    prev = p.t
    out.push({ t: p.t, y: v })
  }
  return out
}
