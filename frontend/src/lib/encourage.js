// A few kind words at the right moment (1.5): on the finish summary, under the record banner and as
// the last of a workout's recap cards. Plain and short, tied to what
// happened: a record, more work than last time, a streak, a comeback after a break, a long or
// hard session, the week's first workout, the very first one. Settings → Workout → Encouraging
// words turns them off (S.encourage).
//
// Pure: finishFacts reads the profile, finishContext turns the facts into one context, pickLine
// picks a line from it. A line seen lately is skipped (recent ids, kept per device), and a seed
// makes the pick repeatable for tests.
import { t } from './i18n-core.ts'
import { workoutDay, workoutDuration, workSetsDone } from './history.ts'
import { weekKey, weekStartOf } from './format.ts'

// Every line a literal, so the string check finds it.
export const LINES = {
  first: [
    () => t('Your first workout here. The start of something.'),
    () => t('Day one, done.'),
    () => t('First one logged. Many more to come.'),
    () => t('Everyone starts somewhere. You started today.'),
  ],
  record: [
    () => t('A new best. That one is yours to keep.'),
    () => t('You just moved the line. Nice lifting.'),
    () => t('Stronger than you have ever been on this one.'),
    () => t('That set is the one to beat now.'),
    () => t('Proof the work is paying off.'),
    () => t('New record. Remember how that felt.'),
    () => t('Weeks of sessions, and here is the result.'),
    () => t('Your past self would be impressed.'),
  ],
  comeback: [
    () => t('Welcome back. The first one back is the hardest.'),
    () => t('Good to see you again. Pick up where you left off.'),
    () => t('Back at it. That counts for a lot.'),
    () => t('Breaks happen. Coming back is what matters.'),
    () => t('You showed up again. Now build from here.'),
    () => t('The hardest part was walking back in.'),
    () => t('Back in the groove. Easy does it this week.'),
  ],
  streak: [
    () => t('Another week on the board. The habit is real.'),
    () => t('Week after week. This is how it sticks.'),
    () => t('The streak lives on. Good work showing up.'),
    () => t('You keep coming back. That is the whole secret.'),
    () => t('One more week in a row. Keep it going.'),
    () => t('Your streak is getting hard to ignore.'),
    () => t('Steady weeks make strong people.'),
  ],
  more: [
    () => t('More work than last time. That is what progress looks like.'),
    () => t('You did more than last time, and it shows.'),
    () => t('A little more each time adds up fast.'),
    () => t('A bigger day than last time. Well handled.'),
    () => t('You outworked your last session.'),
    () => t('Up on last time. Keep stacking these.'),
    () => t('More volume than before. You are getting stronger.'),
  ],
  hard: [
    () => t('That was a tough one, and you finished it.'),
    () => t('Long session, done. Rest well tonight.'),
    () => t('You did not cut corners today.'),
    () => t('Hard work, honestly earned.'),
    () => t('Eat well and sleep well. You earned it.'),
    () => t('That session asked a lot. You answered.'),
    () => t('Tired is fine. Tired and done is better.'),
  ],
  weekFirst: [
    () => t('First workout of the week. Strong start.'),
    () => t('The week is off to a good start.'),
    () => t('One down this week. The rest gets easier.'),
    () => t('Starting the week right.'),
    () => t('The week is open. Keep the momentum.'),
    () => t('The first one of the week is always the big one.'),
  ],
  done: [
    () => t('Done and logged. Good work today.'),
    () => t('Another one in the books.'),
    () => t('Every session counts, and this one did.'),
    () => t('You came, you trained, you finished.'),
    () => t('Showing up is half of it. You did all of it.'),
    () => t('Good session. Recover well.'),
    () => t('Small steps, every week. This was one.'),
    () => t('That is today taken care of.'),
  ],
  // Under the record banner, mid-workout: a few words, the banner says the rest.
  banner: [
    () => t('Best ever.'),
    () => t('Hard work paying off.'),
    () => t('New high mark.'),
    () => t('Look at that.'),
    () => t('Personal best, right there.'),
    () => t('Keep it rolling.'),
  ],
}
export const CONTEXTS = Object.keys(LINES)

export const encourageOn = S => S?.encourage !== false

const DAY = 86400000
const dayMs = iso => (typeof iso === 'string' ? Date.parse(iso + 'T12:00:00') : NaN)

/**
 * What happened, read off the profile, for a workout `w` (already saved or not). `streak` the
 * weeks in a row (lib/streak.ts, passed in so this stays light), `volPct` the change in volume on
 * the last time this routine was done (lib/workout-insight.js), when known.
 */
export function finishFacts(S, w, { streak = 0, volPct = null } = {}) {
  const day = workoutDay(w)
  const others = (S?.workouts || []).filter(x => x && x !== w && (w.id == null || x.id !== w.id) && Number(x.start) < Number(w.start))
  const lastDay = others.reduce((a, x) => { const d = workoutDay(x); return d && (!a || d > a) ? d : a }, null)
  const ws = weekStartOf(S)
  const wk = day ? weekKey(day, ws) : null
  return {
    first: others.length === 0,
    records: (w.prs || []).length,
    gapDays: lastDay && day ? Math.round((dayMs(day) - dayMs(lastDay)) / DAY) : 0,
    weekFirst: !!wk && !others.some(x => { const d = workoutDay(x); return d && weekKey(d, ws) === wk }),
    streak: Number(streak) || 0,
    volPct: Number.isFinite(volPct) ? volPct : null,
    minutes: Math.round(workoutDuration(w) / 60000) || 0,
    sets: workSetsDone(w) || 0,
  }
}

/** The one thing most worth saying about a finished workout. */
export function finishContext(f) {
  if (!f) return 'done'
  if (f.first) return 'first'
  if (f.records > 0) return 'record'
  if (f.gapDays >= 14) return 'comeback'
  if (f.volPct != null && f.volPct >= 5) return 'more'
  if (f.minutes >= 75 || f.sets >= 25) return 'hard'
  if (f.weekFirst && f.streak >= 2) return 'streak'
  if (f.weekFirst) return 'weekFirst'
  return 'done'
}

// mulberry32: a small seeded generator, so a seed always picks the same line.
const rng = seed => {
  let a = (Math.floor(seed * 4294967296) ^ 0x9e3779b9) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A line for `ctx`: { id: 'record.3', text }. `recent` ids are skipped while any other is left;
 * `seed` (0 to 1) makes the pick repeatable. An unknown context speaks as 'done'.
 */
export function pickLine(ctx, { seed = Math.random(), recent = [] } = {}) {
  const key = Object.hasOwn(LINES, ctx) ? ctx : 'done'
  const all = LINES[key].map((fn, i) => key + '.' + i)
  const fresh = all.filter(id => !recent.includes(id))
  const pool = fresh.length ? fresh : all
  const id = pool[Math.floor(rng(seed)() * pool.length) % pool.length]
  return { id, text: LINES[key][Number(id.split('.')[1])]() }
}

// The last few lines shown on this device, so the same words do not come back every time.
const KEY = 'og_encourage_recent'
export const RECENT_MAX = 8
export function recentLines() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [] } catch (e) { return [] }
}
export function rememberLine(id) {
  try { localStorage.setItem(KEY, JSON.stringify([id, ...recentLines().filter(x => x !== id)].slice(0, RECENT_MAX))) } catch (e) { /* not remembered */ }
}

/** A line for `ctx` with the profile's switch, the device's recent lines and remembering it; null when off. */
export function lineFor(S, ctx, seed) {
  if (!encourageOn(S)) return null
  const line = pickLine(ctx, { seed: seed ?? Math.random(), recent: recentLines() })
  rememberLine(line.id)
  return line
}
