// The pure clock behind the stopwatch and the countdown timer (store/useClock.js). Times are wall
// clock ms, so a reload or a locked phone loses nothing: a running one holds `at` (the start, or
// the end), a paused one holds what is left of it.
export type Sw = { at: number | null; acc: number; laps: number[] }
export type Tm = { total: number; at: number | null; left: number }   // seconds total, ms left when idle/paused

export const swNew = (): Sw => ({ at: null, acc: 0, laps: [] })
export const swElapsed = (s: Sw, now: number): number => s.acc + (s.at == null ? 0 : Math.max(0, now - s.at))
export const swStart = (s: Sw, now: number): Sw => (s.at == null ? { ...s, at: now } : s)
export const swPause = (s: Sw, now: number): Sw => (s.at == null ? s : { ...s, acc: swElapsed(s, now), at: null })
export const swLap = (s: Sw, now: number): Sw => (s.at == null ? s : { ...s, laps: [...s.laps, swElapsed(s, now)] })
/** Laps newest first, each with its split since the one before and its running total. */
export const lapRows = (s: Sw) => s.laps.map((total, i) => ({ n: i + 1, total, split: total - (i ? s.laps[i - 1]! : 0) })).reverse()

export const tmNew = (total = 60): Tm => ({ total, at: null, left: total * 1000 })
export const tmLeft = (m: Tm, now: number): number => (m.at == null ? m.left : Math.max(0, m.at - now))
export const tmRunning = (m: Tm) => m.at != null
export const tmStart = (m: Tm, now: number): Tm => (m.at != null || m.left <= 0 ? m : { ...m, at: now + m.left })
export const tmPause = (m: Tm, now: number): Tm => (m.at == null ? m : { ...m, left: tmLeft(m, now), at: null })
export const tmAdd = (m: Tm, ms: number, now: number): Tm => {
  const left = Math.max(1000, tmLeft(m, now) + ms)
  return { total: Math.max(m.total, Math.ceil(left / 1000)), at: m.at == null ? null : now + left, left }
}
export const tmReset = (m: Tm): Tm => tmNew(m.total)
export const tmSet = (sec: number): Tm => tmNew(Math.max(1, Math.round(sec)))

/** "1:05.3" for a stopwatch, "1:05" for a timer; an hour or more shows "1:02:05". */
export function fmtClock(ms: number, tenths = false): string {
  const t = Math.max(0, Math.floor(ms / 100)) // tenths
  const s = Math.floor(t / 10), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  const p = (n: number) => String(n).padStart(2, '0')
  const base = h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`
  return tenths ? base + '.' + (t % 10) : base
}
