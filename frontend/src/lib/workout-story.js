// One workout as recap cards (1.5): after Finish, and from a past workout's detail. The same story
// player as Your year and Your month (components/Wrapped.jsx), the same card shape and canvas
// (lib/wrapped-cards.js), so every card shares as the picture it shows. No photo and no exercise
// media ever go on a card (licence, NOTICE.md): numbers, names, the body map and words.
//   1 the headline: name, date, duration, volume, sets
//   2 records, with the medal (only when there were any)
//   3 the muscles worked, on the body map
//   4 the best set of the top lifts
//   5 the streak, or the week so far
//   6 a line to take away (lib/encourage.js)
import { shareCardModel } from './share-card.js'
import { loadOfWorkouts, levelsOf, rankOf, MUSCLE_NAME } from './muscles.ts'
import { EXIDX } from './exercises.ts'
import { exerciseNameText, fmtDate, fmtNum, weekKey, weekStartOf } from './format.ts'
import { workoutDay } from './history.ts'
import { t, tn, tnf } from './i18n-core.ts'
import { pickLine, finishFacts, finishContext } from './encourage.js'

const nameOf = e => (EXIDX[e.id] ? exerciseNameText(EXIDX[e.id]) : (e.n || String(e.id)))

/**
 * The cards. `S` the profile, `w` the workout, `streak` weeks in a row (lib/streak.ts), `volPct`
 * against last time when known, `line` a { text } to end on (else one is picked with `seed`),
 * `encourage` false leaves the line card out.
 */
export function workoutStoryCards(S, w, { streak = 0, volPct = null, line = null, seed = 0.5, recent = [], encourage = true } = {}) {
  if (!w) return []
  const unit = S?.unit || 'kg'
  const m = shareCardModel(w, { unit, nameOf, state: S, streak })
  const stat = id => m.stats.find(x => x.id === id)
  const day = workoutDay(w)
  const date = day ? fmtDate(day, true, true) : ''
  const cards = []

  cards.push({
    id: 'intro', kicker: date || t('Workout complete'), big: w.name || t('Workout complete'), bigKind: 'text', title: '', lines: [],
    tiles: [stat('duration'), stat('volume'), stat('sets')].filter(Boolean).map(s => ({ label: s.label, value: s.value })),
  })

  const recs = m.lifts.filter(l => l.pr)
  if (recs.length) {
    cards.push({ id: 'records', kicker: t('Records'), big: fmtNum(recs.length), num: recs.length, bigKind: 'number', medal: true,
      title: recs.length === 1 ? t('New personal record') : t('New personal records'), lines: recs.slice(0, 4).map(l => (l.best ? `${l.name} · ${l.best}` : l.name)) })
  }

  const load = loadOfWorkouts([w])
  const worked = rankOf(load).worked
  if (worked.length) {
    cards.push({ id: 'muscles', kicker: t('What you just trained'), big: t(MUSCLE_NAME[worked[0]] || worked[0]), bigKind: 'text', title: '',
      lines: worked.length > 1 ? [worked.slice(1, 4).map(id => t(MUSCLE_NAME[id] || id)).join(' · ')] : [], map: levelsOf(load), load })
  }

  const best = m.lifts.filter(l => l.best)
  if (best.length) {
    const [top, ...rest] = best
    cards.push({ id: 'lifts', kicker: t('Best sets'), big: top.best, bigKind: 'text', title: top.name,
      lines: rest.slice(0, 3).map(l => `${l.name} · ${l.best}`) })
  }

  if (streak > 0) {
    cards.push({ id: 'streak', kicker: t('Consistency'), big: fmtNum(streak), num: streak, bigKind: 'number', title: tn('week in a row', 'weeks in a row', streak), lines: [weekLine(S, w)].filter(Boolean) })
  } else {
    const l = weekLine(S, w)
    if (l) cards.push({ id: 'streak', kicker: t('Consistency'), big: '', bigKind: 'none', title: l, lines: [] })
  }

  if (encourage) {
    const facts = finishFacts(S, w, { streak, volPct })
    const said = line || pickLine(finishContext(facts), { seed, recent })
    cards.push({ id: 'words', kicker: t('One more thing'), big: said.text, bigKind: 'text', title: '', lines: [], lineId: said.id })
  }
  return cards
}

/** "This week: 3 workouts", counting this one. */
function weekLine(S, w) {
  const day = workoutDay(w)
  if (!day) return null
  const ws = weekStartOf(S)
  const wk = weekKey(day, ws)
  const all = [...(S?.workouts || []).filter(x => x && x !== w && (w.id == null || x.id !== w.id)), w]
  const n = all.filter(x => { const d = workoutDay(x); return d && weekKey(d, ws) === wk }).length
  return t('This week: {0}', tnf('{0} workout', '{0} workouts', n, fmtNum(n)))
}
