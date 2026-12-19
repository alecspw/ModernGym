// The day sheet of the calendar (sheets.jsx dayOverrideSheet). Its own chunk (lib/lazy-sheets.js).
import { useRef } from 'react'
import { useStore } from './store/useStore.js'
import NoteText from './components/NoteText.jsx'
import { fmtDate, todayISO, exCount } from './lib/format.ts'
import { effectiveRoutineIds, dayOverridden } from './lib/history.ts'
import { t } from './lib/i18n.js'
import Icon from './components/Icon.jsx'
import { Button } from './components/ui.jsx'
import { glyphOf } from './lib/glyphs.js'
import { tappable } from './lib/use-sheet-keyboard.js'
import { deriveSessionName } from './lib/session-merge.js'
import { dayPicks, setDayPick } from './lib/day-pick.ts'
import { workoutsOn } from './lib/backfill.js'
import { recoveryOn } from './lib/recovery-sessions.js'
import { recoverySheet, RecoveryRow } from './components/RecoverySheet.jsx'
import { activitiesOn } from './lib/activities.js'
import { activitySheet, ActivityRow } from './components/ActivitySheet.jsx'
import { queueRemaining } from './lib/queue.ts'
import { DAY_NOTE_LABEL, DAY_NOTE_ICON, dayNoteOf, canNoteDay } from './lib/day-notes.js'
import { toast, dayNoteSheet, DayAssign, logPastWorkoutSheet } from './sheets.jsx'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)

export default function DayOverride({ iso, close }) {
  const st = useStore(s => s.S)
  const hasOvr = st.dayPlan[iso] !== undefined
  // A fulfilled pin (a coach session pinned here and since done) reads as no override, as it does
  // everywhere else — the row to clear the leftover entry stays.
  const changed = dayOverridden(st, iso, todayISO())
  // The plan the day would have without its override — the weekday's routines, and in a coach
  // week the queue's session for the day in front of them, same as the Home row shows.
  const { [iso]: _ovr, ...noOvr } = st.dayPlan
  const weeklyIds = effectiveRoutineIds({ ...st, dayPlan: noOvr }, iso)
  const weeklyNames = weeklyIds.map(id => st.routines.find(r => r.id === id)?.name).filter(Boolean)
  // The check marks show everything planned for the day, and a tap toggles one, as on a weekday
  // (DayAssign): a date can hold several routines (lib/day-pick.ts keeps the first in dayPlan for
  // older apps, the whole list beside it). Untick them all and the day rests; land back on the
  // weekly plan and the override goes.
  const effIds = effectiveRoutineIds(st, iso)
  const touched = useRef(false)
  // A planned day in the past with nothing logged was missed — or trained and never logged,
  // like a run you forgot to start the app for (#284). Logging it opens "Log a past workout" on
  // that date with the day's routines picked, where the time and the duration can still change.
  const missed = iso < todayISO() && effIds.length > 0 && !workoutsOn(st, iso).length
  const logIt = () => { close(); logPastWorkoutSheet({ iso, routineIds: effIds }) }
  // Any other past day (a rest day, a day already logged, a day with nothing planned) still
  // offers the same sheet on that date, freestyle by default: a second session, or one trained
  // off-plan and never started in the app. The missed day keeps its own button above.
  const pastRow = iso < todayISO() && !missed
  // A note on a day off (#261, lib/day-notes.js): offered on today and past days with nothing
  // logged, kept in view on any day that already has one. Quiet on purpose: a row, not a button.
  const note = dayNoteOf(st, iso)
  const recs = recoveryOn(st, iso)
  const acts = activitiesOn(st, iso)
  const canNote = !!note || (canNoteDay(iso) && !workoutsOn(st, iso).length)
  // The coach week's sessions still to do come first, in slot order: picking one here pins it
  // to this day — the same per-date override, read back by queueNext (lib/queue.js). A session
  // already pinned to another day says so in place of its exercise count. Done sessions and
  // your own routines follow in the plain list.
  const remaining = queueRemaining(st)
  // Your own rotation's pass (its rotationId matches the saved rotation) is your loop, not a coach's week.
  const ownLoop = !!st.queue && !!st.rotation && st.queue.rotationId === st.rotation.id
  const coach = remaining.map(id => st.routines.find(r => r.id === id)).filter(Boolean)
  // Active pins straight from the plan (earliest day per session, today or later) — not the
  // row's 'pinned' items, which leave out the session pinned to today itself.
  const pinnedOn = dayPicks(st).flatMap(([d, ids]) => ids.map(id => [d, id])).filter(([d, id]) => d >= todayISO() && remaining.includes(id)).sort()
    .reduce((m, [d, id]) => (m[id] ? m : { ...m, [id]: d }), {})
  const set = v => {
    update(s => setDayPick(s, iso, v === 'rest' ? 'rest' : null))
    close()
    toast(v === '' ? t('Back to weekly plan') : t('{0} set to rest', fmtDate(iso)))
  }
  const toggle = id => {
    const next = effIds.includes(id) ? effIds.filter(x => x !== id) : [...effIds, id]
    update(s => setDayPick(s, iso, !next.length ? 'rest' : next.join('\n') === weeklyIds.join('\n') ? null : next))
    touched.current = true
  }
  const done = () => {
    close()
    if (!touched.current) return
    const now = S()
    const ids = effectiveRoutineIds(now, iso)
    const names = ids.map(id => now.routines.find(r => r.id === id)?.name).filter(Boolean)
    toast(!dayOverridden(now, iso) ? t('Back to weekly plan') : !names.length ? t('{0} set to rest', fmtDate(iso)) : t('{0} planned for {1}', deriveSessionName(names), fmtDate(iso)))
  }
  const row = r => <div key={r.id} className="item" aria-pressed={effIds.includes(r.id)} {...tappable(() => toggle(r.id))}>
    <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
    <div className="grow"><div className="tt">{r.name}</div><div className="ss">{pinnedOn[r.id] && pinnedOn[r.id] !== iso ? fmtDate(pinnedOn[r.id], true) : exCount(r.ex.length)}</div></div>
    {effIds.includes(r.id) && <Icon name="check" className="accent" />}</div>
  return <>
    <h3>{fmtDate(iso, true)}</h3>
    {/* A rotation has no weekly plan: the day reads the loop's next routine (QA 1.4.7 #8). */}
    <div className="muted small" style={{ marginBottom: 12 }}>{ownLoop
      ? t('Rotation') + (coach.length ? ' · ' + t('Next: {0}', coach[0].name) : '')
      : <>{t('Weekly plan:')} {weeklyNames.length ? deriveSessionName(weeklyNames) : t('Rest')}</>}{changed && <span style={{ color: 'var(--orange-ink)' }}> · {t('changed for this day')}</span>}<br />{t('Sick, missed a day or want a different session? Pick what to train instead.')}</div>
    {missed && <div style={{ marginBottom: 14 }}><Button variant="primary" icon="checkCircle" onClick={logIt}>{t('Log this workout')}</Button></div>}
    {pastRow && <div className="day-note" style={{ marginBottom: 14 }}>
      <div className="item day-past-row" {...tappable(() => { close(); logPastWorkoutSheet({ iso }) })}>
        <span className="lrow-i" style={{ background: 'var(--surface-3)' }} aria-hidden="true"><Icon name="dumbbell" /></span>
        <div className="grow"><div className="tt">{t('Log a past workout')}</div><div className="ss">{t('Trained that day and never hit start?')}</div></div>
        <Icon name="plus" className="chev" />
      </div>
    </div>}
    {canNote && <div className="day-note" style={{ marginBottom: 14 }}>
      <div className="item day-note-row" {...tappable(() => dayNoteSheet(iso))}>
        <span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name={note?.tag ? DAY_NOTE_ICON[note.tag] : 'note'} /></span>
        <div className="grow">{note
          ? <><div className="tt">{note.tag ? t(DAY_NOTE_LABEL[note.tag]) : t('Day note')}</div>{note.text && <div className="ss" style={{ whiteSpace: 'pre-wrap' }}><NoteText links={false} text={note.text} /></div>}</>
          : <div className="tt">{t('Add a note for this day')}</div>}</div>
        <Icon name={note ? 'pencil' : 'plus'} className="chev" />
      </div>
    </div>}
    {/* Activities on this day (lib/activities.js): a run, a match. Logged by hand here too. */}
    {(acts.length > 0 || iso <= todayISO()) && <div className="day-note day-recov" style={{ marginBottom: 14 }}>
      {acts.map(a => <ActivityRow key={a.id} a={a} showDate={false} />)}
      {iso <= todayISO() && <div className="item act-row" {...tappable(() => { close(); activitySheet({ day: iso }) })}>
        <span className="lrow-i act-i" aria-hidden="true"><Icon name="figureRun" /></span>
        <div className="grow"><div className="tt">{t('Log an activity')}</div><div className="ss">{t('A run, a ride, a match')}</div></div>
        <Icon name="plus" className="chev" />
      </div>}
    </div>}
    {/* Recovery sessions on this day (lib/recovery-sessions.js), and a way to log one on a past day or today. */}
    {(recs.length > 0 || iso <= todayISO()) && <div className="day-note day-recov" style={{ marginBottom: 14 }}>
      {recs.map(r => <RecoveryRow key={r.id} r={r} showDate={false} />)}
      {iso <= todayISO() && <div className="item rec-row" {...tappable(() => { close(); recoverySheet({ day: iso }) })}>
        <span className="lrow-i rec-i" aria-hidden="true"><Icon name="sparkles" /></span>
        <div className="grow"><div className="tt">{t('Log recovery')}</div><div className="ss">{t('Sauna, ice bath, massage, mobility')}</div></div>
        <Icon name="plus" className="chev" />
      </div>}
    </div>}
    {coach.length > 0 && <>
      <h4 className="sec" style={{ marginTop: 0 }}>{ownLoop ? t('Your loop') : t('Coach week')}</h4>
      <div className="list" style={{ marginBottom: 8 }}>{coach.map(row)}</div>
    </>}
    {/* The routines outside the loop (or the coach's week) under a heading of their own, not as
        if they were part of it. */}
    {coach.length > 0 && st.routines.some(r => !remaining.includes(r.id)) && <h4 className="sec day-other-h">{t('Other routines')}</h4>}
    <div className="list">
      {st.routines.filter(r => !remaining.includes(r.id)).map(row)}
      <div className="item" {...tappable(() => set('rest'))}><span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name="moon" /></span><div className="grow"><div className="tt">{t('Rest / skip this day')}</div></div>{effIds.length === 0 && <Icon name="check" className="accent" />}</div>
      {hasOvr && <div className="item" {...tappable(() => set(''))}><span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name="reset" /></span><div className="grow"><div className="tt">{t('Back to weekly plan')}</div></div></div>}
    </div>
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={done}>{t('Done')}</Button>
  </>
}
