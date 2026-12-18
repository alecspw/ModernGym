// Period against period: the last N days (or a picked range, or a training block) against the
// stretch of the same length right before it. Pure; the clock is `today`.
//
// Choices (the tests pin them):
//  - Windows are inclusive day ranges ending today, so the two sides are always the same length
//    (7, 28 or 84 days, or the custom range's own length). Blocks differ in length: then every
//    count is a per-week average (`perWeek`), so a 5-week block and a 3-week one still compare.
//  - Volume is sessionVolume (B1-correct: assisted with body weight off is 0; drops, per-side rows
//    and bands as everywhere). Work sets are training-load setCounts (cardio out, a per-side row
//    is two sets). Session length is the median of workout timestamps, 5 min to 4 h (a timer left
//    running overnight is not a session).
//  - Key lifts: exercises done in both periods (max 8, the most-trained first), e1RM from
//    e1rmSeries (profile formula, assisted excluded); each one's change is best e1RM now over best
//    e1RM before. The headline is their median, so one odd lift cannot carry it.
//  - Muscles: loadOfWorkouts per period (done non-warm-up sets, supporting-muscle share), the
//    main muscles of muscle-targets only.
import { fmtDate, todayISO, weekKey, weekStartOf } from './format.ts'
import { sessionVolume, workoutDay, workoutDuration } from './history/volume.ts'
import { e1rmSeries } from './onerm.ts'
import { loadOfWorkouts, MUSCLE_NAME } from './muscles.ts'
import { targetMusclesOf } from './muscle-targets.js'
import { deloadWhy } from './deload-cycle.js'
import { setCounts, dayNum, isoOfDay, median } from './training-load.ts'
import type { ISODate, State, Workout } from '../types/model.ts'

export interface Range { from: ISODate; to: ISODate; days: number }
export interface CompareRow { key: 'sessions' | 'sets' | 'volume' | 'length'; cur: number | null; prev: number | null; delta: number | null; pct: number | null }
export interface Compare {
  cur: Range; prev: Range; perWeek: boolean; enough: boolean
  rows: CompareRow[]
  lifts: { n: number; medianPct: number | null; items: { id: string; before: number; after: number; pct: number }[] }
  muscles: { slug: string; name: string; cur: number; prev: number }[]
}

const SESSION_MS = [5 * 60000, 4 * 3600000]

export const rangeOf = (to: ISODate, days: number): Range => ({ to, days, from: isoOfDay(dayNum(to) - days + 1) })
/** The range of the same length right before `r`. */
export const before = (r: Range): Range => rangeOf(isoOfDay(dayNum(r.from) - 1), r.days)

/** Training blocks, newest last: runs of weeks between deload weeks that hold a session. At most `max`. */
export function blocksOf(S: State, today: ISODate = todayISO(), max = 6): Range[] {
  const ws = weekStartOf(S)
  const days = (Array.isArray(S?.workouts) ? S.workouts : []).map(w => workoutDay(w)).filter((d): d is ISODate => !!d && d <= today)
  if (!days.length) return []
  const trained = new Set(days.map(d => weekKey(d, ws)))
  const first = weekKey(days.reduce((a, b) => (a < b ? a : b)), ws), cur = weekKey(today, ws)
  const out: Range[] = []
  let open: { from: number; to: number } | null = null, hit = false
  const close = () => { if (open && hit) out.push(rangeOf(isoOfDay(open.to + 6), (open.to - open.from) / 7 * 7 + 7)); open = null; hit = false }
  for (let d = dayNum(first); d <= dayNum(cur); d += 7) {
    const wk = isoOfDay(d)
    if (deloadWhy(S, wk)) { close(); continue }
    if (!open) open = { from: d, to: d }
    open.to = d
    if (trained.has(wk)) hit = true
  }
  close()
  return out.slice(-max).map(r => (r.to > today ? rangeOf(today, dayNum(today) - dayNum(r.from) + 1) : r))
}

const inRange = (S: State, r: Range): Workout[] =>
  (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => { const d = workoutDay(w); return !!d && d >= r.from && d <= r.to })

const stats = (S: State, ws: Workout[]) => {
  let sets = 0, volume = 0
  const lens: number[] = []
  for (const w of ws) {
    sets += setCounts(w).work; volume += sessionVolume(w, S)
    const ms = workoutDuration(w)
    if (ms >= SESSION_MS[0]! && ms <= SESSION_MS[1]!) lens.push(ms / 60000)
  }
  return { sessions: ws.length, sets, volume, length: median(lens) }
}

const exIds = (ws: Workout[]): Map<string, number> => {
  const m = new Map<string, number>()
  for (const w of ws) for (const id of new Set((w.entries || []).map(e => e?.id).filter(Boolean) as string[])) m.set(id, (m.get(id) || 0) + 1)
  return m
}

const best = (S: State, id: string, r: Range): number | null => {
  let b = 0
  for (const p of e1rmSeries(S, id)) if (p.d && p.d >= r.from && p.d <= r.to && p.y > b) b = p.y
  return b > 0 ? b : null
}

export function comparePeriods(S: State, cur: Range, prev: Range = before(cur)): Compare {
  const a = inRange(S, cur), b = inRange(S, prev)
  const perWeek = cur.days !== prev.days
  const wkOf = (r: Range) => Math.max(1, r.days / 7)
  const sa = stats(S, a), sb = stats(S, b)
  const norm = (v: number, r: Range) => (perWeek ? Math.round(v / wkOf(r) * 10) / 10 : v)
  const row = (key: CompareRow['key'], x: number | null, y: number | null, scale: boolean): CompareRow => {
    const c = x == null ? null : scale ? norm(x, cur) : x, p = y == null ? null : scale ? norm(y, prev) : y
    return { key, cur: c, prev: p, delta: c == null || p == null ? null : c - p, pct: c == null || p == null || p === 0 ? null : (c - p) / p }
  }
  const ca = exIds(a), cb = exIds(b)
  const common = [...ca.keys()].filter(id => cb.has(id)).sort((x, y) => (ca.get(y)! + cb.get(y)!) - (ca.get(x)! + cb.get(x)!)).slice(0, 8)
  const items: Compare['lifts']['items'] = []
  for (const id of common) {
    const after = best(S, id, cur), prior = best(S, id, prev)
    if (after && prior) items.push({ id, before: prior, after, pct: (after - prior) / prior })
  }
  const la = loadOfWorkouts(a), lb = loadOfWorkouts(b)
  const muscles = (targetMusclesOf(S) as string[]).map(slug => ({
    slug, name: (MUSCLE_NAME as Record<string, string>)[slug] || slug,
    cur: norm(Math.round((la[slug] || 0) * 10) / 10, cur), prev: norm(Math.round((lb[slug] || 0) * 10) / 10, prev),
  })).filter(m => m.cur > 0 || m.prev > 0).sort((x, y) => Math.max(y.cur, y.prev) - Math.max(x.cur, x.prev))
  return {
    cur, prev, perWeek, enough: a.length > 0 && b.length > 0,
    rows: [row('sessions', sa.sessions, sb.sessions, true), row('sets', sa.sets, sb.sets, true), row('volume', sa.volume, sb.volume, true), row('length', sa.length, sb.length, false)],
    lifts: { n: items.length, medianPct: median(items.map(i => i.pct)), items },
    muscles,
  }
}

export const rangeLabel = (r: Range): string => fmtDate(r.from) + ' – ' + fmtDate(r.to)
