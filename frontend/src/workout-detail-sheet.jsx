// A finished workout's detail sheet (sheets.jsx workoutDetailSheet). Its own chunk (lib/lazy-sheets.js).
import { CircuitResults } from './components/CircuitCard.jsx'
import { Fragment, useEffect, useRef, useState } from 'react'
import NoteText from './components/NoteText.jsx'
import NoteField from './components/NoteField.jsx'
import { useStore } from './store/useStore.js'
import WorkoutExtras from './components/WorkoutExtras.jsx'
import { exUnitOf, exUnitTag, viewEntry } from './lib/ex-unit.js'
import { EXIDX, isAssisted } from './lib/exercises.ts'
import { workoutGymLabel } from './lib/gym-inventory.ts'
import { workoutKcal } from './lib/active-energy.js'
import { fmtDate, fmtNum, exerciseNameText, fmtVol, fmtWeight, fmtDur, durPart } from './lib/format.ts'
import { workoutVolume, bandCountOf, sessionVolume, countsWarmups, sessionSections, setLabel, NOTE_MAX } from './lib/history.ts'
import { t, exerciseNameFor, exerciseNameClass } from './lib/i18n.js'
import { nameIn, said } from './lib/a11y-name.js'
import { nav, closeThenNav } from './lib/nav.js'
import { Thumb } from './components/Media.jsx'
import WorkoutMediaSection from './components/WorkoutMedia.jsx'
import Icon from './components/Icon.jsx'
import { bandsOf } from './lib/bands.js'
import { Button } from './components/ui.jsx'
import { glyphOf } from './lib/glyphs.js'
import { warmPrint, withPrint } from './lib/report-print-lazy.js'
import { formulaOf } from './lib/onerm.ts'
import { setTrendOn, setTrendsFor, lastTimeBefore, trendGlyph, trendLabel } from './lib/set-trend.js'
import { setNoteOf } from './lib/set-notes.js'
import { setTagOf, setTagName } from './lib/set-tags.js'
import { entryDbLoad } from './lib/dumbbells.ts'
import { MOBILE } from './lib/mobile.js'
import { speedUnitOf } from './lib/speed.js'
import { savedEntryRecords, liveRecordsOn } from './lib/set-records.js'
import { RecordBadge } from './components/SetRecord.jsx'
import { isWarmupRow, hasCompletedWork, isSideSet } from './lib/workout-model.ts'
import { entryTimes } from './lib/exercise-time.js'
import { saveSessionAsRoutine, routineFromSession } from './lib/session-routines.js'
import { shareRoutineSheet } from './components/RoutineShare.jsx'
import { useSheetKeyboard, tappable } from './lib/use-sheet-keyboard.js'
import { workoutFit, fitFileName } from './lib/fit-export.js'
import { sameWorkout } from './lib/workout-date.ts'
import { editCompletedSession } from './lib/session-edit.js'
import { stampWorkout } from './lib/sync-merge.ts'
import { withUndo, takeOut, restoreKept } from './lib/undo.js'
import { hrLabel } from './lib/heart-rate.js'
import HrChart from './components/HrChart.jsx'
import { velLabel } from './lib/bar-speed.js'
import { workoutText } from './lib/workout-text.js'
import { copyText } from './lib/clipboard.js'
import { openWorkoutStory } from './lib/wrapped-ui.js'
import { isOn } from './lib/modules.js'
import { useUI } from './store/useUI.js'
import { toast, menuSheet, confirmSheet, exerciseDetailSheet, exerciseHistorySheet, workoutDateSheet, workoutDurationSheet, ShareWorkout, shareWorkoutSheet, saveFitFile, repeatWorkout, stepsOf, AutoEndedNote } from './sheets.jsx'

const update = (...a) => useStore.getState().update(...a)

export default function WorkoutDetail({ w, close, again }) {
  useEffect(() => { warmPrint() }, [])
  const noteRef = useRef(null)
  const onNoteFocus = useSheetKeyboard(noteRef)
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  // The session note is editable here rather than only at the finish sheet: what you want to
  // record about a session is often clearer once you have looked at what you actually did.
  const [note, setNote] = useState(w.note || '')
  // A note written here is an edit of the saved workout, stamped for the sync to keep it over an
  // older copy of the same workout (stampWorkout) — and only when it changed, since a stamp
  // outranks what another device wrote since.
  const saveNote = () => update(s => {
    const rec = s.workouts.find(x => sameWorkout(x, w))
    if (!rec) return
    const text = note.trim().slice(0, NOTE_MAX)
    if (text === (rec.note || '')) return
    if (text) rec.note = text; else delete rec.note
    stampWorkout(rec)
  })
  // onBlur alone loses the note: Escape, the Android back gesture and swipe-to-dismiss all
  // close the sheet without ever moving focus out of the textarea. Flush on unmount too. The
  // ref is what makes that work — a cleanup closes over the note from its own render, which
  // is the empty string this started with.
  const latest = useRef(note)
  latest.current = note
  const initial = useRef(w.note || '')
  useEffect(() => () => {
    const text = latest.current.trim().slice(0, NOTE_MAX)
    if (text === initial.current) return
    update(s => {
      const rec = s.workouts.find(x => sameWorkout(x, w))
      if (!rec || text === (rec.note || '')) return   // deleted from this very sheet, or already saved
      if (text) rec.note = text; else delete rec.note
      stampWorkout(rec)
    })
  }, [])
  const nameOf = e => (EXIDX[e.id] ? exerciseNameFor(EXIDX[e.id]) : (e.n || e.id))
  // How long each exercise took, from its ticks (lib/exercise-time.js); none for imported history.
  const times = entryTimes(w)
  // Tapping an exercise opens its history (Discord 'Improvement ideas'): from one session to the
  // curve it sits on, which is the question a past workout raises most often.
  // Each set as logged, with its arrow against the same set last time (#907, lib/set-trend.js):
  // last time as the log stood before this workout, so an old one is never held against a later.
  const trendsOn = setTrendOn(st)
  // A per-side hold is one row per side: it says which, as a per-side lift does ("L 15×8 · R 15×7").
  const sideOfHold = s => ((s.side === 'L' || s.side === 'R') && Number(s.sec) > 0 && !(Number(s.r) > 0) && !isSideSet(s) ? s.side : '')
  const detailSets = e => {
    const ve = viewEntry(st, e)
    const last = trendsOn ? lastTimeBefore(st, w, e) : null
    const trends = last ? setTrendsFor(ve, viewEntry(st, { ...last, id: e.id }), { formula: formulaOf(st), unit: exUnitOf(st, e.id), bands: bandsOf(st) }) : []
    // The same trophies the sets earned live (lib/set-records.js), against the workouts before this one.
    const recs = liveRecordsOn(st) ? savedEntryRecords(st, w, e, { as: entryDbLoad(e), formula: formulaOf(st) }) : []
    const unit = exUnitOf(st, e.id)
    const shown = ve.sets.map((s, j) => [s, j]).filter(([s]) => hasCompletedWork(s))
    if (!shown.length) return t('no sets')
    return shown.map(([s, j], k) => <Fragment key={j}>
      {k > 0 && '  ·  '}
      <span className="wd-set">{(sideOfHold(s) ? t(sideOfHold(s)) + ' ' : '') + setLabel(e.id, s, e.target, speedUnitOf(st)) + hrLabel(s) + velLabel(s)}{trends[j] && <span className={'settrend inline ' + (trends[j].dir > 0 ? 'up' : trends[j].dir < 0 ? 'down' : 'same')} role="img" aria-label={trendLabel(trends[j], unit)} title={trendLabel(trends[j], unit)}>{trendGlyph(trends[j])}</span>}{recs[j]?.length > 0 && <RecordBadge kinds={recs[j]} assisted={isAssisted(e.id)} />}{setNoteOf(s) && <Icon name="note" className="setnote-mark" role="img" aria-hidden="false" aria-label={t('Note: {0}', setNoteOf(s))} />}{setTagOf(s) && <span className="settag" role="img" style={{ '--tag': setTagOf(s).color }} aria-label={t('Colour tag: {0}', setTagName(setTagOf(s).id))}>{setTagOf(s).shape}</span>}</span>
    </Fragment>)
  }
  // Every set's note of an entry, numbered the way the workout numbers its rows (warm-ups apart).
  const setNotesOf = e => (e.sets || []).map((s, i) => ({ i, s })).filter(x => setNoteOf(x.s) && hasCompletedWork(x.s)).map(({ i, s }) => {
    const warm = isWarmupRow(s)
    const n = e.sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
    return { i, label: warm ? t('Warm-up') + ' ' + n : t('Set {0}', s.side ? Math.ceil(n / 2) : n), note: setNoteOf(s) }
  })
  const entryRow = (e, i) => {
    const ex = EXIDX[e.id]
    // The row is not a button (card dismiss pass): the text opens the history, stretched over the row
    // (.tap-main), and the picture is its own button above it for the exercise's details.
    return <div key={i} className="row wd-ex tap-host" style={{ alignItems: 'flex-start' }}>
      {ex && <button type="button" className="wd-thumb" aria-label={nameIn(exerciseNameText(ex), t('Details'))} aria-haspopup="dialog" onClick={() => exerciseDetailSheet(ex)}><Thumb ex={ex} /></button>}
      <button type="button" className="grow item-open tap-main" aria-haspopup="dialog" onClick={() => exerciseHistorySheet(e.id)}><span className={`tt ${exerciseNameClass(ex)}`} style={{ fontWeight: 600 }}>{nameOf(e)} {w.prs && w.prs.includes(e.id) && <span className="pr"><Icon name="trophy" />PR</span>}</span>
        {/* An exercise in a unit of its own (#657) reads in it, and says which. */}
        <span className="ss">{detailSets(e)}{exUnitTag(st, e.id)}</span>
        {times[i] > 0 && <span className="small dim" style={{ marginTop: 3 }}>
          <Icon name="timer" style={{ fontSize: 'var(--fs-caption)', marginInlineEnd: 4, verticalAlign: '-1px' }} />{fmtDur(Math.max(times[i], 60000))}
        </span>}
        {e.note && <span className="small dim" style={{ marginTop: 3 }}>
          {e.notePin && <Icon name="pin" style={{ fontSize: 'var(--fs-caption)', marginInlineEnd: 4, verticalAlign: '-1px', color: 'var(--gold-ink)' }} />}<NoteText inline text={e.note} />
        </span>}
        {/* Each set's own note (lib/set-notes.js), under the sets: "Set 2: grip slipped". */}
        {setNotesOf(e).map(n => <span key={n.i} className="small dim setnote-hist"><Icon name="note" /><span>{n.label}: <NoteText inline text={n.note} /></span></span>)}</button>
      <Icon name="chevronRight" className="chev" style={{ alignSelf: 'center' }} />
    </div>
  }
  // Exercises done as a superset stay together under a "Superset" label and one bar, the way the
  // routine editor shows them (Discord: "supersets aren't shown at all"). Adjacent entries with
  // the same tag, as in the workout itself; a workout finished before the tag was kept has none.
  const entryRows = units => units.map(unit => {
    if (unit.length < 2) return entryRow(w.entries[unit[0]], unit[0])
    return <div key={'ss' + unit[0]} className="wd-ss">
      <div className="ss-label"><Icon name="link" />{t('Superset')}</div>
      {unit.map(i => entryRow(w.entries[i], i))}
    </div>
  })
  // Copied with the note as it stands in the box, which may not be saved yet.
  const copyAsText = async () => {
    const rec = { ...(st.workouts.find(x => sameWorkout(x, w)) || w), note: note.trim() }
    toast(await copyText(workoutText(rec, { unit: st.unit, nameOf, speedUnit: speedUnitOf(st), warmups: countsWarmups(st), state: st })) ? t('Copied') : t('Could not copy'))
  }
  // A Garmin .fit activity (#447) of the saved record, for Garmin Connect's Import Data.
  const exportFit = () => {
    const rec = st.workouts.find(x => sameWorkout(x, w)) || w
    let bytes
    try { bytes = workoutFit(rec, { unit: st.unit, version: __APP_VERSION__ }) }
    catch (e) { toast(t('Could not create the file')); return }
    saveFitFile(new Blob([bytes], { type: 'application/vnd.ant.fit' }), fitFileName(rec))
  }
  const saveAsPdf = () => {
    saveNote()
    const rec = { ...(st.workouts.find(x => sameWorkout(x, w)) || w), note: note.trim() }
    withPrint(m => m.printWorkout(st, rec, { owner: useStore.getState().user?.name || '' }))
  }
  const shareAsImage = () => shareWorkoutSheet(st.workouts.find(x => sameWorkout(x, w)) || w)
  // A combined session's entries carry a `rid`; group them into per-routine sections in merge
  // order, with each section's supersets paired inside it (sessionSections, which "Copy as text"
  // reads the workout through too). A legacy single-routine workout (one routineIds, or no rid
  // anywhere) renders flat.
  // The note lives in a textarea that only writes on blur, and moving the workout re-keys a
  // legacy record — so whatever leaves this sheet flushes it first and stops the unmount hook
  // writing it a second time.
  const flushNote = () => {
    saveNote()
    initial.current = latest.current.trim().slice(0, NOTE_MAX)
  }
  const saveAsRoutine = () => confirmSheet({
    title: t('Save as routine?'),
    message: t('Create an independent routine from these exercise targets. Your workout history is kept.'),
    confirmText: t('Save'),
    onConfirm: () => {
      let id
      try { update(s => { id = saveSessionAsRoutine(s, w, w.name) }) }
      catch (e) { toast(t(e.message)); return }
      close()
      nav('/plan/r/' + id)
    }
  })
  // "Do the workout I just did": the session as a routine (the one Save as routine makes, never
  // saved here) behind a link (components/RoutineShare.jsx).
  const shareWithFriend = () => {
    let routine
    try { routine = routineFromSession(w, w.name, st.routines) } catch { toast(t('Nothing to share in this one.')); return }
    shareRoutineSheet(routine)
  }
  // Matched the way the edits above are, not by id: a workout from before ids has none, and
  // filtering on `x.id !== undefined` took every other one of them with it.
  // An Undo, not a confirm: the record comes back at its old place with its media references (the
  // files are only swept once nothing refers to them), and the removal's stamp is overtaken by the
  // add-back, so other devices keep it too.
  const deleteWorkout = () => {
    withUndo(t('Workout deleted'),
      () => { let kept; update(s => { kept = takeOut(s.workouts, x => sameWorkout(x, w)) }); return kept.length ? kept : false },
      kept => update(s => { restoreKept(s.workouts, kept, sameWorkout) }))
    close()
  }
  // The once-in-a-while things, in one menu over this sheet: when it happened, keeping it as a
  // routine, getting it out of the app (on paper: the browser's print dialog or the phone's
  // print sheet; .fit for Garmin Connect), and Delete on its own at the end.
  const openOptions = () => {
    flushNote()
    menuSheet({
      title: w.name,
      sections: [
        { items: [
          { icon: 'calendar', label: t('Change date & time'), onClick: () => workoutDateSheet(w, close) },
          { icon: 'stopwatch', label: t('Change duration'), onClick: () => workoutDurationSheet(w, close) },
          { icon: 'plus', label: t('Save as routine'), onClick: saveAsRoutine },
        ] },
        { title: t('Share'), items: [
          { icon: 'person', label: t('Share with a friend'), sub: t('As a routine they can do too'), onClick: shareWithFriend },
          // A picture of the workout is a way to share it like the others, not Motivation's
          // (Discord): it stays with the module off, only its streak line goes (ShareWorkout).
          { icon: 'share', label: t('Share as image'), onClick: shareAsImage },
          // The recap cards (1.5, lib/workout-story.js), the stories the finish summary opens.
          ...(isOn(st, 'motivation') && w.id != null ? [{ icon: 'sparkles', label: t('Recap cards'), onClick: () => { flushNote(); useUI.getState().closeAll(); openWorkoutStory(w.id) } }] : []),
          { icon: 'copy', label: t('Copy as text'), onClick: copyAsText },
          { icon: 'note', label: t('Save as PDF'), onClick: saveAsPdf },
          { icon: 'download', label: t('Export as .fit file'), onClick: exportFit },
        ] },
        { items: [
          { icon: 'trash', label: t('Delete workout'), danger: true, onClick: deleteWorkout },
        ] },
      ],
    })
  }
  const groups = sessionSections(w.entries)
  const grouped = groups.length > 1 || (groups[0] && groups[0].rid && (w.routineIds || []).length > 1)
  const kcal = workoutKcal(st, w)
  return <>
    <h3>{w.name}</h3>
    {/* The estimated active energy (lib/active-energy.js, #1368): the number Apple Health and Health
        Connect get, marked as an estimate with ≈ since no watch measured it. The body weight it used
        follows in brackets unless it is the workout's own, which the line already shows. */}
    <div className="muted small" style={{ marginBottom: 12 }}>{[fmtDate(w.d, true), ...(workoutGymLabel(st, w) ? [workoutGymLabel(st, w)] : []), ...durPart(w.end - w.start), fmtVol(sessionVolume(w, st), st.unit), ...(w.bw ? [fmtWeight(w.bw, st.unit)] : []), ...(kcal ? [kcal.fromWorkout ? t('≈ {0} kcal', fmtNum(kcal.kcal)) : t('≈ {0} kcal ({1})', fmtNum(kcal.kcal), fmtWeight(kcal.weight, st.unit))] : [])].join(' · ')}</div>
    {/* Ended by itself (lib/forgotten-workout.js): said so, with Reopen for 24 hours. */}
    <AutoEndedNote w={w} close={close} />
    {/* Circuits, AMRAPs, EMOMs and intervals: the score and the round times (lib/circuit.js). */}
    <CircuitResults w={w} />
    {MOBILE && stepsOf(w) > 0 && <div className="small muted" style={{ marginBottom: 8 }} data-fin-steps>{t('Steps')}: {fmtNum(stepsOf(w))}</div>}
    <WorkoutExtras w={w} st={st} />
    <HrChart w={w} />
    {grouped ? groups.map(g => {
      const r = g.rid ? st.routines.find(x => x.id === g.rid) : null
      const items = g.items.map(i => w.entries[i])
      const setN = items.reduce((n, e) => n + e.sets.filter(s => s.done && !isWarmupRow(s)).length, 0)
      const vol = workoutVolume({ entries: items }, { warmups: countsWarmups(st), bands: bandCountOf(st) })
      return <div key={g.rid || '__none'}>
        <div className="row between" style={{ margin: '2px 0 8px', paddingBottom: 6, borderBottom: '1px solid var(--sep)' }}>
          <div className="row" style={{ gap: 7, fontWeight: 600 }}>
            {r && <Icon name={glyphOf(r.emoji)} />}{r ? r.name : t('Freestyle')}
          </div>
          <div className="small dim">{t('{0} sets', setN)} · {fmtVol(vol, st.unit)}</div>
        </div>
        {entryRows(g.units)}
      </div>
    }) : entryRows(groups[0]?.units || [])}
    {/* Progress photos and form-check videos: added and removed right here, on the saved record. */}
    <WorkoutMediaSection w={w} />
    <div className="small muted" style={{ margin: '4px 0 6px' }}>{t('Session note')}</div>
    <NoteField ref={noteRef} rows={2} maxLength={NOTE_MAX} value={note} data-tour="wd-note"
      placeholder={t('How the session went as a whole.')}
      onFocus={onNoteFocus} onChange={e => setNote(e.target.value)} onBlur={saveNote} />
    <div style={{ height: 14 }} />
    {st.active && <p className="small muted">{t('Finish the current workout first.')}</p>}
    {/* Opened from Home's today row once today is done (Discord): the routine again, as a second
        session, the way a tap on that row used to start it straight away. */}
    {again && !st.active && <><Button icon="play" onClick={() => { flushNote(); close(); again() }}>{t('Start another session')}</Button>
      <div style={{ height: 8 }} /></>}
    {/* The editor starts from the record as it is, so a note typed here goes in first — the same
        flush the date row does, and the unmount hook then has nothing left to write over it. */}
    <Button icon="pencil" data-tour="wd-edit" disabled={!!st.active} onClick={() => {
      flushNote()
      try { update(state => { editCompletedSession(state, w) }); closeThenNav(close, '/workout') }
      catch (error) { toast(t(error.message)) }
    }}>{t('Edit workout')}</Button>
    <div style={{ height: 8 }} />
    {/* The same exercises again, today, as a new session (#58): the rows read what was logged
        in this workout. The record itself stays as it is. */}
    <Button icon="reset" disabled={!!st.active} onClick={() => {
      flushNote()
      repeatWorkout(w, close)
    }}>{t('Repeat today')}</Button>
    <div style={{ height: 10 }} />
    {/* Everything else a past workout can do, once in a while each, behind one row (v1.4.4): it
        used to be eight more buttons down the sheet. */}
    <div className="list menu-list">
      <div className="item menu-item menu-more" data-tour="wd-options" aria-haspopup="dialog" {...tappable(openOptions)}>
        <span className="lrow-i"><Icon name="more" /></span>
        <div className="grow"><div className="tt">{t('Workout options')}</div>
          <div className="ss">{t('Date, duration, share, export, delete')}</div></div>
        <Icon name="chevronRight" className="menu-chev" />
      </div>
    </div>
  </>
}
