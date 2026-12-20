import { advanceLoops } from './lib/loops.js'
import { useCircuit } from './store/useCircuit.js'
import { cycleLength, weekdayIdsAt, setWeekdayAt } from './lib/week-cycle.js'
import { CircuitResults } from './components/CircuitCard.jsx'
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store/useStore.js'
import NoteText from './components/NoteText.jsx'
import NoteField from './components/NoteField.jsx'
import { lazySheet } from './lib/lazy-sheets.js'
import RepZones from './components/RepZones.jsx'
import WorkoutExtras from './components/WorkoutExtras.jsx'
import SessionFeel from './components/SessionFeel.jsx'
import CountUp from './components/CountUp.jsx'
import { repZones } from './lib/rep-zones.ts'
import { exView, exUnitPin, exUnitOf, withExUnit, profileUnit, storedBar, viewRow, shownWeight } from './lib/ex-unit.js'
import { useUI } from './store/useUI.js'
import { weighInOff } from './lib/weigh-in-check.js'
import { EXIDX, BODYPARTS, isBodyweightEq, allExercises, smOf, exOr, beatsWeight, isCustomEx } from './lib/exercises.ts'
import { exerciseCopy } from './lib/exercise-copy.ts'
import EquipIcon from './components/EquipIcon.jsx'
import { activeProfile, ALL_EQUIPMENT, newProfile, profileEquipment, ACC_V, kitOf, knownKit } from './lib/equipment.js'
import { MACHINE_EQ, profileMachines, machinesOf, machineFields, machinesSummary } from './lib/machine-kinds.js'
import { machinePickerSheet } from './components/MachinePicker.jsx'
import { activeGym, gymsOf, gymLabel, copyInventory, gymHasStack, workoutGymLabel } from './lib/gym-inventory.ts'
import { autoGymHere } from './lib/gym-auto.js'
import { withDayApart } from './lib/day-sessions.js'
import { isoRun, ltrRun } from './lib/bidi.js'
import { fmtDate, fmtClock, fmtNum, fmtPlate, exerciseNameText, fmtVol, fmtWeight, fmtDur, durPart, todayISO, isoOf, uid, exCount, routineCount, setsWorkCount, DAYN, DAYS, weekOrder, weekStartOf, weekKey, weekDayOffset, MONTHS_LONG, fmtAgo, fmtDaysAgo, capFirst } from './lib/format.ts'
import { fmtSec, bestWeightForEntry, effectiveRoutineIds, dayOverridden, workoutDay, workoutVolume, sessionVolume, setsDone, setsDoneActive, setUnitsTotal, lastBW, setLabel, cleanupSg, modeOf, EFFORT, capEffort, stepEffort, isPerSide, workSetsDone, applyIntensifierPlan, NOTE_MAX, fmtMetres } from './lib/history.ts'
import { usesBar, hasBarOverride, isNoBar, barTypeWeight, ownBarDefault, barPicks, withBarDefault, withStandardBars, defaultBarWeight, BAR_TYPES } from './lib/bar.ts'
import { plateSizesFor, isPlateSize, isStandardPlate, withoutPlateSize, DEFAULT_PAIRS, pairsOf, ownsPlates, withPlatePairs, withStandardPlates, withLoadKind, loadKindFor, baseWeightFor } from './lib/plates.ts'
import { toScale, rirOf, EFFORT_PRESETS, effortColor } from './lib/effort.ts'
import { beep, celebrationSound } from './lib/sound.js'
import { haptic } from './lib/haptics.js'
import { Burst } from './components/Streak.jsx'
import { reducedMotion } from './lib/display-prefs.js'
import { previewExercise, setPreviewKit } from './lib/context-preview.js'
import { bestSetFor } from './lib/exercise-history.js'
// Read by the long-press preview's kit (setPreviewKit below), kept here since its sheets moved out.
import { Thumb } from './components/Media.jsx'
import {exLine} from './lib/history.ts'
import {viewTarget} from './lib/ex-unit.js'
import { shareRoutineSheet } from './components/RoutineShare.jsx'
import { groupRoutines } from './lib/routine-folders.js'
import { t, tn, dateLocale, exerciseNameFor, exerciseNameClass } from './lib/i18n.js'
import { nameIn, said } from './lib/a11y-name.js'
import { nav, closeThenNav, navToWorkout } from './lib/nav.js'
import { buildStarterPlan, starterPlanDays, starterPlanOptions, AWAY_PLANS } from './lib/starter.js'
import CustomMediaField from './components/CustomMediaField.jsx'
import WorkoutMediaSection, { workoutMediaCount } from './components/WorkoutMedia.jsx'
import { workoutSetVideos } from './lib/set-videos.js'
import { mediaOf, normalizeMediaRef, cleanUrl, workoutMediaOf, openExternal } from './lib/media-refs.js'
import { syncMedia } from './lib/media-sync.js'
import LineChart from './components/LineChart.jsx'
import Stepper from './components/Stepper.jsx'
import DateField from './components/DateField.jsx'
import { durationSheet, TimeOfDayWheel, clockText } from './components/DurationWheel.jsx'
import { backupSlotConfig } from './lib/routine-backups.js'
import { freeSwapConfig } from './lib/swap-plan.ts'
import { replaceSlotExercise } from './lib/routines.ts'
import KitChips from './components/KitChips.jsx'
import { normalizeAliases } from './lib/exercise-aliases.js'
import { ExerciseAliasesField, ExerciseAliasesLink } from './components/ExerciseAliases.jsx'
import { SG_NAME_MAX } from './lib/superset-meta.js'
import { cleanCircuit, defaultCircuit, RUNWALK, RUNWALK_WARM, applyProgramAdvances, withoutAdvances } from './lib/circuit.js'
import { modeName, MODE_HINT } from './lib/circuit-copy.js'
import SegmentBuilder from './components/SegmentBuilder.jsx'
import { REST_MAX, fmtRest, fmtDuration } from './lib/duration.js'
import { canPause, isPaused, elapsedMs, liveStartAt, firstTickAt, anyTicked, latestStart, setLiveStart, wallSec, wallToMs, wallMax, wallMissing } from './lib/workout-pause.js'
import Icon from './components/Icon.jsx'
import './views/Community.css'
import { bandText } from './lib/bands.js'
import { Button, Slider, Switch, Segmented, SelectRow, Row, TextField, NumberField, MultiSelectRow, Check } from './components/ui.jsx'
import { glyphOf, GLYPH_GROUPS, DEFAULT_GLYPH } from './lib/glyphs.js'
import BodyMap from './components/BodyMap.jsx'
import ExerciseViews from './components/ExerciseViews.jsx'
import { refusalsFor, markUsed } from './lib/session-targets.js'
import { isGymSplit, brandAt, withExGym, currentGymId, cleanBrand, BRAND_MAX } from './lib/gym-split.js'
import { exerciseMuscleSnapshot, loadOfWorkouts, rankOf, MUSCLES, MUSCLE_NAME, muscleWeightsOf, muscleGroupsOf, hasExplicitMuscleMetadata, inMuscleOrder, canonicalMuscle, MUSCLE_MODEL } from './lib/muscles.ts'
import { addWeighIn, editWeighIn, removeWeighIn, restoreWeighIn, readingsOf, readingTime, allReadings, defaultTimeFor, cleanTime, timeOf, dailyModeOf, weighInSource, readingAt, DEFAULT_TIME } from './lib/weigh-ins.js'
// The app importers load on demand (about 100 kB off startup); the sheets below open only after this has run.
export let APPS, HEVY
const loadApps = async () => { APPS = await import('./lib/import-apps.js') }
const loadHevy = async () => { [HEVY, APPS] = await Promise.all([import('./lib/import-hevy.js'), import('./lib/import-apps.js')]) }
import { aliasMatches, choiceOpts, combineNames } from './lib/import-choices.js'
import ImportChoices, { freshChoices } from './components/ImportChoices.jsx'
import { reviewItems } from './lib/import-review.js'
const ImportReview = lazy(() => import('./components/ImportReview.jsx'))
export const ForecastBlock = lazy(() => import('./components/ForecastBlock.jsx'))
import { buildPlanBundle, buildProgrammeBundle, parsePlan, mergePlan } from './lib/plan-share.js'
import PrintPlanSheet from './components/PrintPlanSheet.jsx'
import { estimate1RM, best1RM, REP_CAP, formulaOf, FORMULA_NAMES } from './lib/onerm.ts'
import { mergeExercise, undoMerge, mergePreview, mergeBlocked } from './lib/exercise-merge.js'
import { setNoteOf, withSetNote, SET_NOTE_MAX } from './lib/set-notes.js'
import { platePresetsFor, withPlatePreset, activePlatePreset, dumbbellPresetsFor, dumbbellPresetWeights, activeDumbbellPreset } from './lib/equipment-presets.ts'
import { isOneArm, isGoblet, dumbbellsOf, withDumbbells, ownsNoDumbbells, withNoDumbbells, cleanWeights, canHaveStack, stackOf, withStack, stackFromStep, stackCountTo, parseWeightList } from './lib/dumbbells.ts'
import { machineOf, withMachine } from './lib/machine-settings.ts'
import { MOBILE, shareExport, shareExportBlob, nativePlatform } from './lib/mobile.js'
import { loadHealth, healthCaps } from './lib/health-sync.js'
import { vitalsReadable } from './lib/health-caps.ts'
import { speedUnitOf } from './lib/speed.js'
import { sessionPrs, buildCompletedWorkout, sessionEnd, deviceZone } from './lib/finish-workout.ts'
import { reopenRecord, saveReopen, readReopen, canReopen, applyReopen } from './lib/forgotten-workout.js'
import { refillAfter, restartOnRedo } from './lib/rotation.js'
import { hasCompletedWork } from './lib/workout-model.ts'
import { routineAdditions, addToRoutine, slotFromEntry } from './lib/session-routines.js'
import { routineOffers, applyRoutineOffer, offersMoreThanAdditions } from './lib/routine-update.ts'
import { repeatSessionEntries } from './lib/session-repeat.js'
import { swapActiveExercise } from './lib/active-exercise-swap.js'
import { useSheetKeyboard, tappable } from './lib/use-sheet-keyboard.js'
import { isFav, toggleFav } from './lib/favourites.js'
import { buildSessionEntries, buildPlannedEntry, buildSessionEntry, plannedConfigOf, startsFromLast } from './lib/session-start.js'
import { finishCompare, finishCardio } from './lib/finish-compare.js'
import { workoutInsight } from './lib/workout-insight.js'
import { lineFor, finishFacts, finishContext } from './lib/encourage.js'
import { streakInfo as streakNow } from './lib/streak.ts'
import { openWorkoutStory } from './lib/wrapped-ui.js'
import { joinSessionNoProg } from './lib/session-noprog.js'
import { buildCombinedEntries, deriveSessionName } from './lib/session-merge.js'
import { leadEntries } from './lib/leftovers.js'
import { workoutsOn, backfillStart, backfillEnd, completeBackfill, historyAsOf, sessionHistory } from './lib/backfill.js'
import { moveWorkout, sameWorkout, startTimeOf, durationMinOf, setWorkoutDuration, rebuildPrHistory, MAX_DURATION_MIN, endsInFuture } from './lib/workout-date.ts'
import { editLeftEmpty, editedRecord, editChangesNothing } from './lib/session-edit.js'
import { stampWorkout } from './lib/sync-merge.ts'
import { withUndo } from './lib/undo.js'
import { offerStartUndo } from './lib/cancel-workout.js'
import { hrLabel, workoutHr, hrRecovery } from './lib/heart-rate.js'
import { weeklyWeights } from './lib/bodyweight.js'
import { streakWeeks } from './lib/streak-explain.js'
import { gymNoteText, withGymNote } from './lib/journal.js'
import { recoveryDays } from './lib/recovery-sessions.js'
import { activityDays } from './lib/activities.js'
import { StreakSummary, StreakLegend, WeekMark, WeekNote } from './components/StreakCalendar.jsx'
import { DAY_NOTE_TAGS, DAY_NOTE_LABEL, DAY_NOTE_ICON, dayNoteOf, dayNoteLine, withDayNote } from './lib/day-notes.js'
import { isOn } from './lib/modules.js'
import { withStartReminder } from './lib/start-reminder.js'
import { checkinMode, withForm, readForm, goLighter, canGoLighter, LIGHTER_KINDS } from './lib/daily-form.js'
import { sleepHoursOn } from './lib/vitals.js'
import DailyCheckin from './components/DailyCheckin.jsx'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)
const ui = () => useUI.getState()
export const toast = m => ui().toast(m)
const snd = () => S().sound

/* ============================ custom confirm dialog ============================ */
// `noCancel`: one button only, for an explainer that must lead straight to the phone's own
// permission dialog (App Review 5.1.1(iv)); pass `locked` with it so the sheet can't be swiped away.
function ConfirmDialog({ title, message, confirmText, cancelText, danger, noCancel, onConfirm, onCancel, close }) {
  return <div style={{ textAlign: 'center', padding: '4px 0' }}>
    {title && <h3 style={{ marginBottom: 8 }}>{title}</h3>}
    <div className="muted" style={{ marginBottom: 18, lineHeight: 1.5 }}>{message}</div>
    <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={() => { close(); onConfirm && onConfirm() }}>{confirmText || t('Confirm')}</button>
    {!noCancel && <>
      <div style={{ height: 8 }} />
      <Button variant="ghost" className="dim" onClick={() => { close(); onCancel && onCancel() }}>{cancelText || t('Cancel')}</Button>
    </>}
  </div>
}
// "1 workouts and 1 weigh-ins" read wrong: a count of one takes the singular, per noun. Four
// whole sentences rather than two spliced counts, so every language keeps its own word order.
export function addDeviceDataMessage(workouts, weighIns) {
  const one = n => Number(n) === 1
  return one(workouts)
    ? one(weighIns)
      ? t('{0} workout and {1} weigh-in were logged on this device while signed out. Add them to your profile, or keep the profile exactly as it is on the server.', workouts, weighIns)
      : t('{0} workout and {1} weigh-ins were logged on this device while signed out. Add them to your profile, or keep the profile exactly as it is on the server.', workouts, weighIns)
    : one(weighIns)
      ? t('{0} workouts and {1} weigh-in were logged on this device while signed out. Add them to your profile, or keep the profile exactly as it is on the server.', workouts, weighIns)
      : t('{0} workouts and {1} weigh-ins were logged on this device while signed out. Add them to your profile, or keep the profile exactly as it is on the server.', workouts, weighIns)
}
// Sign-in found workouts on this device that the profile does not have (logged while signed
// out). The profile is the truth — settings and plan come from the server either way — the
// question is only whether these entries are added to it or dropped. Resolves true to add.
// Routines and the rest of a plan made here while signed out: asked about as well (they come along
// with "Add them"), in their own words when there is nothing else.
export function addDeviceSetupMessage(routines) {
  const n = Number(routines) || 0
  return n === 0
    ? t('Your plan, notes or gym cards on this device were set up while signed out. Add them to your profile, or keep the profile exactly as it is on the server.')
    : n === 1
      ? t('{0} routine was made on this device while signed out. Add it to your profile, or keep the profile exactly as it is on the server.', n)
      : t('{0} routines were made on this device while signed out. Add them to your profile, or keep the profile exactly as it is on the server.', n)
}
export function askAddDeviceData(extras) {
  const logged = extras.workouts || extras.bodyweight || extras.customEx
  return new Promise(resolve => confirmSheet({
    title: logged ? t('Add this device\'s workouts to your profile?') : t('Add this device\'s plan to your profile?'),
    message: logged ? addDeviceDataMessage(extras.workouts, extras.bodyweight) : addDeviceSetupMessage(extras.routines),
    confirmText: t('Add them'), cancelText: t('Keep profile as is'),
    onConfirm: () => resolve(true), onCancel: () => resolve(false), locked: true
  }))
}
/* ============================ menu sheet ============================ */
// A list of actions, one per row, closing on tap. This is where the workout screen parks
// everything that is not a set you are about to log: the point of a single "more" button is
// that the ten things you do once a session stop competing with the two you do every set.
// items: [{ icon, label, sub, onClick, danger, disabled, on }] — `on` draws a check for toggles.
// sections: [{ title, items }] instead of `items` splits a longer menu into groups, each with an
// optional small header; a group whose items are all falsy is left out, header and all.
// `accent` tints a row's icon, for the one entry a menu leads with.
// A title is shown as written: most are sentences ("Convert to lb?", "Set 2"), which a default
// title-casing turned into "Convert To Lb?". An exercise name passes exerciseNameClass as
// titleClass, which title-cases the lower-case packs and leaves a cased one alone.
// A section can also be `{ more: [sections], label }`: the rarely used part of a menu, folded
// into one "More" row (v1.4.4, "the ⋯ menu has a lot lot lot"). Its sub names what is inside,
// so nothing is hidden without a hint; a tap opens the groups right there, in place of the row,
// and moves focus to the first of them. A fold with a single item left in it is not worth a
// tap and shows that item as is; with none it is left out like any empty group.
const menuGroups = list => (list || [])
  .map(g => g.more ? g : { title: g.title, items: (g.items || []).filter(Boolean) })
  .filter(g => g.more || g.items.length)
function MenuSheet({ title, titleClass = '', subtitle, items, sections, close }) {
  const [open, setOpen] = useState(false)
  const firstMore = useRef(null)
  useEffect(() => { if (open) firstMore.current?.focus() }, [open])
  const groups = []
  for (const g of menuGroups(sections || [{ items }])) {
    if (!g.more) { groups.push(g); continue }
    const inner = menuGroups(g.more)
    const all = inner.flatMap(x => x.items)
    if (!all.length) continue
    if (all.length === 1) { groups.push({ items: all }); continue }
    if (open) { inner.forEach((x, i) => groups.push({ ...x, first: i === 0 })); continue }
    groups.push({ items: [{ icon: 'more', label: g.label || t('More'), sub: all.map(x => x.label).join(', '),
      fold: true, expanded: false, onClick: () => setOpen(true) }] })
  }
  return <>
    {title && <h3 className={titleClass || undefined} style={{ marginBottom: subtitle ? 2 : 10 }}>{title}</h3>}
    {subtitle && <div className="muted small" style={{ marginBottom: 10 }}>{subtitle}</div>}
    {groups.map((g, gi) => <div key={gi} className={'menu-group' + (sections ? ' grouped' : '')}>
      {g.title && <div className="menu-sec">{g.title}</div>}
      <div className="list menu-list">
        {g.items.map((it, i) => <div key={i} ref={g.first && i === 0 ? firstMore : undefined}
          className={'item menu-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '') + (it.accent ? ' accent' : '') + (it.fold ? ' menu-more' : '')}
          aria-disabled={it.disabled || undefined}
          aria-expanded={it.fold ? false : undefined}
          {...tappable(it.disabled ? null : it.fold ? it.onClick : () => { close(); it.onClick && it.onClick() })}>
          {it.lead ? <span className="lrow-i" aria-hidden="true">{it.lead}</span> : it.icon && <span className="lrow-i"><Icon name={it.icon} /></span>}
          <div className="grow"><div className="tt">{it.label}</div>{it.sub && <div className="ss">{it.sub}</div>}</div>
          {it.on != null && <span className={'menu-on' + (it.on ? ' is-on' : '')}><Icon name="check" /></span>}
          {it.chevron && <Icon name="chevronRight" className="menu-chev" />}
          {it.fold && <Icon name="chevronDown" className="menu-chev" />}
        </div>)}
      </div>
    </div>)}
  </>
}
export function menuSheet(opts) {
  ui().openSheet(close => <MenuSheet {...opts} close={close} />)
}

// Themed replacement for window.confirm — callback-based (no blocking).
export function confirmSheet(opts) {
  ui().openSheet(close => <ConfirmDialog {...opts} close={close} />, { kind: 'center', ...(opts.locked ? { locked: true } : {}) })
}

/* ============================ starter plan ============================ */
// Plan names and blurbs live here, not in lib/starter.js: check-source-strings.mjs only finds
// string literals written inside a t() call, so copy parked in the catalog and passed in as a
// variable is invisible to it — it would quietly stay English in every language.
const PLAN_COPY = {
  ppl: () => ({ name: t('Push / Pull / Legs'), about: t('Push, pull and legs each get their own day.') }),
  'upper-lower': () => ({ name: t('Upper / Lower'), about: t('Upper body twice, lower body twice.') }),
  'full-body': () => ({ name: t('Full Body'), about: t('Three sessions, the whole body each time.') }),
  '5x5': () => ({ name: t('5×5'), about: t('Five sets of five on the main barbell lifts.') }),
  wendler: () => ({ name: t('5/3/1'), about: t('One main lift a day in waves of 5s, 3s and 5/3/1, with a deload week. Four days.') }),
  gzcl: () => ({ name: t('GZCL'), about: t('A heavy lift, a volume lift and an accessory each day. Four days.') }),
  'home-bw': () => ({ name: t('No equipment'), about: t('Your body and the floor. A table for rows, that’s it.') }),
  dumbbells: () => ({ name: t('Dumbbells only'), about: t('One pair of dumbbells, no bench needed.') }),
  bands: () => ({ name: t('Resistance bands'), about: t('A set of bands and a door to anchor them.') }),
  hotel: () => ({ name: t('Hotel room'), about: t('Twenty-five minutes between the bed and the desk chair.') })
}

// Adds the plan's routines (reusing one you already have under the same name) and puts them on
// its weekdays. Existing routines are never touched
// and only the weekdays the plan asks for are reassigned; an id with no plan behind it changes
// nothing at all. planId is deliberately required — a default invites `onClick={loadStarterPlan}`,
// which hands the click event in as the plan and silently loads nothing.
export function loadStarterPlan(planId, profile) {
  const plan = buildStarterPlan(planId, profile ? profileEquipment(profile) : undefined, profileMachines(profile))
  if (!plan) return false
  update(st => {
    // Loading the same plan again reuses the routines it added last time (same name, same
    // exercises) for the weekdays instead of a second Upper A, Lower A, ... under the same names.
    // A plan fitted to different equipment has other exercises, so it is added alongside.
    const idOf = {}
    const sameLift = (a, b) => a.ex.length === b.ex.length && a.ex.every((e, i) => e.id === b.ex[i].id)
    plan.routines.forEach(r => {
      const have = st.routines.find(x => x.name === r.name && sameLift(x, r))
      if (have) idOf[r.id] = have.id
      else { st.routines.push(r); idOf[r.id] = r.id }
    })
    plan.schedule.forEach(({ day, routineId }) => { st.week[day] = [idOf[routineId]] })
  })
  if (plan.fit) toast(t('{0} loaded, fitted to "{1}": {2} swapped, {3} dropped', PLAN_COPY[planId]().name, profile.name, plan.fit.swapped, plan.fit.dropped))
  else toast(t('{0} loaded', PLAN_COPY[planId]().name))
  return true
}

// Intl joins the days the way each language does it — "and" vs "und", "、" in Chinese.
const dayList = days => new Intl.ListFormat(dateLocale()).format(days.map(d => t(DAYN[d])))

function StarterPlanChooser({ close }) {
  const week = useStore(s => s.S.week)
  const routines = useStore(s => s.S.routines)
  const profiles = useStore(s => s.S.equipProfiles) || []
  // Fitting starts on for the profile you already filter by; '' leaves the plan as written.
  const [fitId, setFitId] = useState(() => activeProfile(useStore.getState().S)?.id || '')
  const fit = profiles.find(p => p.id === fitId) || null
  const choose = (id, name) => {
    const days = starterPlanDays(id)
    close()
    // A confirmation is only worth showing when one of those days is actually occupied — by a
    // routine that still exists, not by a stale id the Plan already shows as "Rest".
    const taken = day => [].concat(week[day] || []).some(id => routines.some(r => r.id === id))
    if (!days.some(taken)) { loadStarterPlan(id, fit); return }
    confirmSheet({
      title: t('Load {0}?', name),
      message: t('The new plan goes on {0}. Your existing routines stay; only those days of the weekly plan change.', dayList(days)),
      confirmText: t('Load plan'),
      onConfirm: () => loadStarterPlan(id, fit)
    })
  }
  return <>
    <h3>{t('Choose starter plan')}</h3>
    {profiles.length > 0
      ? <div className="chips" style={{ margin: '0 0 10px' }}>
          <div className="small dim" style={{ width: '100%' }}>{t('Fit to my equipment')}</div>
          <button className={'chip nocap' + (!fit ? ' on' : '')} onClick={() => setFitId('')}>{t('As written')}</button>
          {profiles.map(p => <button key={p.id} className={'chip nocap' + (fit?.id === p.id ? ' on' : '')} onClick={() => setFitId(p.id)}>{p.name}</button>)}
        </div>
      : <div className="small dim" style={{ margin: '0 0 10px' }}>{t('Add an equipment profile in Settings to fit a plan to what you own.')}</div>}
    {[starterPlanOptions().filter(o => !AWAY_PLANS.includes(o.id)), starterPlanOptions().filter(o => AWAY_PLANS.includes(o.id))].map((list, gi) => <Fragment key={gi}>
      {gi === 1 && <h4 className="sec" style={{ marginTop: 16 }}>{t('Away from the gym')}</h4>}
      <div className="list">
        {list.map(({ id, days }) => {
          const { name, about } = PLAN_COPY[id]()
          return <div key={id} className="item" data-plan={id} {...tappable(() => choose(id, name))}>
            <span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name={gi ? (id === 'hotel' ? 'bed' : id === 'dumbbells' ? 'dumbbell' : 'house') : 'clipboard'} /></span>
            <div className="grow"><div className="tt">{name}</div><div className="ss">{t('{0} days per week', days)} · {about}</div></div>
            <Icon name="chevronRight" className="chev" />
          </div>
        })}
      </div>
    </Fragment>)}
  </>
}

export const starterPlanSheet = () => ui().openSheet(close => <StarterPlanChooser close={close} />)

/* ============================ weight picker (shared: body weight + goal) ============================ */
// Fixed range, not a moving window — a window that resizes itself mid-drag (the previous
// attempt) makes the thumb's position unpredictable: every time it grows, everything already
// placed on it shifts toward one side. A static range never has that problem, at the cost of
// coarser precision per pixel — the +/- buttons, and typing straight into the read-out, cover
// exact values.
// The ceiling follows the profile's unit: 300 covers a body weight or a working weight in
// kg, but as pounds it cut off at 136 kg — below plenty of people's body weight, and well
// below an everyday squat.
const W_LO = 1
const wHi = unit => (unit === 'lb' ? 660 : 300)
// A typed body weight may sit past the slider (a 320 kg lifter is real), but not past any
// person: 9999 saved, drew the chart from -0 to 10,000 and set a goal 9,922 kg away.
const bwMax = unit => (unit === 'lb' ? 1500 : 700)
const bwTooHeavy = (n, unit) => {
  if (n <= bwMax(unit)) return false
  toast(t('That looks too heavy. Keep it at {0} or less.', fmtNum(bwMax(unit)) + ' ' + unit))
  return true
}
function WeightInput({ value, setValue, unit }) {
  const W_HI = wHi(unit)
  const clamp = x => Math.max(W_LO, Math.min(W_HI, Math.round((x || 0) * 10) / 10))
  const sv = Math.max(W_LO, Math.min(W_HI, value))
  const onSlide = v => setValue(clamp(v))
  const onType = v => setValue(v)

  return <>
    <div className="bwstep">
      <button className="bw-pm" onClick={() => onSlide(value - 0.1)} aria-label={t('Decrease by {0}', fmtNum(0.1))}><Icon name="minus" /></button>
      <label className="bw-read">
        <NumberField fit value={value} onChange={onType} aria-label={t('Weight ({0})', unit)} enterKeyHint="done"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <span className="u"> {unit}</span>
      </label>
      <button className="bw-pm" onClick={() => onSlide(value + 0.1)} aria-label={t('Increase by {0}', fmtNum(0.1))}><Icon name="plus" /></button>
    </div>
    <div className="chips fit" style={{ justifyContent: 'center', margin: '8px 0' }}>
      <button className="chip" onClick={() => onSlide(value - 1)}>−1</button>
      <button className="chip" onClick={() => onSlide(value - 0.5)}>−{fmtNum(0.5)}</button>
      <button className="chip" onClick={() => onSlide(value + 0.5)}>+{fmtNum(0.5)}</button>
      <button className="chip" onClick={() => onSlide(value + 1)}>+1</button>
    </div>
    <Slider value={sv} min={W_LO} max={W_HI} step={0.5} onChange={onSlide} ariaLabel={t('Weight ({0})', unit)} />
  </>
}

/* ============================ body weight ============================ */
// A weigh-in has a time (#859): a day can hold several, and the profile's daily value
// (Settings → Units, lib/weigh-ins.js) picks the one the charts and the trend use. `edit` opens
// one weigh-in ({ d, id }) to change; `initial` is a weight an assistant heard (lib/voice.js).
function BwSheet({ required, onDone, close, initial, edit }) {
  const st = useStore(s => s.S)
  const unit = st.unit
  const bw = lastBW(st)
  const editing = useMemo(() => (edit ? readingsOf(st.bodyweight.find(b => b.d === edit.d)).find(r => r.id === String(edit.id)) || null : null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState(editing ? editing.w : Number(initial) > 0 ? Math.round(Number(initial) * 10) / 10 : bw ? bw.w : 70)
  const [date, setDate] = useState(editing ? edit.d : todayISO())
  // Now for today; another day starts on the time of its first weigh-in, or 08:00. Once picked
  // by hand, the time stays when the date changes.
  const [time, setTime] = useState(editing ? (editing.at || DEFAULT_TIME) : timeOf(Date.now()))
  const [timeSet, setTimeSet] = useState(!!editing)
  const pickDate = d => { setDate(d); if (!timeSet) setTime(defaultTimeFor(st, d, todayISO())) }
  const save = () => {
    const n = Math.round((v || 0) * 10) / 10
    if (!n || n <= 0) { toast(t('Enter a valid weight')); return }
    if (bwTooHeavy(n, unit)) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayISO()) { toast(t('Choose a valid date')); return }
    // The check-in before a workout is now; a weigh-in at the same time of a day corrects it.
    const at = required ? timeOf(Date.now()) : cleanTime(time) || (date === todayISO() ? timeOf(Date.now()) : DEFAULT_TIME)
    const commit = () => {
      update(s => {
        if (editing) editWeighIn(s, edit.d, edit.id, { d: date, at, w: n })
        else addWeighIn(s, { d: date, at, w: n })
      })
      close()
      if (onDone) onDone(n); else toast(editing ? t('Weigh-in updated') : t('Weight saved'))
    }
    // Far off the last weigh-in (lib/weigh-in-check.js) asks first, the way a mistyped set does.
    // An edit is a correction already, and a first weigh-in has nothing to be off from.
    if (!editing && bw && weighInOff(n, bw.w)) {
      const kg = x => fmtNum(x) + ' ' + unit
      confirmSheet({
        title: t('Is that right?'),
        message: t('{0} is more than 15% off your last weigh-in, {1}.', kg(n), kg(bw.w)),
        confirmText: t('Fix it'),
        cancelText: t('Save as typed'),
        onCancel: commit,
      })
      return
    }
    commit()
  }
  const recent = useMemo(() => allReadings(st.bodyweight).reverse().slice(0, 3), [st.bodyweight])
  return <>
    {/* This sheet opens `locked` — swipe/backdrop/Escape/Android-back all no-op on it (see
        Modals.jsx) so an accidental tap on "Start" can't be walked back by reflex the way
        every other sheet in the app can. The two buttons below already cover leaving it
        deliberately; this is the same close a normal sheet gets everywhere else, just
        opted back in explicitly instead of by omission. Plain close() — no onDone, no
        nav — so it's a true no-op: the screen underneath is exactly where you left it. */}
    {required
      ? <div className="row between" style={{ marginBottom: 14 }}>
          <h3 style={{ marginBottom: 0 }}>{t('Quick check-in')}</h3>
          <button className="iconbtn" aria-label={t('Cancel')} onClick={() => close()}><Icon name="xmark" /></button>
        </div>
      : <h3>{editing ? t('Edit weigh-in') : t('Log body weight')}</h3>}
    {required
      ? <div className="muted small">{t('Slide or tap to set your weight. We ask before every workout so your curve stays honest.')}</div>
      : <div className="row bw-when">
          <label className="measure-date">
            <span>{t('Date')}</span>
            <DateField value={date} max={todayISO()} onChange={pickDate} label={t('Date')} />
          </label>
          <label className="measure-date bw-time">
            <span>{t('Time')}</span>
            <input type="time" className="timef" value={time} aria-label={t('Time')}
              onChange={e => { setTime(e.target.value); setTimeSet(true) }} />
          </label>
        </div>}
    <WeightInput value={v} setValue={setV} unit={unit} />
    <div style={{ height: 14 }} />
    <Button variant="primary" onClick={save}>{required ? t('Save & start workout') : t('Save')}</Button>
    {required && <>
      <div style={{ height: 8 }} /><Button variant="ghost" className="dim" onClick={() => { close(); onDone && onDone(null) }}>{t('Start without weighing in')}</Button>
      <div style={{ height: 2 }} /><Button variant="ghost" className="dim" icon="swap" onClick={() => closeThenNav(close, '/workout')}>{t('Choose a different workout')}</Button>
    </>}
    {/* The check-in lists them too (#1647): its slider starts on the last one, and the line under
        each says whether that came from the scale this morning or was typed three days ago. */}
    {!editing && recent.length > 0 && <>
      <h4 className="sec">{t('Recent weigh-ins')}</h4>
      <div className="list" style={{ gap: 0 }}>
        {recent.map(r => <WeighInRow key={r.d + '|' + r.id} d={r.d} r={r} unit={unit} />)}
      </div>
      {allReadings(st.bodyweight).length > recent.length && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
        <Button size="sm" variant="ghost" trailingIcon="chevronRight" onClick={weighInsSheet}>{t('All weigh-ins')}</Button>
      </div>}
    </>}
  </>
}
export function bwSheet(opts = {}) {
  const h = ui().openSheet(close => <BwSheet {...opts} close={close} />, { locked: !!opts.required })
  return h
}

// One weigh-in with its delete button, in the log sheet's recent three and in the full list.
// Tapping the date and time opens it to change its weight, time or day (#859).
// The full list asks first (`confirm`): it is months of history scrolled through on a phone, and a
// stray tap on one of its trash buttons took a past weigh-in with nothing to bring it back. The log
// sheet's three are the ones just typed, where taking back a typo in one tap is the point.
// Either way the toast offers Undo (#756): the weigh-in comes back as it was, and the store
// records it as added back (stampDeletions, or the reading stamped anew), so a device that synced
// the removal keeps it too. `dayShown` false leaves the date out (it heads the day's group).
function WeighInRow({ d, r, unit, confirm = false, dayShown = true }) {
  const time = readingTime(r)
  const delEntry = () => {
    let undo = null
    update(s => { undo = removeWeighIn(s, d, r.id) })
    if (!undo) return
    ui().toast(t('Weigh-in deleted'), {
      action: t('Undo'),
      onAction: () => update(s => { restoreWeighIn(s, undo) }),
    })
  }
  const when = [dayShown ? fmtDate(d, true) : '', time].filter(Boolean).join(' · ') || fmtDate(d, true)
  // Where it came from and how long ago (#1647), one muted line under the date: a number that
  // looks off then tells a typo from a scale reading, and a stale one from this morning's.
  const src = weighInSource(r.src)
  const srcLine = [src.line ? t(src.line) : '', time ? fmtAgo(readingAt(d, time)) : fmtDaysAgo(d)].filter(Boolean).join(' · ')
  // For a screen reader the day is always said (P4): a day's second weigh-in shows only its time,
  // and "Delete weigh-in, 06:30" would be the name of one button per day.
  const whenSaid = [fmtDate(d, true), time].filter(Boolean).join(' · ')
  const ask = () => confirmSheet({
    title: t('Delete weigh-in?'), message: `${[fmtDate(d, true), time].filter(Boolean).join(' · ')} · ${fmtNum(r.w)} ${unit}`,
    confirmText: t('Delete'), danger: true, onConfirm: delEntry,
  })
  return <div className={'row between bw-row' + (dayShown ? '' : ' bw-sub')} data-reading={r.id}>
    <button type="button" className="bw-when-btn small muted" onClick={() => bwSheet({ edit: { d, id: r.id } })} aria-label={t('Edit weigh-in') + ', ' + whenSaid + ' · ' + srcLine}>
      <span>{when}</span>
      <span className="bw-src-line" data-src={r.src || 'manual'}><Icon name={src.icon} className={'bw-src' + (src.icon === 'heart' ? '' : ' mute')} />{srcLine}</span>
    </button>
    <span className="row" style={{ gap: 12 }}><b>{fmtNum(r.w)} {unit}</b>
      <button className="iconbtn" data-tour="weighin-del" style={{ width: 32, height: 30, borderRadius: 8, fontSize: 'var(--fs-subhead)', color: 'var(--red)' }} onClick={confirm ? ask : delEntry} aria-label={t('Delete weigh-in') + ', ' + whenSaid}><Icon name="trash" /></button></span>
  </div>
}

/* ============================ weigh-ins ============================ */
// Every weigh-in, week by week (Discord 'Weight'): each week under its mean and how far that
// moved from the week before, the numbers behind the curve on the card. The chart plots the
// weekly means, since the swing from one morning to the next is what makes a single weigh-in
// hard to read. The weeks start on the profile's first day of the week. A day with several
// weigh-ins (#859) lists them all with their times, under the day's value.
function WeighIns() {
  const st = useStore(s => s.S)
  const ws = weekStartOf(st)
  const weeks = useMemo(() => weeklyWeights(st.bodyweight, ws), [st.bodyweight, ws])
  const points = useMemo(() => [...weeks].reverse()
    .map(w => ({ t: new Date(w.key + 'T12:00:00').getTime(), y: Math.round(w.avg * 100) / 100, d: w.key })), [weeks])
  const n = useMemo(() => allReadings(st.bodyweight).length, [st.bodyweight])
  const mode = dailyModeOf(st)
  if (!n) return <>
    <h3>{t('Weigh-ins')}</h3>
    <div className="empty"><div className="ico"><Icon name="scale" /></div>{t('No weigh-ins yet. Log your weight to start the curve.')}</div>
  </>
  return <>
    <h3 style={{ marginBottom: 2 }}>{t('Weigh-ins')}</h3>
    <div className="muted small" style={{ marginBottom: 10 }}>{tn('{0} weigh-in', '{0} weigh-ins', n)}</div>
    <div className="chart"><LineChart points={points} h={140} unit={st.unit} goal={st.targetW} ariaLabel={t('Weigh-ins')} /></div>
    <div className="small dim" style={{ marginTop: 6 }}>{t('Weekly average')}</div>
    {weeks.map(w => {
      // Only a change the display can show: at one decimal, 0.02 kg is "0", and an arrow over a
      // zero says something moved when, as far as the screen goes, nothing did.
      const moved = w.delta != null && fmtNum(Math.abs(w.delta)) !== fmtNum(0)
      return <div key={w.key} data-week={w.key}>
        <div className="row between" style={{ margin: '16px 2px 4px', gap: 8 }}>
          <span className="small" style={{ fontWeight: 600 }}>{t('Week of {0}', fmtDate(w.key))}</span>
          <span className="small row" style={{ gap: 8 }}>
            {moved && <span className="row" style={{ gap: 2, fontWeight: 500, color: bwDeltaColor(w.delta, w.avg) }}>
              <Icon name={w.delta > 0 ? 'arrowUp' : 'arrowDown'} style={{ fontSize: 'var(--fs-caption)' }} />{fmtNum(Math.abs(w.delta))}
            </span>}
            <span className="muted" style={{ whiteSpace: 'nowrap' }}>{t('Average {0}', fmtNum(w.avg) + ' ' + st.unit)}</span>
          </span>
        </div>
        <div className="list" style={{ gap: 0 }}>{w.entries.map(b => {
          const rs = readingsOf(b)
          if (rs.length <= 1) return rs.map(r => <WeighInRow key={b.d + '|' + r.id} d={b.d} r={r} unit={st.unit} confirm />)
          return <div key={b.d} data-day={b.d}>
            <div className="row between bw-day">
              <span className="small muted">{fmtDate(b.d, true)}</span>
              <span className="small dim">{dailyLabel(mode, fmtNum(b.w) + ' ' + st.unit)}</span>
            </div>
            {rs.map(r => <WeighInRow key={b.d + '|' + r.id} d={b.d} r={r} unit={st.unit} confirm dayShown={false} />)}
          </div>
        })}</div>
      </div>
    })}
  </>
}
// The line over a day with several weigh-ins: which one the day's value is.
const dailyLabel = (mode, w) => (mode === 'avg' ? t('Day average {0}', w) : mode === 'last' ? t('Last value {0}', w) : t('Morning value {0}', w))
export const weighInsSheet = () => ui().openSheet(close => <WeighIns close={close} />)

/* ============================ import from another app ============================ */
// "12 sets bring an RPE with them": the file rated its sets. The column is off by default, so
// with it off the line says where to switch it on.
export const effortLine = (effort, n, scale) => effort === 'none'
  ? tn('{0} set brings an {1} with it. Switch on Effort per set in Settings to see it.', '{0} sets bring an {1} with them. Switch on Effort per set in Settings to see it.', n, scale)
  : tn('{0} set brings an {1} with it.', '{0} sets bring an {1} with them.', n, scale)
// Shows what a parsed export would actually do before anything is written. An import is
// the one action where "just try it" is expensive — it's someone's entire training
// history — so the numbers, the unit conversion and the exercises we couldn't recognise
// are all on screen before the confirm button.
// ImportSummary is import-summary-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const ImportSummary = lazySheet(() => import('./import-summary-sheet.jsx'))

// The summaries' "Check and choose", for a parse: its names with the plans' beside them.
export function ImportChoicesFor({ parsed, plans, bounds, choices, setChoices, st, extraNames }) {
  const names = combineNames(parsed.names, plans?.names, extraNames)
  const remembered = useMemo(() => new Set(aliasMatches(st).keys()), [st.exAliases, st.customEx]) // eslint-disable-line react-hooks/exhaustive-deps
  // A pick re-reads the file and the name stops being unmatched; its row stays so the pick can change.
  const seen = useRef(new Map())
  if (!names.length) return null
  const rem = new Set(names.filter(n => remembered.has(n.key)).map(n => n.key))
  for (const i of reviewItems(names, [...(parsed.unmatchedNames || []), ...(plans?.unmatchedNames || [])], rem, st.customEx)) if (!seen.current.has(i.key)) seen.current.set(i.key, i)
  const review = [...seen.current.values()]
  const onMenu = menuSheet
  const onLibrary = cb => { const picker = exercisePicker(ex => { picker.close(); cb(ex) }, { title: t('Pick from the library'), actionIcon: 'check' }) }
  return <>
    {review.length > 0 && <Suspense fallback={null}><ImportReview items={review} choices={choices} setChoices={setChoices} onMenu={onMenu} onLibrary={onLibrary} /></Suspense>}
  <ImportChoices names={names} choices={choices} setChoices={setChoices}
    remembered={rem}
    bounds={{ from: bounds?.from || '', to: bounds?.to || '' }}
    notesSeen={parsed.notesSeen || 0} effortSeen={parsed.effortSeen || 0}
    onMenu={onMenu} onLibrary={onLibrary} />
  </>
}

/** Read a CSV/XML/JSON export, then show what it would do. */
export function importFromApp(file, onDone) {
  const rd = new FileReader()
  rd.onload = async () => {
    let parsed
    try { await loadApps() } catch { toast(t('Could not read that file')); return }
    // Read with the names you already gave exercises, so a pick made on an earlier import holds.
    try { parsed = APPS.parseImportFile(String(rd.result), choiceOpts(S(), freshChoices())) }
    catch (e) { toast(t('Could not read that file')); return }
    if (parsed.error === 'empty') { toast(t('That file is empty')); return }
    // It looks like that app's export but does not read as one: say so rather than guess.
    if (parsed.error === 'format') { toast(t('This looks like a {0} export, but we couldn’t read it. Nothing was imported.', parsed.app)); return }
    if (parsed.error === 'opengym') { toast(t('That’s an openGym backup or plan file. Use Import backup, or import it on the Plan screen.')); return }
    if (parsed.error) { toast(t("We don't recognise that file's columns. Check the docs for supported apps.")); return }
    if (parsed.kind === 'bodyweight' ? !parsed.bodyweight.length && !parsed.measurements?.length && !parsed.activities?.length : !parsed.workouts.length && !parsed.routines?.routines?.length) {
      toast(t('Nothing to import from that file')); return
    }
    const text = String(rd.result)
    ui().openSheet(close => <ImportSummary parsed={parsed} text={text} close={close} />)
    onDone && onDone()
  }
  rd.onerror = () => toast(t('Could not read that file'))
  rd.readAsText(file)
}

/* ============================ import from Hevy API ============================ */
// The key lives in React state for this sheet only — dismissed with the sheet, never
// written to the store / localStorage / the server. After a successful fetch the user
// picks workouts and/or weigh-ins before anything is merged.

export async function importFromHevy() {
  try { await loadHevy() } catch { toast(t('Couldn’t reach Hevy. Check the key and try again')); return }
  ui().openSheet(close => <HevyImportSheet close={close} />)
}

export function hevyProgressLabel(p) {
  if (!p) return t('Fetching from Hevy…')
  if (p.stage === 'templates') return t('Fetching exercises… ({0}/{1})', p.page, p.pageCount)
  if (p.stage === 'workouts') return t('Fetching workouts… ({0}/{1})', p.page, p.pageCount)
  if (p.stage === 'routines') return t('Fetching routines… ({0}/{1})', p.page, p.pageCount)
  if (p.stage === 'body') return t('Fetching weigh-ins… ({0}/{1})', p.page, p.pageCount)
  if (p.stage === 'parse') return t('Matching exercises…')
  return t('Fetching from Hevy…')
}

// HevyImportSheet is hevy-import-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const HevyImportSheet = lazySheet(() => import('./hevy-import-sheet.jsx'))

/* ============================ target weight ============================ */
export function bwDeltaColor(delta, currentW) {
  if (!delta) return 'var(--label-2)'
  if (!S().targetW) return 'var(--label)'
  const up = S().targetW > currentW
  return (delta > 0) === up ? 'var(--acc-ink)' : 'var(--red-ink)'
}
function GoalSheet({ close }) {
  const st = S()
  const bw = lastBW(st)
  const [v, setV] = useState(st.targetW || (bw ? bw.w : 70))
  return <>
    <h3>{t('Target weight')}</h3>
    <div className="muted small">{t('Your goal is drawn as a line through the weight charts, and gains/losses are colored by whether they move toward it.')}</div>
    <WeightInput value={v} setValue={setV} unit={st.unit} />
    <div style={{ height: 14 }} />
    <Button variant="primary" onClick={() => {
      const n = Math.round((v || 0) * 10) / 10
      if (!n || n <= 0) { toast(t('Enter a valid weight')); return }
      if (bwTooHeavy(n, st.unit)) return
      update(s => { s.targetW = n }); close()
      const b = lastBW(S()); toast(t('Goal set: {0}', fmtNum(n) + ' ' + st.unit) + (b ? ' (' + t('{0} to go', fmtNum(Math.abs(n - b.w))) + ')' : ''))
    }}>{t('Save goal')}</Button>
    {st.targetW && <><div style={{ height: 8 }} /><Button variant="danger" onClick={() => { update(s => { s.targetW = null }); close(); toast(t('Goal removed')) }}>{t('Remove goal')}</Button></>}
  </>
}
export const goalSheet = () => ui().openSheet(close => <GoalSheet close={close} />)

/* ============================ per gym (#988) ============================ */
// Numbers kept per gym for one exercise (lib/gym-split.js): the same cable row is 15 kg at one gym
// and 10 at the other. Per exercise, not per plan, so it writes straight to S.exGym like the
// weight unit below. Only with gyms set up (Settings → Equipment): without one there is nothing
// to split by. The brand is for the gym the numbers are read for now (the running session's).
export function GymSplitRow({ ex }) {
  const st = useStore(s => s.S)
  const gyms = gymsOf(st)
  const gymId = currentGymId(st)
  const gym = gyms.find(g => g.id === gymId) || null
  const on = isGymSplit(st, ex.id)
  const saved = brandAt(st, ex.id, gymId)
  const [brand, setBrand] = useState(saved)
  useEffect(() => { setBrand(saved) }, [saved, gymId])
  if (!gyms.length) return null
  const commit = () => {
    const b = cleanBrand(brand)
    if (b !== saved) update(s => { s.exGym = withExGym(s.exGym, ex.id, { brand: b, gymId }) })
  }
  return <>
    <h4 className="sec">{t('Per gym')}</h4>
    <div className="sect-b" style={{ marginBottom: 8 }}>
      <Row icon="mapPin" iconTint="var(--indigo)" title={t('Separate numbers per gym')}
        subtitle={t('Last time and the next weight come from this gym only.')}>
        <Switch checked={on} aria-label={t('Separate numbers per gym')} onChange={v => update(s => { s.exGym = withExGym(s.exGym, ex.id, { split: v }) })} />
      </Row>
      {on && gym && <div className="lrow gym-brand-row">
        <span className="lrow-m">
          <label className="lrow-t" htmlFor={'gym-brand-' + ex.id}>{t('Brand at {0}', gymLabel(gym))}</label>
          <TextField id={'gym-brand-' + ex.id} value={brand} maxLength={BRAND_MAX} placeholder={t('Life Fitness, Technogym… (optional)')}
            onChange={e => setBrand(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        </span>
      </div>}
    </div>
    <div className="small dim" style={{ marginBottom: 18 }}>
      {on ? t('Same brand at another gym? It shares these numbers. Records and Stats still count every gym.')
        : t('For machines and cables that feel different from gym to gym. Free weights rarely need it.')}
    </div>
  </>
}

/* ============================ weight unit ============================ */
// An exercise's own weight unit (#657, lib/ex-unit.js): lb dumbbells next to kg plates. Per
// exercise, not per plan, so it writes straight to S.exUnit like the plate loading below it.
// `onChange` hears the old and the new state's unit, for a sheet that holds numbers in it.
export function ExUnitRow({ ex, onChange }) {
  const st = useStore(s => s.S)
  const pin = exUnitPin(st, ex.id)
  const set = v => {
    const before = S()
    update(s => { s.exUnit = withExUnit(s.exUnit, ex.id, v || null) })
    onChange?.(before, S())
  }
  return <>
    <div className="sect-b" style={{ marginBottom: 8 }}>
      <SelectRow icon="scale" iconTint="var(--acc)" title={t('Weight unit')} sheetTitle={t('Weight unit')} value={pin || ''} onChange={set}
        options={[
          { value: '', label: t('Profile default ({0})', profileUnit(st)) },
          { value: 'kg', label: 'kg' },
          { value: 'lb', label: 'lb' },
        ]} />
    </div>
    <div className="small dim" style={{ marginBottom: 18 }}>
      {t('For gyms that mix kg and lb. This exercise is shown and typed in it everywhere, plates and steps included. Totals in Stats stay in {0}.', profileUnit(st))}
    </div>
  </>
}

/* ============================ plate loading ============================ */
// One editor for every place an exercise's loading shows up (exercise detail, exercise config,
// mid-workout sheet). Three things, all per exercise and display-only (lib/plates.js):
//   • how the weight is loaded — per side of a bar, one stack, or not plate-loaded at all
//     (S.loadKind; absent = derived from the equipment, so most exercises never store it);
//   • the base weight before any plate goes on — the bar (S.barWeights, profile unit, lib/bar.js;
//     stepping down to 0 clears the override and falls back to the bar type's default), or a
//     sled's / machine's own weight for anything else;
//   • "No bar" for a bar exercise: an explicit 0 (issue #138 — a counterbalanced Smith machine),
//     so the whole total is plates. Distinct from the stepper's 0, which means "default".
// `cfg` is the routine/session config the caller has (its `bodyweight` flag turns a dumbbell
// exercise into "added weight", i.e. a single stack) — the default kind is derived from the
// same thing the workout screen derives it from, so what the editor shows as chosen is what
// the rows do. Without one, the equipment alone decides.
export function BarWeightEditor({ ex, cfg, extra }) {
  // In the exercise's own unit (#657): a pinned barbell's bar is 45 lb on a kg profile.
  const st = exView(useStore(s => s.S), ex.id)
  const bar = usesBar(ex)
  const ctx = { ...(cfg || {}), id: ex.id }
  const kind = loadKindFor(st, ctx)
  const explicit = hasBarOverride(st, ex.id)
  const noBar = bar && isNoBar(st, ex.id)
  // What "default" means for this bar: your bar for the type (Settings > Equipment > Your bars),
  // else the built-in one.
  const def = barTypeWeight(st, ex.eq)
  const mine = bar && ownBarDefault(st, ex.eq) !== null
  const base = baseWeightFor(st, ex)
  // The kinds a pick would only be restating. With a `cfg` there is one: the same default the
  // rows derive. Without one the equipment decides — and for body-weight equipment that answer
  // ('single', the load being whatever you hang on) is not the one a routine logging the total
  // derives ('none', bodyweight: false), so the segment sits lit on a kind the rows do not use
  // and the pick that would fix it is the only way to say so: both readings are consulted, and
  // it is stored unless it is the default under either. Everything else keeps the plain rule —
  // a dumbbell's cfg-less 'none' is what a dumbbell row derives, and storing it would freeze
  // 'none' onto the exercise everywhere, override the 'single' an added-weight entry derives,
  // and leave no pick that takes the key off again.
  const defaults = cfg ? [loadKindFor(null, ctx)]
    : isBodyweightEq(ex.id) ? [true, false].map(b => loadKindFor(null, { id: ex.id, bodyweight: b }))
    : [loadKindFor(null, ctx)]
  // Picking what the equipment already implies puts the exercise back on it (a stamped null,
  // lib/plates.js), so a later change of the equipment's own default still reaches it.
  const setKind = k => update(s => {
    s.loadKind = withLoadKind(s.loadKind, ex.id, defaults.every(d => d === k) ? null : k)
  })
  const setBar = v => update(s => {
    s.barWeights = s.barWeights || {}
    const n = Math.max(0, Math.round((v || 0) * 100) / 100)
    if (n > 0) s.barWeights[ex.id] = storedBar(s, ex.id, n); else delete s.barWeights[ex.id]
  })
  // A quick pick of the type's own weight takes the override off, so the exercise keeps following
  // your bars instead of freezing today's number onto it.
  const pickBar = v => (v === def ? setBar(0) : setBar(v))
  // "No bar" is a stored 0, which is a different thing from no entry at all: a counterbalanced
  // Smith carriage weighs nothing in your hands, so the plate math and the drop-set steps must
  // start from what you logged (issue #138). Clearing it goes back to the bar type's default.
  const setNoBar = on => update(s => {
    s.barWeights = s.barWeights || {}
    if (on) s.barWeights[ex.id] = 0; else delete s.barWeights[ex.id]
  })
  return <>
    <Segmented className="seg-inline" value={kind} onChange={setKind}
      options={[{ value: 'pairs', label: t('Per side') }, { value: 'single', label: t('Single stack') }, { value: 'none', label: t('Off') }]} />
    <div className="small dim" style={{ margin: '8px 0 12px' }}>
      {kind === 'pairs' ? t('Plates split over both sides of a bar.')
        : kind === 'single' ? t('One stack: a belt, a landmine, a plate-loaded machine, a sled.')
          : t('No plate line under the sets.')}
    </div>
    {kind !== 'none' && <>
      {bar && <div className="list menu-list" style={{ marginBottom: 6 }}>
        <Row icon="barbell" title={t('No bar')} subtitle={t('The weight you log is all plates.')}>
          <Switch checked={noBar} onChange={setNoBar} />
        </Row>
      </div>}
      {!noBar && <div className="row cfgrow" style={{ marginBottom: 6 }}>
        <Stepper label={bar ? t('Bar ({0})', st.unit) : t('Base weight ({0})', st.unit)} value={base} step={2.5} onChange={setBar} />
      </div>}
      {bar && !noBar && <div className="chips" style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', marginBottom: 6 }}>
        {[...new Set([def, ...barPicks(st.unit)])].map(w => <button key={w} className={'chip nocap' + (base === w ? ' on' : '')}
          aria-pressed={base === w} onClick={() => pickBar(w)}>{fmtNum(w) + ' ' + st.unit}</button>)}
      </div>}
      <div className="small dim" style={{ marginBottom: bar ? 10 : 18 }}>
        {noBar ? t('Plates are counted from 0. Turn this off for the default ({0}).', fmtNum(def) + ' ' + st.unit)
          : bar ? (explicit ? t('Set to 0 to go back to the default ({0}).', fmtNum(def) + ' ' + st.unit) : mine ? t('Your bar for this type, set in Your bars.') : t('Default for this bar type.'))
            : t('The machine or sled itself, before any plate goes on. 0 if it is all plates.')}
        {extra ? ' ' + extra : ''}
      </div>
      {/* The profile-wide side of it: one bar weight per type, for every exercise without its own. */}
      {bar && <div className="list menu-list" style={{ marginBottom: 18 }}>
        <Row icon="barbell" title={t('Your bars')} subtitle={t('Set the bar once for every exercise of a type.')} accessory="chevron" onClick={() => barDefaultsSheet()} />
      </div>}
    </>}
  </>
}

// What a dumbbell or kettlebell weight means (issue #474, lib/dumbbells.js): as entered (the
// default, how every set before this was counted), one bell, or both together. `value` is the
// meaning in force and `onChange` stores a pick; the caller decides where (the routine's slot or
// the exercise's own default). The line under it says what the pick does to the numbers.
export function DbLoadPicker({ ex, cfg, value, onChange }) {
  const one = isOneArm({ ...(cfg || {}), id: ex.id })
  const goblet = isGoblet({ id: ex.id })
  return <>
    <Segmented className="seg-inline" value={value} onChange={onChange}
      options={[{ value: 'as', label: t('As entered') }, { value: 'each', label: t('Each') }, { value: 'total', label: t('Both') }]} />
    <div className="small dim" style={{ margin: '8px 0 18px' }}>
      {value === 'each' ? (goblet ? t('The weight of the one bell, held in both hands, so it counts once.') : one ? t('The weight of the one you hold. One arm, so it counts once.') : t('The weight of one, so 20 means 20 in each hand. Volume counts both.'))
        : value === 'total' ? (goblet ? t('One bell, so the weight is the same either way: 40 means one 40.') : t('Both together, so 40 means two 20s.'))
          : t('Counted as you type it, the way it always was.')}
    </div>
  </>
}

// Several weights in one go (#926): typed one per line, or pasted from a list or a sheet, comma
// or space separated (lib/dumbbells.js parseWeightList). Folded away behind one button until
// wanted, so the single field stays the simple way in.
const decimalComma = () => { try { return new Intl.NumberFormat(dateLocale()).format(1.5).includes(',') } catch { return false } }
function WeightListPaste({ unit, onAdd }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  if (!open) return <Button variant="ghost" icon="list" onClick={() => setOpen(true)} style={{ marginBottom: 8 }}>{t('Add several at once')}</Button>
  const add = () => {
    const ws = parseWeightList(text, decimalComma())
    if (!ws.length) { toast(t('Enter a valid weight')); return }
    onAdd(ws)
    setText('')
    setOpen(false)
    toast(t('Added to the list'))
  }
  return <div style={{ marginBottom: 8 }}>
    {/* The full keyboard, not the number pad: an iPhone's number pad has no Return, no space and
        no second separator, so a list could not be typed on it at all (#926). */}
    <textarea className="input" rows={4} autoFocus inputMode="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} onChange={e => setText(e.target.value)}
      aria-label={t('Weights ({0})', unit)} placeholder={t('One per line, or like this: 5, 11.3, 18.1')} style={{ marginBottom: 8 }} />
    <div className="row" style={{ gap: 8 }}>
      <Button variant="ghost" className="dim" onClick={() => { setOpen(false); setText('') }}>{t('Cancel')}</Button>
      <Button variant="primary" icon="plus" onClick={add}>{t('Add all')}</Button>
    </div>
  </div>
}

// A machine's own weight stack (issue #688, lib/dumbbells.js): the weights its pin really
// selects, for this exercise everywhere. With a list, progression, deloads, warm-ups, drops and the
// + and − buttons land on these instead of on the increment, like the dumbbell list (#376). Tap a
// weight to take it off, the field adds one, and the quick fill writes an even stack to edit from.
export function StackEditor({ ex }) {
  // Listed in the exercise's own unit (#657), and kept in it: the stack carries its unit.
  const st = exView(useStore(s => s.S), ex.id)
  const unit = st.unit === 'lb' ? 'lb' : 'kg'
  const list = stackOf(st, ex.id)
  const [draft, setDraft] = useState(null)
  const [first, setFirst] = useState(null)
  const [step, setStep] = useState(null)
  const [top, setTop] = useState(null)
  const save = ws => update(s => { s.stackWeights = withStack({ unit, stackWeights: s.stackWeights }, ex.id, ws) })
  const add = () => {
    const w = cleanWeights([draft])[0]
    if (!w) { toast(t('Enter a valid weight')); return }
    save([...list, w])
    setDraft(null)
  }
  // The quick fill stays after the first block (#926): a stack with a second, finer run on top
  // (LifeFitness and friends) is two fills, the second one added to the first.
  // From, step and the heaviest plate (#1163); without a top it is ten plates, as it always was.
  const fill = () => {
    const ws = stackFromStep(first, step, top == null || top === '' ? 10 : stackCountTo(first, step, top))
    if (!ws.length) { toast(t('Enter a valid weight')); return }
    save(list.length ? [...list, ...ws] : ws)
    if (list.length) { setFirst(null); setStep(null); setTop(null) }
  }
  return <>
    <GymOfList kind="stackWeights" exId={ex.id} />
    <div className="small dim" style={{ marginBottom: 10 }}>
      {t('The weights this machine really has, odd steps and all. Progression, deloads, warm-ups and the + and − buttons land only on these.')}
    </div>
    {list.length > 0
      ? <div className="chips" style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', marginBottom: 12 }}>
        {list.map(w => <button key={w} className="chip on nocap" aria-label={t('Remove {0}', fmtPlate(w) + ' ' + unit)}
          onClick={() => save(list.filter(x => x !== w))}>{fmtPlate(w)} <Icon name="xmark" /></button>)}
      </div>
      : <div className="small dim" style={{ marginBottom: 12 }}>{t('No list yet, so this exercise steps by its increment as usual.')}</div>}
    {/* Two ways in, each with a line saying which (#1163): one weight, or a whole run at once. */}
    <div className="small dim" style={{ margin: '0 0 6px' }}>{t('Add one weight:')}</div>
    <div className="row" style={{ gap: 8, marginBottom: 8 }}>
      {/* Named with their section for a screen reader (P4): the same sheet has a Weight and a
          Step field for progression and for the 1RM, and they would all be called the same. */}
      <NumberField className="input" decimal value={draft ?? ''} onChange={v => setDraft(v)}
        aria-label={nameIn(t('Weight stack'), t('Weight ({0})', unit))} placeholder={t('Weight ({0})', unit)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
      <Button icon="plus" aria-label={nameIn(t('Weight stack'), t('Add'))} onClick={add} style={{ flex: '0 0 auto', width: 'auto' }}>{t('Add')}</Button>
    </div>
    <WeightListPaste unit={unit} onAdd={ws => save([...list, ...ws])} />
    {/* An evenly spaced stack in three numbers, to fix the odd ones on after; with a list already
        there, the same three numbers add a run on top of it. */}
    <div className="small dim" style={{ margin: '6px 0 8px' }}>{list.length > 0 ? t('Add an even run on top:') : t('Or fill in a whole run, lightest to heaviest:')}</div>
    <>
      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <NumberField className="input" decimal value={first ?? ''} onChange={setFirst} aria-label={nameIn(t('Weight stack'), t('First ({0})', unit))} placeholder={t('First ({0})', unit)} />
        <NumberField className="input" decimal value={step ?? ''} onChange={setStep} aria-label={nameIn(t('Weight stack'), t('Step ({0})', unit))} placeholder={t('Step ({0})', unit)} />
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <NumberField className="input" decimal value={top ?? ''} onChange={setTop} aria-label={nameIn(t('Weight stack'), t('Up to ({0})', unit))} placeholder={t('Up to ({0})', unit)} />
        <Button onClick={fill} style={{ flex: '0 0 auto', width: 'auto' }}>{list.length ? t('Add these') : t('Fill in')}</Button>
      </div>
    </>
    {list.length > 0 && <Button variant="danger" onClick={() => save([])} style={{ marginBottom: 8 }}>{t('Clear the list')}</Button>}
    <div style={{ height: 10 }} />
  </>
}

// Mid-workout sheet behind the ⋯ menu's "Plate loading" — same values, same editor.
function BarWeightSheet({ exId, cfg, close }) {
  const ex = exOr(exId)
  return <>
    <h3>{t('Plate loading')}</h3>
    <div className={`muted small ${exerciseNameClass(ex)}`} style={{ marginBottom: 12 }}>{exerciseNameFor(ex)}</div>
    <BarWeightEditor ex={ex} cfg={cfg} extra={t('Applies to this exercise everywhere, not just this plan.')} />
    {canHaveStack(ex) && <><h4 className="sec">{t('Weight stack')}</h4><StackEditor ex={ex} /></>}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}
export const barWeightSheet = (exId, cfg) => ui().openSheet(close => <BarWeightSheet exId={exId} cfg={cfg} close={close} />)

// Plates, dumbbells and bars are kept per unit. With an exercise in the other unit (#657, lib/ex-unit.js)
// that unit's list is the one its rows load from, so the editor offers both: `[st, unit, switcher]`,
// `st` read as that unit, and the switch only while some exercise uses the other one.
function useListUnit() {
  const live = useStore(s => s.S)
  const home = profileUnit(live)
  const [unit, setUnit] = useState(home)
  const other = Object.values(live.exUnit || {}).some(v => (v?.unit === 'kg' || v?.unit === 'lb') && v.unit !== home)
  const switcher = other || unit !== home
    ? <Segmented className="seg-inline" value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
    : null
  return [unit === home ? live : { ...live, unit }, unit, switcher]
}

// Which gym a list belongs to (#808, lib/gym-inventory.js), and "Copy from" another gym's. Shown
// only with gyms set up; without them the lists are simply yours. `exId` narrows the copy to that
// exercise's machine stack, offered only from a gym that has one.
function GymOfList({ kind, exId = null }) {
  const S = useStore(s => s.S)
  const gym = activeGym(S)
  if (!gym) return null
  const others = gymsOf(S).filter(p => p.id !== gym.id && (exId == null || gymHasStack(S, p.id, exId)))
  const copy = from => confirmSheet({
    title: t('Copy from {0}?', gymLabel(from)), message: t('This replaces the list at {0}.', gymLabel(gym)), confirmText: t('Copy'),
    onConfirm: () => { update(s => { copyInventory(s, from.id, kind, { exId }) }); toast(t('Copied from {0}', gymLabel(from))) },
  })
  const pick = () => (others.length === 1 ? copy(others[0]) : menuSheet({
    title: t('Copy from'), items: others.map(o => ({ icon: 'house', label: gymLabel(o), onClick: () => copy(o) })),
  }))
  return <div className="row between gym-of-list" style={{ gap: 8, marginBottom: 10 }}>
    <span className="small muted"><Icon name="house" /> {t('At {0}', gymLabel(gym))}</span>
    {others.length > 0 && <button type="button" className="chip nocap" onClick={pick}>
      {others.length === 1 ? t('Copy from {0}', gymLabel(others[0])) : t('Copy from')}</button>}
  </div>
}

// The plates you own, as pairs per size, for the profile's unit (Settings → Equipment → Plates).
// The first edit copies the standard set into S.plates[unit] and changes one count in it, so the
// list you see is always the list the set rows load from. "Back to the standard set" empties the
// unit's list again. Both are stamped (lib/plates.js), so the last change wins a sync.
function PlateInventorySheet({ close }) {
  const [st, unit, switcher] = useListUnit()
  const own = ownsPlates(st)
  const setPairs = (w, n) => update(s => { s.plates = withPlatePairs({ unit, plates: s.plates }, w, n) })
  const reset = () => update(s => { s.plates = withStandardPlates({ unit, plates: s.plates }) })
  // A size of the gym's own (#886): 3 and 4 kg plates, 0.25 kg micro plates. It joins the list
  // with a rack's worth of pairs, to count down from, and a size of its own can be taken out again.
  const [draft, setDraft] = useState(null)
  const sizes = plateSizesFor(st)
  const addSize = () => {
    const w = Number(draft)
    if (!isPlateSize(w)) { toast(t('Plates come in steps of 0.25. Try another size.')); return }
    if (sizes.includes(w) && pairsOf(st, w) > 0) { toast(t('That size is already on the list.')); return }
    setPairs(w, DEFAULT_PAIRS)
    setDraft(null)
  }
  const removeSize = w => update(s => { s.plates = withoutPlateSize({ unit, plates: s.plates }, w) })
  return <>
    <h3>{t('Plates')}</h3>
    <GymOfList kind="plates" />
    {switcher}
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('Pairs of each size you own. Every set row loads from this list, so a home gym with one pair of 45s is never told to use two.')}
    </div>
    <div className="small muted" style={{ marginBottom: 6 }}>{t('Start from a preset')}</div>
    <div className="chips" role="group" aria-label={t('Start from a preset')} style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', marginBottom: 14 }}>
      {platePresetsFor(st).map(p => <button key={p.id} type="button" className={'chip nocap' + (activePlatePreset(st) === p.id ? ' on' : '')}
        aria-pressed={activePlatePreset(st) === p.id} onClick={() => update(s => { s.plates = withPlatePreset({ unit, plates: s.plates }, p.id) })}>{t(p.name)}</button>)}
    </div>
    {sizes.map(w => (
      <div className="row cfgrow" key={w} style={{ marginBottom: 6, alignItems: 'center', gap: 4 }}>
        <Stepper label={fmtPlate(w) + ' ' + unit} value={pairsOf(st, w)} step={1} decimal={false} unit={t('pairs')} onChange={n => setPairs(w, n)} />
        {!isStandardPlate(st, w) && <button type="button" className="iconbtn" aria-label={t('Remove {0}', fmtPlate(w) + ' ' + unit)}
          onClick={() => removeSize(w)}><Icon name="xmark" /></button>}
      </div>
    ))}
    <div className="row" style={{ gap: 8, margin: '10px 0 6px' }}>
      <NumberField className="input" decimal value={draft ?? ''} onChange={setDraft}
        aria-label={t('Another size ({0})', unit)} placeholder={t('Another size ({0})', unit)} onKeyDown={e => { if (e.key === 'Enter') addSize() }} />
      <Button icon="plus" onClick={addSize} style={{ flex: '0 0 auto', width: 'auto' }}>{t('Add')}</Button>
    </div>
    <div className="small dim" style={{ margin: '4px 0 14px' }}>
      {own ? t('Your own list for {0}.', unit) : t('The standard set, plenty of each. Change any count to make it yours.')}
    </div>
    {own && <Button onClick={reset} style={{ marginBottom: 8 }}>{t('Back to the standard set')}</Button>}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}
export const plateInventorySheet = () => ui().openSheet(close => <PlateInventorySheet close={close} />)

// The dumbbells you own, for the profile's unit (Settings → Equipment → Dumbbells, issue #376):
// a list of single bells, kept per unit like the plates (lib/dumbbells.js). With one, progression,
// deloads, warm-ups, drops and the stepper of every dumbbell lift land on these; an empty list
// puts them back on the increment. Tapping a weight takes it off, the field adds one, and the
// quick fill writes the usual rack for the unit to edit from. Every change is stamped.
function DumbbellInventorySheet({ close }) {
  const [st, unit, switcher] = useListUnit()
  const list = dumbbellsOf(st)
  const [draft, setDraft] = useState(null)
  const save = ws => update(s => { s.dumbbells = withDumbbells({ unit, dumbbells: s.dumbbells }, ws) })
  const none = ownsNoDumbbells(st)
  const setNone = on => update(s => { s.dumbbells = withNoDumbbells(s, on) })
  const add = () => {
    const w = cleanWeights([draft])[0]
    if (!w) { toast(t('Enter a valid weight')); return }
    save([...list, w])
    setDraft(null)
  }
  return <>
    <h3>{t('Dumbbells')}</h3>
    <GymOfList kind="dumbbells" />
    {switcher}
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('The weights you own, one bell each. Progression, deloads, warm-ups and the + and − buttons of dumbbell lifts land only on these.')}
    </div>
    {/* An empty list means "any weight", not "none", so owning none is its own switch (Discord,
        deamondo). On, the list has nothing to say and steps aside; it is kept for the day you buy a pair. */}
    <div className="list menu-list" style={{ marginBottom: 12 }}>
      <Row icon="dumbbell" title={t('I own no dumbbells')} subtitle={t('Dumbbell lifts stay out of the library, the picker and the Coach’s plans.')}>
        <Switch checked={none} onChange={setNone} />
      </Row>
    </div>
    {!none && <>
      {list.length > 0
        ? <div className="chips" style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', marginBottom: 12 }}>
          {list.map(w => <button key={w} className="chip on nocap" aria-label={t('Remove {0}', fmtPlate(w) + ' ' + unit)}
            onClick={() => save(list.filter(x => x !== w))}>{fmtPlate(w)} <Icon name="xmark" /></button>)}
        </div>
        : <div className="small dim" style={{ marginBottom: 12 }}>{t('No list yet, so dumbbell lifts step by their increment as usual.')}</div>}
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <NumberField className="input" decimal value={draft ?? ''} onChange={v => setDraft(v)}
          aria-label={t('Weight ({0})', unit)} placeholder={t('Weight ({0})', unit)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
        <Button icon="plus" onClick={add} style={{ flex: '0 0 auto', width: 'auto' }}>{t('Add')}</Button>
      </div>
      <WeightListPaste unit={unit} onAdd={ws => save([...list, ...ws])} />
      <div className="small muted" style={{ marginBottom: 6 }}>{t('Start from a preset')}</div>
      <div className="chips" role="group" aria-label={t('Start from a preset')} style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', marginBottom: 14 }}>
        {dumbbellPresetsFor(st).map(p => <button key={p.id} type="button" className={'chip nocap' + (activeDumbbellPreset(st) === p.id ? ' on' : '')}
          aria-pressed={activeDumbbellPreset(st) === p.id} onClick={() => save(dumbbellPresetWeights(st, p.id))}>{t(p.name)}</button>)}
      </div>
      {list.length > 0 && <Button variant="danger" onClick={() => save([])} style={{ marginBottom: 8 }}>{t('Clear the list')}</Button>}
    </>}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}
export const dumbbellInventorySheet = () => ui().openSheet(close => <DumbbellInventorySheet close={close} />)

// Your bars (Settings > Equipment, and the plate-loading editor): one weight per bar type for the
// profile's unit (S.barDefaults, lib/bar.js), for every exercise of that type without a bar of its
// own. A short 15 kg olympic bar is set here once instead of on every lift. Logged weights stay
// totals, so history keeps its meaning; only the plate math and the drop steps move.
function BarDefaultsSheet({ close }) {
  const [st, unit, switcher] = useListUnit()
  const set = (eq, w) => update(s => { s.barDefaults = withBarDefault({ unit, barDefaults: s.barDefaults }, eq, w) })
  const any = BAR_TYPES.some(eq => ownBarDefault(st, eq) !== null)
  const name = eq => { const n = t(eq); return n.charAt(0).toLocaleUpperCase() + n.slice(1) }
  return <>
    <h3>{t('Your bars')}</h3>
    <GymOfList kind="barDefaults" />
    {switcher}
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('What the bars at your gym weigh. Plates are counted from this bar unless an exercise has its own. Logged weights stay totals.')}
    </div>
    {BAR_TYPES.map(eq => {
      const w = barTypeWeight(st, eq)
      const builtIn = defaultBarWeight(eq, unit)
      return <div key={eq} style={{ marginBottom: 12 }}>
        <div className="row cfgrow" style={{ marginBottom: 6 }}>
          <Stepper label={name(eq) + ' (' + unit + ')'} value={w} step={unit === 'lb' ? 5 : 2.5} onChange={v => set(eq, v)} />
        </div>
        <div className="chips" style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto' }}>
          {[...new Set([builtIn, ...barPicks(unit)])].map(p => <button key={p} className={'chip nocap' + (w === p ? ' on' : '')}
            aria-pressed={w === p} aria-label={nameIn(name(eq), fmtNum(p) + ' ' + unit)} onClick={() => set(eq, p)}>{fmtNum(p) + ' ' + unit}</button>)}
        </div>
      </div>
    })}
    <div className="small dim" style={{ margin: '4px 0 14px' }}>
      {t('Most lifts in the library use “{0}”, a few use “{1}”. A short bar for all of them means setting both.', name('barbell'), name('olympic barbell'))}
    </div>
    {any && <Button onClick={() => update(s => { s.barDefaults = withStandardBars({ unit, barDefaults: s.barDefaults }); if (!Object.keys(s.barDefaults).length) delete s.barDefaults })} style={{ marginBottom: 8 }}>{t('Back to the standard bars')}</Button>}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}
export const barDefaultsSheet = () => ui().openSheet(close => <BarDefaultsSheet close={close} />)

/* ============================ exercise detail ============================ */
// Estimated 1RM for one exercise (issue #18): what the log already implies, plus a calculator
// for a set you have not done — so the number is reachable before there is any history.
export function OneRM({ ex }) {
  const st = exView(useStore(s => s.S), ex.id)
  const best = best1RM(st, ex.id)
  const [w, setW] = useState(best ? best.w : (st.exWeights[ex.id] || {}).w || 20)
  const [r, setR] = useState(best ? best.r : 5)
  const est = estimate1RM(w, r, formulaOf(st))
  return <>
    <h4 className="sec">{t('Estimated 1RM')}</h4>
    {best && <div className="small" style={{ marginBottom: 8 }}>
      {t('From your log:')} <b className="accent">{fmtNum(best.est)} {st.unit}</b>
      <span className="dim"> · {t('{0} × {1} on {2}', fmtWeight(best.w, st.unit), best.r, fmtDate(best.d, true))}</span>
    </div>}
    <div className="row cfgrow" style={{ marginBottom: 10 }}>
      <Stepper label={t('Weight ({0})', st.unit)} of={t('Estimated 1RM')} value={w} step={2.5} onChange={setW} />
      <Stepper label={t('Reps')} of={t('Estimated 1RM')} value={r} step={1} decimal={false} onChange={setR} />
    </div>
    <div className="row between" style={{ marginBottom: 4 }}>
      <span className="muted small">{t('Estimate')}</span>
      <b className="accent" style={{ fontSize: 'var(--fs-title3)' }}>{est === null ? '–' : fmtNum(est) + ' ' + st.unit}</b>
    </div>
    <div className="small dim">{est === null
      ? t('Enter a weight and 1–{0} reps. Beyond that it’s basically guesswork.', REP_CAP)
      : formulaOf(st) === 'weighted'
        ? t('A blend of seven formulas: calculated from one set, not a tested max.')
        : t('{0} formula: calculated from one set, not a tested max.', FORMULA_NAMES[formulaOf(st)])}</div>
  </>
}

// A muscle the catalogue credits with nothing (a bench press's biceps, #359) is not one it trains,
// so it is not shown as a tag either; "By muscle" already leaves the exercise out.
const trainedBy = ex => {
  const weights = muscleWeightsOf(ex)
  return name => {
    const slug = canonicalMuscle(name)
    return slug != null && (weights[slug] || 0) !== 0
  }
}
// The detail page's tags, in order: equipment, body part, then every involved muscle,
// primaries first. A word says once what it says: the body part "Chest" and the main muscle
// "Chest" of a bench press were two tags (QA 10-06), and a helper never repeats a main muscle.
// Each involved muscle's share of the exercise's total stimulus: the weights are
// normalised so the involved muscles add up to 100 %.
export function detailTags(ex) {
  const weights = muscleWeightsOf(ex)
  const total = Object.values(weights).reduce((sum, w) => sum + ((w || 0) > 0 ? (w || 0) : 0), 0)
  const pctOf = slug => total > 0 ? Math.round(((weights[slug] || 0) / total * 100)) + '%' : '0%'
  const seen = new Set()
  const out = []
  // `key` lets a label that carries extra text (a percentage) still dedupe on the
  // underlying word, so "Chest 100 %" and "Chest 40 %" never both appear.
  const add = (label, extra, key) => {
    const k = String(key != null ? key : label || '').trim().toLocaleLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    out.push({ key: out.length, label: capFirst(label), ...extra })
    return true
  }
  // 1) equipment, 2) body part (with the muscle's percentage folded in when the two are the
  //    same word, like "Chest"/"Chest"), 3) every involved muscle, primaries first.
  add(t(ex.eq), { icon: 'kettlebell' })
  const bpSlug = canonicalMuscle(ex.bp)
  const sameWord = bpSlug != null && t(ex.bp).trim().toLocaleLowerCase() === t(MUSCLE_NAME[bpSlug] || bpSlug).trim().toLocaleLowerCase()
  const bpPct = sameWord && bpSlug && (weights[bpSlug] || 0) !== 0 ? ' ' + pctOf(bpSlug) : ''
  add(t(ex.bp) + bpPct, { acc: true }, t(ex.bp))

  // One muscle list for the tag limit: primaries then supporting muscles, at most three tags
  // in total ("Other" counts as one). Three or fewer muscles all get their own tag; more fold
  // the rest into "Other". Marginal rounding keeps the visible percentages within ±1 of 100.
  const all = []
  const pushed = new Set()
  const push = (raw, primary) => {
    const slug = canonicalMuscle(raw)
    if (!slug) return
    const label = t(MUSCLE_NAME[slug] || slug)
    const key = label.toLocaleLowerCase()
    if (pushed.has(key)) return
    if (!((weights[slug] || 0) > 0)) return
    pushed.add(key)
    all.push({ slug, label, primary })
  }
  if (ex.bp === 'cardio' && (weights['cardiovascular system'] || 0) > 0) push('cardiovascular system', true)
  for (const s of (ex.primaries?.length ? ex.primaries : (ex.tg ? [ex.tg] : []))) push(s, true)
  for (const s of (ex.secondaries?.length ? ex.secondaries : smOf(ex))) push(s, false)
  const shown = all.length > 3 ? all.slice(0, 2) : all.slice(0, 3)
  const rest = all.slice(shown.length)
  for (const m of shown) add(m.label + ' ' + pctOf(m.slug), m.primary ? { icon: 'figureStrength' } : undefined, m.label)
  if (rest.length) {
    let restWeight = 0
    for (const m of rest) restWeight += (weights[m.slug] || 0)
    const restPct = total > 0 && restWeight > 0 ? Math.round(restWeight / total * 100) : 0
    if (restPct > 0) {
      add(t('Other') + ' ' + restPct + '%', {
        other: rest.map(m => ({ slug: m.slug, label: capFirst(m.label), pct: pctOf(m.slug) })),
      })
    }
  }
  return out
}

// The star beside an exercise's name: the detail sheet and the sheet a picked exercise opens in
// (adding one mid-workout, #1006), so a favourite can be made right where you meet the exercise.
export function FavButton({ id }) {
  const fav = useStore(s => isFav(s.S, id))
  const flipFav = () => {
    let on = false
    update(s => { on = toggleFav(s, id) })
    toast(on ? t('Added to favourites') : t('Removed from favourites'))
  }
  return <button type="button" className={'iconbtn fav-btn' + (fav ? ' on' : '')} aria-pressed={fav}
    aria-label={fav ? t('Remove from favourites') : t('Add to favourites')} onClick={flipFav}>
    <Icon name={fav ? 'starFill' : 'star'} />
  </button>
}

// ExerciseDetail is exercise-detail-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const ExerciseDetail = lazySheet(() => import('./exercise-detail-sheet.jsx'))
export const exerciseDetailSheet = ex => ui().openSheet(close => <ExerciseDetail ex={ex} close={close} />)

// Long press (or right-click) on an exercise row: the lifted preview with its actions
// (components/ContextPreview.jsx, loaded on the first hold). `onAdd` is a picker's own Add.
export const exercisePeekSheet = (ex, onAdd) => previewExercise(ex, onAdd)
// What the preview reads, handed over from here so its lazy chunk pulls none of these modules
// out of the startup chunks they already live in (scripts/check-startup-budget.mjs).
setPreviewKit(() => ({ isFav, toggleFav, bestSetFor, MUSCLE_NAME, glyphOf, speedUnitOf, nav, Thumb, isCustomEx, exOr, setLabel, exLine, viewTarget, exUnitOf, haptic, Icon, useStore, useUI, t, exerciseNameFor, exerciseNameClass, exerciseNameText, fmtDaysAgo, useEffect, useRef, useState, addToRoutineSheet, exerciseDetailSheet, duplicateExercise, startFlow, shareRoutineSheet }))

// Hold ~0.45 s (or right-click) to open the quick look. Moving the finger (a scroll) cancels it, and the tap
// that ends a hold does not also open the row: consumed() says so once.
export function useHoldToPeek(open) {
  const s = useRef({ t: 0, x: 0, y: 0, fired: false })
  const cancel = () => clearTimeout(s.current.t)
  const bind = e => ({
    onPointerDown: ev => {
      if (ev.button > 0) return
      Object.assign(s.current, { x: ev.clientX, y: ev.clientY, fired: false }); cancel()
      s.current.t = setTimeout(() => { s.current.fired = true; open(e) }, 450)
    },
    onPointerMove: ev => { if (Math.hypot(ev.clientX - s.current.x, ev.clientY - s.current.y) > 10) cancel() },
    onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel,
    onContextMenu: ev => { ev.preventDefault(); cancel(); s.current.fired = true; open(e) },
  })
  const consumed = () => { const f = s.current.fired; s.current.fired = false; return f }
  return [bind, consumed]
}

/** A copy of `ex` among your own exercises (lib/exercise-copy.ts), then its edit form to name it. */
export function duplicateExercise(ex) {
  const copy = exerciseCopy(S(), ex, exerciseNameText(ex))
  update(s => { (s.customEx = s.customEx || []).push(copy) })
  // The picture of a copy of your own is the same stored file: nothing to upload again.
  toast(t('“{0}” created', copy.n))
  customExSheet(EXIDX[copy.id] || copy, undefined, undefined, true)
  return copy
}

/* ============================ exercise history ============================ */
// What you did on this exercise before, reachable mid-workout (issue #43): the curve first,
// then the last sessions set by set, so the question "what did I do last month" is answered
// without leaving the workout for Stats. Derived once per log change — the sheet re-renders on
// every store tick while a session runs, and LineChart drops its hover whenever `points`
// changes identity, so a series rebuilt per render would lose the tooltip under your finger.
// ExerciseHistory is exercise-history-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const ExerciseHistory = lazySheet(() => import('./exercise-history-sheet.jsx'))
// The rep-record table of the history sheet. Rows with nothing logged and nothing estimated stay
// out; "possible" is shown only where it is more than what you have done.
export function RepRecords({ rows, unit, assisted }) {
  const shown = rows.filter(r => r.best || r.possible)
  if (!shown.length) return null
  return <>
    <h4 className="sec">{t('Rep records')}</h4>
    <table className="reptable">
      <thead><tr><th scope="col">{t('Reps')}</th><th scope="col">{t('Best')}</th><th scope="col">{!assisted && t('Possible')}</th></tr></thead>
      <tbody>{shown.map(r => <tr key={r.r}>
        <th scope="row">{r.r}</th>
        <td>{r.best ? <><b>{fmtNum(r.best.w)} {unit}</b> <span className="dim">{fmtDate(r.best.d, true)}</span></> : <span className="dim">–</span>}</td>
        <td className="dim">{!assisted && r.possible && (!r.best || r.possible > r.best.w) ? isoRun(`${r.r} × ${fmtNum(r.possible)} ${unit}`) : ''}</td>
      </tr>)}</tbody>
    </table>
    {!assisted && shown.some(r => r.possible) && <div className="small dim" style={{ marginTop: 4 }}>{t('Possible: what your best estimated 1RM says you could do for that many reps.')}</div>}
  </>
}
export const exerciseHistorySheet = exId => ui().openSheet(close => <ExerciseHistory exId={exId} close={close} />)

/* ============================ add to routine ============================ */
// One routine or several (#1466, thanks @devcoons, whose #1134 had the idea of copying an
// exercise between routines): tap the routines to tick them, then one settings sheet, and the
// same sets, reps and weight go into each. New routine still starts one straight away.
function AddToRoutine({ ex, close }) {
  const st = useStore(s => s.S)
  const [picked, setPicked] = useState([])
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const addNew = () => {
    close()
    exConfigSheet(ex, null, cfg => {
      const r = { id: uid(), name: t('New routine'), emoji: DEFAULT_GLYPH, ex: [{ id: ex.id, ...cfg }] }
      update(s => { s.routines.push(r) })
      toast(t('“{0}” added to {1}', exerciseNameText(ex), r.name))
      nav('/plan/r/' + r.id)
    }, null, null)
  }
  const next = () => {
    // In the order of the plan, not the order they were ticked.
    const ids = st.routines.map(r => r.id).filter(id => picked.includes(id))
    if (!ids.length) return
    close()
    exConfigSheet(ex, null, cfg => {
      update(s => { for (const r of s.routines) if (ids.includes(r.id)) r.ex.push({ id: ex.id, ...structuredClone(cfg) }) })   // a copy each: an edit to one slot later must not reach the others
      const names = S().routines.filter(r => ids.includes(r.id)).map(r => r.name)
      if (names.length) toast(t('“{0}” added to {1}', exerciseNameText(ex), names.join(', ')))
    }, null, ids.length === 1 ? st.routines.find(x => x.id === ids[0]) : null)
  }
  return <>
    <h3 className={exerciseNameClass(ex)}>{t('Add “{0}”', exerciseNameFor(ex))}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Pick one routine or more. Sets, reps and weight come next.')}</div>
    <div className="list">
      {st.routines.map(r => {
        const on = picked.includes(r.id)
        return <div key={r.id} className="item" {...tappable(() => toggle(r.id))} role="checkbox" aria-checked={on}>
          <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
          <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
          {r.ex.some(e => e.id === ex.id) && <span className="tag">{capFirst(t('already in'))}</span>}
          <Icon name={on ? 'checkCircle' : 'plus'} className="chev" style={on ? { color: 'var(--acc)' } : undefined} />
        </div>
      })}
      <div className="item" {...tappable(addNew)}><span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name="plusCircle" /></span>
        <div className="grow"><div className="tt">{t('New routine')}</div><div className="ss">{t('Create one and start with this exercise')}</div></div><Icon name="plus" className="chev" /></div>
    </div>
    {/* pinned: with many routines a tap only ticks, and Next fell below the fold (#1967) */}
    {st.routines.length > 0 && <div className="mk-foot"><Button variant="primary" disabled={!picked.length} onClick={next}>{t('Next')}</Button></div>}
  </>
}
export const addToRoutineSheet = ex => ui().openSheet(close => <AddToRoutine ex={ex} close={close} />)

/* ============================ custom exercises (issue #11) ============================ */
// Name + body part is all it takes — the exercise then behaves like any built-in one
// (planning, logging, PRs, stats). A photo, GIF or video of your own, and a link to a video or
// guide, are optional (components/CustomMediaField.jsx): the state keeps a small reference to the
// file, never the file itself, and the link is cleaned on save and again whenever it is opened.
function CustomExForm({ existing, prefill, onDone, close, copy = false }) {
  const nameRef = useRef(null)
  const onNameFocus = useSheetKeyboard(nameRef)
  const [n, setN] = useState(existing ? existing.n : (prefill || ''))
  const [aliases, setAliases] = useState(() => normalizeAliases(existing?.aliases).join(', '))
  const [aliasesOpen, setAliasesOpen] = useState(false)
  const [bp, setBp] = useState(existing ? existing.bp : '')
  const [eq, setEq] = useState(existing ? (existing.eq || '') : '')
  // Your own kit it needs (#323): it then shows only at gyms whose profile has it.
  const [kit, setKit] = useState(() => kitOf(existing))
  const knownKitList = knownKit(useStore.getState().S)
  const storedEq = existing && typeof existing.eq === 'string' && existing.eq && !ALL_EQUIPMENT.includes(existing.eq) ? existing.eq : null
  const [desc, setDesc] = useState(existing ? (existing.desc || '') : '')
  const [media, setMedia] = useState(() => mediaOf(existing))
  // Whether this form changed the media at all. An edit that did not touch it writes back what the
  // exercise had, byte for byte: a ref from a newer version of the app (a codec or type this one
  // does not know) reads as nothing here, and re-normalizing it on a rename would delete it on
  // every device.
  const [mediaTouched, setMediaTouched] = useState(false)
  const [url, setUrl] = useState(existing && typeof existing.url === 'string' ? existing.url : '')
  const onMedia = patch => {
    if ('media' in patch) { setMedia(patch.media); setMediaTouched(true) }
    if ('url' in patch) setUrl(patch.url)
  }
  // Saved before the 1.4.5 split (#638, no `mv: 2`): "Lats & upper back" was one muscle, so it
  // opens as both. A plain "Shoulders" stays as it is, a chip of its own until it is swapped for a head.
  const legacyEx = !!existing && existing.mv !== MUSCLE_MODEL
  const fromLegacy = list => (legacyEx ? [...new Set(list.flatMap(m => (m === 'upper-back' ? ['lats', 'upper-back'] : [m])))] : list)
  const [primaries, setPrimaries] = useState(() => {
    if (existing && Array.isArray(existing.primaries) && existing.primaries.length) return fromLegacy([...existing.primaries])
    if (existing?.bp === 'cardio') return ['cardiovascular system']
    const norm = hasExplicitMuscleMetadata(existing || {}) ? muscleGroupsOf(existing || {}) : []
    return norm.length ? [norm[0]] : []
  })
  const [secondaries, setSecondaries] = useState(() => {
    if (existing && Array.isArray(existing.primaries) && existing.primaries.length) return fromLegacy([...(existing.secondaries || [])])
    const norm = hasExplicitMuscleMetadata(existing || {}) ? muscleGroupsOf(existing || {}) : []
    return norm.slice(1)
  })
  // Every primary chip this sheet saw a tap on, in that order. `primaries` alone cannot say what the
  // user reached for first: an existing exercise seeds it in the map's order, because that is how the
  // muscles are stored. The taps are the only record of the user's own order, and they decide the
  // target when the one the exercise had is un-ticked.
  const [primaryTaps, setPrimaryTaps] = useState([])
  // The map's muscles, plus the whole shoulder while an older exercise still names it.
  const chipMuscles = [...primaries, ...secondaries].includes('deltoids') ? inMuscleOrder([...MUSCLES, 'deltoids']) : MUSCLES
  const togglePrimary = value => {
    setPrimaryTaps(current => [...current, value])
    setPrimaries(current => current.includes(value) ? current.filter(m => m !== value) : [...current, value])
  }
  const toggleSecondary = value => setSecondaries(current => current.includes(value) ? current.filter(m => m !== value) : [...current, value])
  const save = () => {
    const name = n.trim()
    if (!name) { toast(t('Give it a name')); return }
    if (!bp) { toast(t('Pick a body part')); return }
    if (!eq) { toast(t('Pick equipment')); return }
    // An exercise kept under its own name is not a duplicate, even when the catalogue has one
    // spelled the same (an imported "trap bar deadlift"): only a new or changed name is checked.
    const renamed = !existing || name.toLowerCase() !== String(existing.n || '').trim().toLowerCase()
    const dup = renamed && allExercises(S()).find(e => e.n.toLowerCase() === name.toLowerCase() && e.id !== (existing || {}).id)
    if (dup) { toast(t('“{0}” already exists', dup.n)); return }
    const d = desc.trim().slice(0, 1000)
    // An empty field removes the link; anything else has to be a web address.
    const link = url.trim() ? cleanUrl(url) : null
    if (url.trim() && !link) { toast(t('That link is not a web address')); return }
    const keepMedia = !!existing && !mediaTouched
    const ref = keepMedia ? null : normalizeMediaRef(media)
    // Stored in the map's order, not the order the chips were tapped in — the tags on the exercise
    // used to shuffle with every edit.
    const prim = bp === 'cardio' ? ['cardiovascular system'] : inMuscleOrder(primaries)
    const sm = inMuscleOrder(secondaries.filter(m => !prim.includes(m)))
    const groups = [...prim, ...sm]
    // The one-word target (the library row, the picker, the Muscles view) is not the sorted list's
    // head — a hip thrust with Traps as an extra primary is not a Traps exercise. It is the primary
    // tapped first, and an edit keeps the exercise's target as long as that muscle is still a primary.
    // Once that muscle is gone the next answer is the first one tapped here that survived — a tap that
    // only turned a chip off says nothing and is skipped with it. The sorted list is the last resort,
    // for the user who drops the target and adds nothing in its place.
    const tg = (existing && prim.includes(existing.tg)) ? existing.tg : (primaryTaps.find(m => prim.includes(m)) || prim[0] || '')
    let id = existing && existing.id
    const extra = c => {
      c.aliases = normalizeAliases(aliases)
      if (kit.length) c.kit = kit; else delete c.kit
      if (!keepMedia) { if (ref) c.media = ref; else delete c.media }
      if (link) c.url = link; else delete c.url
    }
    if (existing) update(s => { const c = (s.customEx || []).find(x => x.id === id); if (c) {
      c.n = name; c.bp = bp; c.desc = d; c.tg = tg; c.sm = sm; c.muscleGroups = groups; c.primaries = prim; c.secondaries = sm; c.eq = eq
      c.mv = MUSCLE_MODEL
      extra(c)
    } })
    else {
      id = 'c' + uid()
      update(s => { const c = { id, n: name, bp, desc: d, tg, sm, muscleGroups: groups, primaries: prim, secondaries: sm, eq, custom: true, mv: MUSCLE_MODEL }; extra(c); (s.customEx = s.customEx || []).push(c) })
    }
    // The file goes to the server now rather than after the state's own debounce: another device
    // that sees the reference first shows a tile until it arrives.
    if (ref) syncMedia({ force: true })
    close()
    toast(existing ? t('Saved') : t('“{0}” created', name))
    onDone && onDone(EXIDX[id])
  }
  return <>
    {/* A copy just made (duplicateExercise) is saved already, but to the person it is a new one. */}
    <h3>{copy ? t('New copy') : existing ? t('Edit custom exercise') : t('Create your own exercise')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Name it and pick a body part. It works just like any other exercise.')}</div>
    <input ref={nameRef} className="input" data-tour="cx-name" placeholder={t('Exercise name')} maxLength={80} value={n} onFocus={onNameFocus} onChange={e => setN(e.target.value)} />
    {aliasesOpen ? <ExerciseAliasesField value={aliases} onChange={setAliases} autoFocus />
      : <div><ExerciseAliasesLink names={normalizeAliases(aliases)} onOpen={() => setAliasesOpen(true)} /></div>}
    <div className="chips" data-tour="cx-bp" style={{ margin: '12px 0' }}>
      {BODYPARTS.map(b => <button key={b} className={'chip' + (bp === b ? ' on' : '')} onClick={() => setBp(b)}>{capFirst(t(b))}</button>)}
    </div>
    <div className="chips" data-tour="cx-eq" style={{ margin: '12px 0' }}>
      {ALL_EQUIPMENT.map(k => (<button key={k} className={'chip' + (eq === k ? ' on' : '')} onClick={() => setEq(k)}><EquipIcon eq={k} />{capFirst(t(k))}</button>))}
      {/* An imported exercise can carry equipment the list does not have (`custom` from a CSV or
          Hevy import). It stays a chip of its own, picked, so Save does not stop on "Pick equipment". */}
      {storedEq && <button key={storedEq} className={'chip' + (eq === storedEq ? ' on' : '')} onClick={() => setEq(storedEq)}>{capFirst(t(storedEq))}</button>}
    </div>
    <KitChips value={kit} onChange={setKit} known={knownKitList} label={t('Needs your own kit (optional)')} />
    {bp && <>
      {bp !== 'cardio' && <MultiSelectRow title={t('Primary muscle groups')} sheetTitle={t('Primary muscle groups')}
        values={primaries}
        options={chipMuscles.map(m => ({ value: m, label: t(MUSCLE_NAME[m]) }))}
        onToggle={togglePrimary} noneLabel={t('No explicit muscle group')} doneLabel={t('Done')} />
      }
      <MultiSelectRow title={t('Additional muscle groups')} sheetTitle={t('Additional muscle groups')}
        values={secondaries}
        options={chipMuscles.filter(m => !primaries.includes(m)).map(m => ({ value: m, label: t(MUSCLE_NAME[m]) }))}
        onToggle={toggleSecondary} noneLabel={t('No explicit muscle group')} doneLabel={t('Done')} />
    </>}
    {bp === 'cardio' && <div className="small dim row" style={{ marginBottom: 10, gap: 5 }}><Icon name="figureRun" style={{ fontSize: 'var(--fs-footnote)' }} />{t('Cardio exercises log time + speed instead of weight × reps.')}</div>}
    <textarea className="input" rows={4} maxLength={1000} placeholder={t('Description (optional): setup, cues, anything you want to remember')}
      style={{ margin: '4px 0 14px' }} value={desc} onChange={e => setDesc(e.target.value)} />
    <div data-tour="cx-media"><CustomMediaField media={media} url={url} onChange={onMedia} /></div>
    <div style={{ height: 14 }} />
    <Button variant="primary" data-tour="cx-save" onClick={save}>{existing ? t('Save') : t('Create exercise')}</Button>
    {existing && <><div style={{ height: 8 }} /><Button variant="danger" icon="trash" onClick={() => { close(); deleteCustomEx(existing) }}>{t('Delete exercise')}</Button></>}
  </>
}
export const customExSheet = (existing, onDone, prefill, copy = false) => ui().openSheet(close => <CustomExForm existing={existing} prefill={prefill} onDone={onDone} close={close} copy={copy} />)

export function deleteCustomEx(ex, afterDelete) {
  if (S().active?.entries.some(e => e.id === ex.id)) { toast(t('Finish your current workout first')); return }
  withUndo(t('Exercise deleted'), () => {
    const gone = { ex: null, at: -1, routines: [], weight: undefined, fav: -1 }
    update(s => {
      // Keep display and muscle metadata in history before the custom catalogue row disappears.
      const snapshot = exerciseMuscleSnapshot(ex)
      s.workouts.forEach(w => w.entries.forEach(e => {
        if (e.id !== ex.id) return
        e.n = ex.n
        if (!e.muscleSnapshot || !Object.keys(e.muscleSnapshot).length) e.muscleSnapshot = snapshot
      }))
      s.customEx = s.customEx || []
      gone.at = s.customEx.findIndex(x => x.id === ex.id)
      if (gone.at >= 0) gone.ex = structuredClone(s.customEx[gone.at])
      s.customEx = s.customEx.filter(x => x.id !== ex.id)
      s.routines.forEach(r => {
        const had = structuredClone(r.ex)
        r.ex = r.ex.filter(e => e.id !== ex.id); cleanupSg(r.ex)
        if (r.ex.length !== had.length) gone.routines.push({ id: r.id, had, after: JSON.stringify(r.ex) })
      })
      gone.weight = s.exWeights[ex.id]
      delete s.exWeights[ex.id]
      s.favEx = s.favEx || []
      gone.fav = s.favEx.indexOf(ex.id)
      s.favEx = s.favEx.filter(id => id !== ex.id)
    })
    return gone
  }, gone => update(s => {
    if (gone.ex && !(s.customEx || []).some(x => x.id === ex.id)) { s.customEx = s.customEx || []; s.customEx.splice(Math.min(gone.at, s.customEx.length), 0, gone.ex) }
    for (const g of gone.routines) {
      const r = s.routines.find(x => x.id === g.id)
      if (!r) continue
      // Exactly as it was while nothing else touched the list; otherwise the slots go back at their places.
      if (JSON.stringify(r.ex) === g.after) r.ex = g.had
      else g.had.forEach((slot, i) => { if (slot.id === ex.id && !r.ex.some(x => x.id === ex.id)) r.ex.splice(Math.min(i, r.ex.length), 0, slot) })
    }
    if (gone.weight !== undefined) s.exWeights[ex.id] = gone.weight
    if (gone.fav >= 0 && !s.favEx.includes(ex.id)) s.favEx.splice(Math.min(gone.fav, s.favEx.length), 0, ex.id)
  }))
  afterDelete && afterDelete()
}

// Merge into… (#656): pick the exercise this one's history goes to, see what moves, confirm; the
// toast's Undo puts it all back (lib/exercise-merge.js).
export function mergeExerciseFlow(ex, afterMerge) {
  if (S().active?.entries.some(e => e.id === ex.id)) { toast(t('Finish your current workout first')); return }
  const name = exerciseNameText(ex)
  const picker = exercisePicker(target => {
    picker.close()
    const live = S()
    const why = mergeBlocked(live, ex.id, target.id)
    if (why) { toast(t(why)); return }
    const p = mergePreview(live, ex.id, target.id)
    const into = exerciseNameText(target)
    const moves = [
      p.workouts && tn('{0} workout', '{0} workouts', p.workouts),
      p.routines && tn('{0} routine', '{0} routines', p.routines),
      p.programmes && tn('{0} programme', '{0} programmes', p.programmes),
    ].filter(Boolean)
    confirmSheet({
      title: t('Merge into “{0}”?', into),
      message: [
        moves.length ? t('{0} move to “{1}”, with every set, note and record.', moves.join(', '), into) : t('Nothing is logged or planned with it yet.'),
        p.custom ? t('Then “{0}” is deleted.', name) : t('Then “{0}” is hidden from your lists, and searching for it finds “{1}”.', name, into),
      ].join(' '),
      confirmText: t('Merge'),
      onConfirm: () => {
        let undo = null
        try { update(s => { undo = mergeExercise(s, ex.id, target.id, { names: [name] }).undo }) } catch (e) { toast(t(e.message)); return }
        afterMerge && afterMerge()
        ui().toast(t('Merged into “{0}”', into), { action: t('Undo'), onAction: () => { if (undo) update(s => undoMerge(s, undo)) } })
      },
    })
  }, { title: t('Merge into…'), actionIcon: 'merge' })
}

/* ============================ exercise picker ============================ */
// Exercises already used in your routines or past workouts (for the "Chosen" filter + a marker).
export function usageMap(st) {
  const u = {}
  st.routines.forEach(r => r.ex.forEach(e => { u[e.id] = (u[e.id] || 0) + 1 }))
  st.workouts.forEach(w => w.entries.forEach(e => { u[e.id] = (u[e.id] || 0) + 1 }))
  return u
}
// The swap pickers' own scope (#473): exercises sharing the swapped exercise's target muscle.
export const SAME = '≈'
// ExercisePicker is exercise-picker-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const ExercisePicker = lazySheet(() => import('./exercise-picker-sheet.jsx'))
// `title` names what the pick is for when it is not an add — the routine editor's Replace (#110).
// `like` is the exercise a swap or a replace is away from: the picker then opens on the ones that
// train the same muscle, same equipment first (#473), with suggested substitutes on top and a gym
// choice that filters only this list (#674).
// `backups`: the slot's planned substitutes (lib/routine-backups.js), listed first in a swap.
export const exercisePicker = (onPick, { title, like, actionIcon, backups, askCoach } = {}) => ui().openSheet(close => <ExercisePicker onPick={onPick} title={title} like={like} actionIcon={actionIcon} backups={backups} askCoach={askCoach} close={close} />)

/** Start a safe swap for one exact active-workout occurrence. */
// `opts.askCoach`: offered at the top of the picker when the Coach can answer (#1003).
export function swapActiveWorkoutExercise(index, { askCoach } = {}) {
  const active = S().active
  if (!active?.entries?.[index]) return

  // The "+" on a picker row commits with the default config, exactly as it does in the add
  // flows; tapping the row still opens the config sheet first.
  // Worded for the session, not the routine: a swap changes today's workout only.
  // One of the slot's planned backups opens at its plan (its own, #978, else the slot's), the way
  // the ⋯ menu's one-tap swap does.
  const asBackup = ex => {
    const cur = S().active?.entries?.[index]
    return cur && (cur.target?.subs || []).includes(ex.id)
      ? backupSlotConfig({ ...plannedConfigOf(cur), id: cur.id }, ex.id, S(), cur.rid, id => !!EXIDX[id])
      : null
  }
  // Anything else keeps the slot's planned sets, reps and rest where the kind of work matches,
  // at its own weight (lib/swap-plan.ts, Discord).
  const freeSwap = ex => {
    const cur = S().active?.entries?.[index]
    return freeSwapConfig(cur ? { ...plannedConfigOf(cur), id: cur.id } : null, ex.id, S())
  }
  const picker = exercisePicker((ex, quick) => quick ? swapTo(ex, asBackup(ex) || freeSwap(ex)) : exConfigSheet(ex, null, cfg => swapTo(ex, cfg), null, null, asBackup(ex) || freeSwap(ex), null, t('Use in this workout'), { freestyle: (S().routines || []).some(r => r.id === active.entries[index].rid) ? false : 'add' }), { title: t('Swap exercise'), like: active.entries[index].id, backups: active.entries[index].target?.subs, askCoach })
  function swapTo(ex, cfg) {
    // The picker is a chooser here, not a stack you keep adding from: one swap, then back to
    // the workout. (The add flow deliberately leaves it open.)
    picker.close()
    commitActiveSwap(index, ex, cfg)
  }
}

/**
 * One tap from the exercise's ⋯ menu (#649): a planned backup takes the slot with the slot's own
 * plan, and the exercise it replaces becomes its first backup (backupSlotConfig).
 */
export function swapActiveWorkoutToBackup(index, backupId) {
  const st = S()
  const current = st.active?.entries?.[index]
  const ex = EXIDX[backupId]
  if (!current || !ex || backupId === current.id) return
  const cfg = backupSlotConfig({ ...plannedConfigOf(current), id: current.id }, backupId, st, current.rid, id => !!EXIDX[id])
  commitActiveSwap(index, ex, cfg)
}

function commitActiveSwap(index, ex, cfg) {
  const st = S()
  const current = st.active?.entries?.[index]
  if (!current) return
  // A swap is an in-place substitution — routine identity is unchanged, so the replacement
  // keeps the slot's own `rid` and reads its prescription from that routine (not a
  // session-wide one). A slot with no `rid` is freestyle.
  const slotRoutine = current.rid ? st.routines.find(r => r.id === current.rid) : null
  // Same rows the add flow builds (buildSessionEntry).
  const built = buildSessionEntry(st, ex.id, cfg, slotRoutine, current)
  const replacement = {
    id: ex.id,
    ...built,
    ...(current.rid ? { rid: current.rid } : {}),
    // A slot kept out of progression stays out once swapped. Replaced in place the entry keeps
    // it anyway; inserted beside logged sets, the replacement would otherwise count as a
    // regular session of the new exercise. Only a deload or rehab slot is built without a
    // prescription (above): one kept out by hand keeps the marker and its Undo on the card,
    // and an Undo must leave numbers that are right to count.
    ...(current.noProg === true ? { noProg: true } : {}),
  }

  const apply = options => {
    // A timed callback closes over entry/set indexes. Invalidate it before the selected
    // occurrence can be replaced or a new entry shifts those indexes.
    ui().stopWork()
    let swapped = null
    update(state => { swapped = swapActiveExercise(state.active, index, replacement, options) }, true)
    // The rest keeps running through a swap (Discord, tharun_01: the countdown and Skip went
    // away until the next set). Only its pointer follows the entries: an insert shifts the
    // ones after it, and a rest whose own set was just replaced in place no longer has that row.
    const rest = ui().timer
    if (swapped && rest && rest.forIdx != null) {
      if (swapped.inserted && rest.forIdx >= swapped.index) useUI.setState({ timer: { ...rest, forIdx: rest.forIdx + 1 } })
      else if (!swapped.inserted && rest.forIdx === swapped.index && rest.forSet != null) {
        const { forSet, ...kept } = rest
        useUI.setState({ timer: kept })
      }
    }
  }
  const logged = (current.sets || []).some(hasCompletedWork)
  if (!logged) { apply(); return }

  if (current.sg) {
    swapGroupSheet(groupDisposition => apply({ loggedConfirmed: true, groupDisposition }))
    return
  }

  confirmSheet({
    title: t('Swap exercise?'),
    message: t('Logged sets stay with the original exercise. The replacement will be inserted afterward.'),
    confirmText: t('Continue'),
    onConfirm: () => apply({ loggedConfirmed: true })
  })
}

/** A logged superset member being swapped: the replacement stays in the group or goes after it. */
export function swapGroupSheet(choose) {
  ui().openSheet(close => <>
    <h3>{t('Swap exercise?')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {t('Logged sets stay with the original exercise. Choose where the replacement belongs.')}
    </div>
    <Button variant="primary" onClick={() => { close(); choose('keep') }}>
      {t('Keep replacement in this group')}
    </Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" onClick={() => { close(); choose('detach') }}>
      {t('Insert after this group')}
    </Button>
  </>)
}

/* ============================ equipment profiles ============================ */
// Create or edit one profile ("Home", "Gym", ...): a name plus a checklist of what you have.
function EquipmentProfileSheet({ profile, close }) {
  const update = useStore(s => s.update)
  const nameRef = useRef(null)
  const [checked, setChecked] = useState(new Set(profile ? profileEquipment(profile) : []))
  // The machines (#923) are cards of their own, one sheet deeper: null until they are edited
  // there, so a profile saved without touching them keeps its machine fields exactly as they were.
  const [kinds, setKinds] = useState(null)
  // Your own kit (#323, lib/equipment.js): tags the catalogue has no word for.
  const [kit, setKit] = useState(() => kitOf(profile))
  const known = knownKit(useStore.getState().S)
  const toggle = k => setChecked(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const draft = { equipment: [...checked], machines: kinds ?? profileMachines(profile) }
  const openMachines = () => machinePickerSheet({
    gymName: (nameRef.current?.value || '').trim() || profile?.name || '',
    initial: kinds ?? machinesOf(draft),
    onDone: picked => setKinds(picked),
  })
  const save = () => {
    const name = (nameRef.current.value || '').trim()
    if (!name) { return }
    update(s => {
      s.equipProfiles = s.equipProfiles || []
      const fields = kinds ? machineFields([...checked], kinds) : { equipment: [...checked] }
      if (profile) {
        const p = s.equipProfiles.find(x => x.id === profile.id)
        if (p) { p.name = name; p.equipment = fields.equipment; p.accV = ACC_V; if (fields.machines) p.machines = fields.machines; if (kit.length) p.kit = kit; else delete p.kit }
      } else {
        const p = newProfile(name); p.equipment = fields.equipment
        if (kit.length) p.kit = kit
        if (fields.machines?.length) p.machines = fields.machines
        s.equipProfiles.push(p)
        if (!s.activeEquipId) s.activeEquipId = p.id
      }
    })
    close()
  }
  const summaryOf = kinds ? machinesSummary(machineFields([...checked], kinds)) : machinesSummary(draft)
  return <>
    <h3>{profile ? t('Edit profile') : t('New equipment profile')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('Name it after where you train (like "Home" or "Gym"), then tick what you’ve got there.')}
    </div>
    <TextField ref={nameRef} defaultValue={profile?.name || ''} placeholder={t('Profile name')} maxLength={40} />
    <div style={{ height: 12 }} />
    <div className="chips">
      {ALL_EQUIPMENT.filter(k => !MACHINE_EQ.includes(k)).map(k => (
        <button key={k} className={'chip' + (checked.has(k) ? ' on' : '')} onClick={() => toggle(k)}><EquipIcon eq={k} />{capFirst(t(k))}</button>
      ))}
    </div>
    <div className="sect-b" style={{ marginTop: 14 }}>
      <Row icon="machine" iconTint="var(--indigo)" title={t('Machines')} subtitle={summaryOf} accessory="chevron" onClick={openMachines} />
    </div>
    <h4 className="sec" style={{ marginTop: 16 }}>{t('Your own kit')}</h4>
    <KitChips value={kit} onChange={setKit} known={known}
      label={t('Things the list has no word for. Your own exercises that need them show only here.')} />
    <div className="dim small" style={{ marginTop: 10 }}>
      {t('Body-weight exercises are always available, unless they need a pull-up bar or a bench.')}
    </div>
    {!profile && <div className="dim small" style={{ marginTop: 6 }}>
      {t('It starts with the plates, dumbbells and bars you have set now. Change them once it’s the active gym.')}
    </div>}
    <div style={{ height: 14 }} /><Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const equipmentProfileSheet = profile => ui().openSheet(close => <EquipmentProfileSheet profile={profile} close={close} />)

/* ============================ exercise config ============================ */
// The sheet itself is exconfig-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const ExConfig = lazySheet(() => import('./exconfig-sheet.jsx'))
// `opts.backups`: the routine editor's sheet, where the slot's planned substitutes are picked.
// `opts.keepOnClose`: the live workout's, which saves a changed draft however it is closed (#1079).
export const exConfigSheet = (ex, existing, onSave, onDelete, routine, initial, onReplace, saveLabel, opts = {}) => ui().openSheet(close => <ExConfig ex={ex} existing={existing} initial={initial} onSave={onSave} onDelete={onDelete} onReplace={onReplace} routine={routine} saveLabel={saveLabel} backupsEditable={!!opts.backups} freestyle={opts.freestyle === 'add' || opts.freestyle === 'edit' ? opts.freestyle : false} keepOnClose={!!opts.keepOnClose} close={close} />)

/* ============================ glyph picker ============================ */
// Grouped by what the glyph means for a training day, so picking one is a scan
// of four short rows rather than a hunt through twenty loose icons.
export const glyphPicker = (current, onPick) => {
  const cur = glyphOf(current)
  return ui().openSheet(close => <>
    <h3>{t('Pick an icon')}</h3>
    {GLYPH_GROUPS.map(g => (
      <div key={g.key} style={{ marginBottom: 14 }}>
        <div className="sect-t" style={{ padding: '0 2px 7px' }}>{t(g.key)}</div>
        <div className="glyph-grid">
          {g.items.map(n => (
            <button key={n} className={'glyph-cell' + (n === cur ? ' on' : '')}
              onClick={() => { close(); onPick(n) }} aria-label={n}>
              <Icon name={n} />
            </button>
          ))}
        </div>
      </div>
    ))}
    <div style={{ height: 4 }} />
  </>)
}

/* ============================ effort quick picker (RIR / RPE) ============================ */
// Rating a set used to mean walking a +/- stepper up the scale — eleven taps to log "5 reps
// left". This is the one-tap replacement: a colour-coded button per preset, plus a free field
// for the value between two presets. Presets are stored in RIR internally; a profile that logs
// RPE sees the same buttons labelled on its own scale (toScale), coloured identically — the
// colour is the effort, not the number, so 0 RIR and 10 RPE are both the "went to failure" end.
function EffortPicker({ kind, value, onPick, close, cardio = false }) {
  // Local mirror so the ticked preset and the exact field track typing live.
  const [v, setV] = useState(value ?? null)
  // The exact field used to write through on every change, and onPick concludes the set (issue
  // #64): it ticks the set, beeps and starts the rest. Since stepEffort(kind, null, 1) returns
  // the band's minimum, one tap of + — or typing the `1` of `10` — was a committed rating, fired
  // under the sheet you were still typing into, and on the last set of the last exercise it
  // stacked workoutCompleteSheet on top of the picker. So typing moves the mirror only, and the
  // rating is written once, when the sheet goes away: Done, the backdrop, a swipe or Escape all
  // unmount this. A preset row still commits on the spot, which is what makes it one tap.
  const typed = useRef(value ?? null)
  const done = useRef(false)
  const set = nv => { typed.current = nv; setV(nv) }
  useEffect(() => () => {
    if (done.current) return
    if (typed.current !== (value ?? null)) onPick(typed.current)
  }, [])
  // `v` is in the profile's own scale (whatever sits on the set: s.rir or s.rpe). Compare in
  // RIR so the tick lands on the right preset on either scale, and so a typed RPE colours the
  // same as the RIR it equals.
  const curRir = rirOf(kind === 'rpe' ? { rpe: v } : { rir: v })
  const curColor = effortColor(curRir)
  const commit = nv => { done.current = true; close(); onPick(nv) }
  const pick = rir => commit(toScale(kind, rir))
  const hd = EFFORT[kind].hd
  // Same list the ⋯ menus use: a tinted square with the value where the icon goes, the sentence
  // as the row title, a tick on the current one. The exact field is the app's own stepper,
  // tinted like the logged cell in the set row, so the sheet and the row read as one thing.
  return <>
    <h3 style={{ marginBottom: 2 }}>{cardio ? t('How hard did that feel?') : t('How hard was that set?')}</h3>
    <div className="muted small" style={{ marginBottom: 10 }}>{cardio ? t('Tap how it felt, or type an exact {0}.', hd) : t('Tap how many reps you had left, or type an exact {0}.', hd)}</div>
    <div className="list menu-list effpick">
      {EFFORT_PRESETS.map(p => {
        const label = fmtNum(toScale(kind, p.rir)) + (p.tail ? '+' : '')
        const on = curRir != null && curRir === p.rir
        return <div key={p.rir} className={'item menu-item' + (on ? ' on' : '')} style={{ '--bc': p.color }}
          {...tappable(() => pick(p.rir))}>
          <span className="lrow-i effpick-n">{label}</span>
          <div className="grow"><div className="tt">{t(cardio ? p.cardioFeel : p.feel)}</div></div>
          <span className={'menu-on' + (on ? ' is-on' : '')}><Icon name="check" /></span>
        </div>
      })}
      <div className="item menu-item effpick-free">
        <div className="grow"><div className="tt">{t('Exact {0}', hd)}</div></div>
        <div className="stp effcell-stp"
          style={curColor ? { color: curColor, background: `color-mix(in srgb, ${curColor} 20%, var(--surface-2))` } : undefined}>
          <button aria-label={nameIn(hd, t('Decrease'))} onClick={() => set(stepEffort(kind, v, -1))}><Icon name="minus" /></button>
          <span className="val"><NumberField decimal nullable value={v ?? ''} placeholder={t('Not set')}
            onChange={nv => set(capEffort(kind, nv))} /></span>
          <button aria-label={nameIn(hd, t('Increase'))} onClick={() => set(stepEffort(kind, v, 1))}><Icon name="plus" /></button>
        </div>
      </div>
    </div>
    <div style={{ height: 10 }} />
    {/* Done is for the exact field (the preset rows close themselves) and is live once the value
        moved off what is stored. Both buttons are always there: a sheet that grew a button while
        you tapped + slid the stepper away and put Done under the finger (#1841). */}
    <Button icon="check" disabled={v === (value ?? null)} onClick={() => commit(v)}>{t('Done')}</Button>
    <Button variant="ghost" className="dim" icon="xmark" disabled={v == null} onClick={() => commit(null)}>{t('Clear rating')}</Button>
    <div style={{ height: 4 }} />
  </>
}
// kind is 'rir' | 'rpe'; value is the set's current rating on that scale (or null); onPick
// receives the new value on that same scale (null to clear). The caller stores it exactly as
// weight/reps are stored — a null drops the key rather than writing a zero. `cardio` words the
// presets for a run or a ride (the caller passes 'rpe' then: reps in reserve mean nothing there).
export const effortPickerSheet = (kind, value, onPick, { cardio = false } = {}) =>
  ui().openSheet(close => <EffortPicker kind={kind} value={value} onPick={onPick} close={close} cardio={cardio} />)

/* ============================ share / print / import a plan ============================ */
// What the Plan menu does with a plan: export it, print it, import a friend's.
export const planHasRoutines = st => (st.routines || []).some(r => r.ex && r.ex.length)
export async function exportPlanFile() {
  const st = S(), user = useStore.getState().user
  const bundle = buildPlanBundle(st, user?.name ? t('{0}’s plan', user.name) : '')
  const json = JSON.stringify(bundle, null, 2)
  const name = 'opengym-plan-' + todayISO() + '.json'
  if (MOBILE) { try { await shareExport(json, name) } catch (e) { /* dismissed */ } return }
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
  toast(t('Plan file saved. Send it to a friend.'))
}
// One programme as a plan file (lib/plan-share.js buildProgrammeBundle): its routines, its
// weekdays and its weeks, the same kind of file the import below reads.
export async function exportProgrammeFile(id) {
  const bundle = buildProgrammeBundle(S(), id)
  if (!bundle) return
  const json = JSON.stringify(bundle, null, 2)
  const name = 'opengym-programme-' + todayISO() + '.json'
  if (MOBILE) { try { await shareExport(json, name) } catch (e) { /* dismissed */ } return }
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
  toast(t('Programme file saved. Send it to a friend.'))
}
// The print step (components/PrintPlanSheet.jsx): "With pictures", then the browser's print
// dialog (→ Save as PDF) on the web or the OS print flow via the native Print plugin in the app
// (Android's WebView has no window.print()). Same printable HTML both ways. Without `routineId`
// it is the whole week; with it, that one routine (#282), and `name` names its print job.
export const printPlanSheet = ({ routineId, name } = {}) =>
  ui().openSheet(close => <PrintPlanSheet routineId={routineId} name={name} close={close} />)
export const printWholePlan = () => printPlanSheet()
// A picked plan file → the import sheet, or a toast saying why not.
export function importPlanFile(f, onRead) {
  if (!f) return
  const rd = new FileReader()
  rd.onload = () => {
    try { const bundle = parsePlan(rd.result, S().unit || 'kg'); onRead?.(); planImportSheet(bundle) }
    // parsePlan's own refusal is written for people; anything else is not shown raw.
    catch (e) { toast(e?.code === 'not-plan' ? t('Import failed: {0}', e.message) : t('Couldn’t read that file.')) }
  }
  rd.readAsText(f)
}

export const planImportSheet = bundle => ui().openSheet(close => <PlanImport bundle={bundle} close={close} />)

function PlanImport({ bundle, close }) {
  const [schedule, setSchedule] = useState(false)
  const apply = () => {
    update(s => mergePlan(s, bundle, { schedule, rename: true }))
    close()
    toast(tn('Added {0} routine to your plan', 'Added {0} routines to your plan', bundle.routineCount))
    nav('/plan')
  }
  return <>
    <h3>{bundle.name ? t('Import “{0}”', bundle.name) : t('Import this plan')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {bundle.from ? t('From {0}', bundle.from) + ' · ' : ''}
      {routineCount(bundle.routineCount)}
      {' · ' + exCount(bundle.exerciseCount)}
      {bundle.scheduledDays > 0
        ? ' · ' + tn('scheduled on {0} day', 'scheduled on {0} days', bundle.scheduledDays)
        : ''}
      {bundle.programmes?.length > 0 ? ' · ' + tn('{0} programme', '{0} programmes', bundle.programmes.length) : ''}
    </div>
    <div className="dim small" style={{ marginBottom: 14, lineHeight: 1.4 }}>{t('These are added as new routines. Nothing you already have is touched.')}</div>
    {/* A routine from the library that someone in the community wrote (components/LibraryLink.jsx). */}
    {bundle.community && <div className="dim small plan-import-community" style={{ marginBottom: 14, lineHeight: 1.4 }}>{t('Made by someone in the community, not by a coach. Train within your limits.')}</div>}
    {bundle.dropped > 0 && <div className="small" style={{ color: 'var(--gold-ink)', marginBottom: 14, lineHeight: 1.4 }}>
      {t(bundle.dropped === 1
        ? '{0} exercise in the file isn’t in your library and was left out.'
        : '{0} exercises in the file aren’t in your library and were left out.', bundle.dropped)}
    </div>}
    {bundle.scheduledDays > 0 && <div className="row between" style={{ padding: '10px 2px', borderTop: '1px solid var(--sep)', borderBottom: '1px solid var(--sep)', marginBottom: 16, gap: 12 }}>
      <div><div className="tt" style={{ fontSize: 'var(--fs-subhead)' }}>{t('Use this weekly schedule')}</div><div className="small dim">{t('Replaces your current Mon–Sun assignments.')}</div></div>
      <Switch checked={schedule} onChange={setSchedule} />
    </div>}
    <Button variant="primary" onClick={apply}>{t('Add to my plan')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}

/* ============================ day override / assign ============================ */
// DayOverride is day-override-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const DayOverride = lazySheet(() => import('./day-override-sheet.jsx'))
export const dayOverrideSheet = iso => ui().openSheet(close => <DayOverride iso={iso} close={close} />)

// Why a day went without training (#261): one quick pick, a line of text, or both. Saving an
// empty note takes it away (a stamped clear, lib/day-notes.js withDayNote), and so does Remove.
function DayNote({ iso, close }) {
  const noteRef = useRef(null)
  const onNoteFocus = useSheetKeyboard(noteRef)
  const st = useStore(s => s.S)
  const had = dayNoteOf(st, iso)
  const [tag, setTag] = useState(had?.tag || null)
  const [text, setText] = useState(had?.text || '')
  const write = v => {
    update(s => { s.dayNotes = withDayNote(s.dayNotes, iso, v) })
    close()
  }
  const save = () => {
    const clean = text.trim().slice(0, NOTE_MAX)
    if (!tag && !clean && !had) { close(); return }
    write({ tag, text: clean })
    toast(tag || clean ? t('Noted. See you next session.') : t('Note removed'))
  }
  const remove = () => { write(null); toast(t('Note removed')) }
  return <>
    <h3>{fmtDate(iso, true)}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Life happens. Leave yourself a note, and the missed-day nudge lets this one go.')}</div>
    <div className="chips" style={{ margin: '0 0 12px' }}>
      {DAY_NOTE_TAGS.map(k => <button key={k} className={'chip nocap ichip' + (tag === k ? ' on' : '')} aria-pressed={tag === k}
        onClick={() => setTag(tag === k ? null : k)}><Icon name={DAY_NOTE_ICON[k]} />{t(DAY_NOTE_LABEL[k])}</button>)}
    </div>
    <NoteField ref={noteRef} rows={3} maxLength={NOTE_MAX} value={text}
      placeholder={t('Anything else? (optional)')}
      onFocus={onNoteFocus} onChange={e => setText(e.target.value)} onSave={save} />
    <div style={{ height: 18 }} />
    <Button variant="primary" className="note-sheet-save" onClick={save}>{t('Save')}</Button>
    {had && <><div style={{ height: 10 }} /><Button variant="ghost" icon="trash" onClick={remove}>{t('Remove note')}</Button></>}
  </>
}
export const dayNoteSheet = iso => ui().openSheet(close => <DayNote iso={iso} close={close} />)

// Plan → Schedule → a weekday. One sheet for the whole day: tap routines to put them on it or
// take them off (two or more make a combined day, docs/dev/COMBINE_ROUTINES.md), in the order
// tapped, which is the order the session runs them; "Rest day" clears it. The sheet stays open
// for a second pick, so "Done" closes it. The weekday never stores [] (the key goes instead).
export function DayAssign({ day, week = 0, close }) {
  const st = useStore(s => s.S)
  // `week`: which week of a multi-week schedule (lib/week-cycle.js); 0 is week 1, S.week.
  const cur = weekdayIdsAt(st, week, day)
  const toggle = id => update(s => {
    const ids = weekdayIdsAt(s, week, day)
    setWeekdayAt(s, week, day, ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])
  })
  const rest = () => { update(s => { setWeekdayAt(s, week, day, []) }); close() }
  const [loose, ...folders] = groupRoutines(st.routines)
  const dayRow = r => {
    const on = cur.includes(r.id)
    return <div key={r.id} className="item menu-item" aria-pressed={on} {...tappable(() => toggle(r.id))}>
      <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
      <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
      <span className={'menu-on' + (on ? ' is-on' : '')}><Icon name="check" /></span>
    </div>
  }
  return <>
    <h3 style={{ marginBottom: 2 }}>{cycleLength(st) > 1 ? t(DAYN[day]) + ' · ' + t('Week {0}', week + 1) : t(DAYN[day])}</h3>
    <div className="muted small" style={{ marginBottom: 10 }}>{t('Pick one routine, or more to train them together.')}</div>
    <div className="list menu-list">
      <div className="item menu-item" {...tappable(rest)}><span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name="moon" /></span><div className="grow"><div className="tt">{t('Rest day')}</div></div><span className={'menu-on' + (!cur.length ? ' is-on' : '')}><Icon name="check" /></span></div>
      {loose.routines.map(dayRow)}
    </div>
    {folders.map(g => <div key={'f' + g.folder} data-folder={g.folder}>
      <div className="small muted" style={{ margin: '12px 0 6px' }}>{g.folder}</div>
      <div className="list menu-list">{g.routines.map(dayRow)}</div>
    </div>)}
    {/* Two or more on one day (#908): one combined session, or each its own session with its own
        Start on Home (a run in the morning, the ankle work at night). */}
    {cur.length > 1 && <div style={{ marginTop: 14 }}>
      <div className="small muted" style={{ marginBottom: 6 }}>{t('Train them')}</div>
      <Segmented value={st.weekApart?.[day] === true ? 'apart' : 'together'}
        onChange={v => update(s => { s.weekApart = withDayApart(s.weekApart, day, v === 'apart') })}
        options={[{ value: 'together', label: t('Together') }, { value: 'apart', label: t('Separately') }]} />
      <div className="small dim" style={{ marginTop: 6 }}>
        {st.weekApart?.[day] === true ? t('Each one is its own workout, with its own Start on Home.') : t('One workout, one after the other.')}
      </div>
    </div>}
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}
export const dayAssignSheet = (day, week = 0) => ui().openSheet(close => <DayAssign day={day} week={week} close={close} />)

/* ============================ workout detail ============================ */
// Correcting when a saved session happened: typed in from another app, or logged on the wrong
// day. Only its place in history moves — the sets, the volume and the notes are the record, and
// the session keeps the length it had. The PR badges of the exercises it trained are worked out
// again, because "this was a record" is a claim about the sessions before it.
function WorkoutDateEdit({ w, onDone, close }) {
  const [date, setDate] = useState(w.d)
  const [time, setTime] = useState(startTimeOf(w))
  const today = todayISO()
  const save = () => {
    if (!date || date > today) { toast(t('Pick a day up to today')); return }
    // Nothing to do, and nothing to push: a no-op save and a workout deleted from another
    // sheet both just close.
    if (date === w.d && time === startTimeOf(w)) { close(); return }
    if (!(S().workouts || []).some(x => sameWorkout(x, w))) { close(); return }
    // It keeps its length, so the end it would have is what has to be in the past.
    if (endsInFuture(date, time, durationMinOf(w))) { toast(t('That’s still in the future. Try an earlier start.')); return }
    update(s => {
      const next = moveWorkout(s.workouts, w, date, time)
      if (next) s.workouts = next
    })
    close()
    onDone && onDone()
    toast(t('Workout moved'))
  }
  return <>
    <h3>{t('Change date & time')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('The session keeps its length. Personal records are worked out again from the new order.')}</div>
    <Row icon="calendar" title={t('Date')}>
      <DateField compact value={date} max={today} onChange={setDate} label={t('Date')} /></Row>
    <Row icon="clock" title={t('Start time')}>
      <input type="time" className="timef" value={time} onChange={e => setTime(e.target.value)} /></Row>
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const workoutDateSheet = (w, onDone) => ui().openSheet(close => <WorkoutDateEdit w={w} onDone={onDone} close={close} />)

// The same correction while the workout is still running (lib/workout-pause.js setLiveStart):
// Start tapped on the way in, then a wait for a machine nobody paused for. The day stays, only
// the time of day moves, and the length follows it, since there is no end yet. The time is set on
// the app's own wheels to the second (TimeOfDayWheel), the times it cannot take greyed out: after
// now, the running pause or the first set. Start now is the quick case: back to 0:00, offered
// until the first set is ticked.
function LiveStartEdit({ close }) {
  // Bound to the workout it was opened for: if that one goes (discarded on the watch, finished on
  // another device) or another takes its place, the sheet closes rather than move the new one.
  const [id] = useState(() => S().active?.id)
  const [sec, setSec] = useState(() => { const A = S().active; return A ? wallSec(liveStartAt(A)) : 0 })
  const [now, setNow] = useState(Date.now())
  const read = useRef(null)
  const A0 = S().active
  const gone = !A0 || A0.id !== id || !canPause(A0)
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(iv) }, [])
  useEffect(() => { if (gone) close() }, [gone])
  if (gone) return null
  const began = liveStartAt(A0)
  const from = wallSec(began)
  const latest = latestStart(A0, now)
  // The wheels show a time of day; where the clocks go back it is two moments, and these pick the
  // same one for the greyed times, the read-out and Save (lib/workout-pause.js wallToMs).
  const max = wallMax(began, latest)
  const atSec = v => wallToMs(began, v, latest)
  // The way the workout header writes it (components/Elapsed.jsx): minutes and seconds.
  const clockOf = ms => { const v = Math.floor(ms / 1000); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0') }
  // What the clock would read with the time on the wheels; nothing when it cannot be had.
  const preview = (() => {
    const A = structuredClone(A0)
    return setLiveStart(A, atSec(sec), now) ? null : elapsedMs(A, now)
  })()
  const apply = at => {
    let why = 'gone'
    update(s => { if (s.active?.id === id) why = setLiveStart(s.active, at, Date.now()) })
    if (why === 'future') { toast(t('That’s still in the future. Try an earlier start.')); return }
    if (why === 'afterSet') { toast(t('Your first set was at {0}. Pick that or earlier.', fmtClock(firstTickAt(S().active)))); return }
    close()
    if (!why) toast(t('Start time changed'))
  }
  const save = () => {
    const v = read.current ? read.current() : sec
    if (v === from) { close(); return }
    apply(atSec(v))
  }
  const canStartNow = firstTickAt(A0) == null && !anyTicked(A0) && !isPaused(A0)
  return <>
    <h3>{t('Adjust start time')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Started the workout too early? Set when you really began. The rest timer and your sets keep their own times.')}</div>
    <div className="dw-read" aria-hidden="true">{clockText(Math.min(sec, max))}</div>
    <p className="dim small dw-foot" aria-live="polite">{preview != null ? t('{0} so far', clockOf(preview)) : '\u00a0'}</p>
    <TimeOfDayWheel value={sec} onChange={setSec} max={max} missing={v => wallMissing(began, v)} readRef={read} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
    {canStartNow && <><div style={{ height: 8 }} /><Button variant="ghost" icon="clock" onClick={() => apply(Date.now())}>{t('Start now')}</Button></>}
  </>
}
export const liveStartSheet = () => { if (canPause(S().active)) ui().openSheet(close => <LiveStartEdit close={close} />) }

// Correcting how long a saved session ran — mostly the workout nobody ended until they got home
// (Discord). The start stays, the end follows it; the sets, the order of history and the badges
// do not depend on the length and are left alone.
function WorkoutDurationEdit({ w, onDone, close }) {
  const [dur, setDur] = useState(durationMinOf(w))
  // A cleared field reads as 0, and saving that made the session one minute long without a word
  // (QA 1.3.9): it is refused with the reason under the field, and the saved length stays.
  const durInvalid = !(dur >= 1)
  const durTooLong = dur > MAX_DURATION_MIN
  const save = () => {
    if (durInvalid) { toast(t('Enter how long it took (at least 1 minute).')); return }
    if (durTooLong) { toast(t('That’s more than a day. Keep it to 24 hours or less.')); return }
    let changed = false
    update(s => {
      const next = setWorkoutDuration(s.workouts, w, dur)   // at least a minute, however the field was left
      if (next) { s.workouts = next; changed = true }
    })
    close()
    if (!changed) return
    onDone && onDone()
    toast(t('Duration changed'))
  }
  return <>
    <h3>{t('Change duration')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Forgot to finish on time? Set how long the session really took. It keeps its start time and its sets.')}</div>
    {/* min 0, not 1: the stepper would put a cleared field back to 1 as it lost focus to Save. */}
    {/* No max either: one would cut a typo down to a day on blur and save that without a word. */}
    <Stepper label={t('Duration')} unit={t('min')} value={dur} step={5} min={0} decimal={false} invalid={durInvalid || durTooLong} onChange={v => setDur(Math.round(v))} />
    {durInvalid && <div className="small" style={{ color: 'var(--red)', marginTop: 6 }}>{t('Enter how long it took (at least 1 minute).')}</div>}
    {durTooLong && <div className="small" style={{ color: 'var(--red)', marginTop: 6 }}>{t('That’s more than a day. Keep it to 24 hours or less.')}</div>}
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const workoutDurationSheet = (w, onDone) => ui().openSheet(close => <WorkoutDurationEdit w={w} onDone={onDone} close={close} />)

// WorkoutDetail is workout-detail-sheet.jsx, its own chunk (lib/lazy-sheets.js).
const WorkoutDetail = lazySheet(() => import('./workout-detail-sheet.jsx'))
// The workout as a picture (#453, redone in 1.4.5): "Share" on the finish summary and "Share as
// image" in a past workout's options open components/ShareWorkout.jsx: four templates, your own
// photo, a switch per element, story, 4:5 or square.
// Lazy: the card's layout and drawing code is only needed once someone shares.
export const ShareWorkout = lazy(() => import('./components/ShareWorkout.jsx'))
export const shareWorkoutSheet = w => ui().openSheet(close => <Suspense fallback={null}><ShareWorkout w={w} close={close} /></Suspense>)
// The .fit file goes out the way a backup does: the share sheet in the phone app (Files, Drive,
// Garmin Connect itself), a download in the browser.
export async function saveFitFile(blob, name) {
  if (MOBILE) { try { await shareExportBlob(blob, name) } catch (e) { /* share sheet dismissed */ } return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
  toast(t('Saved. Garmin Connect can take it from here.'))
}
// The sentence a workout's Delete adds when its photos and videos go with it — every file the
// record lists, shown or not. Empty when it has none.
function mediaGoesToo(rec) {
  // Its sets' form videos too (lib/set-videos.js): they go with their sets.
  const n = workoutMediaOf(rec, Infinity).length + workoutSetVideos(rec).length
  return n ? ' ' + tn('Its photo or video is deleted with it.', 'Its {0} photos or videos are deleted with it.', n) : ''
}
// `again`, from Home's today row: a Start another session button that runs it after closing.
export const workoutDetailSheet = (w, { again } = {}) => ui().openSheet(close => <WorkoutDetail w={w} close={close} again={again} />)

/* ============================ calendar ============================ */
function Calendar({ start, close, help = false }) {
  const st = useStore(s => s.S)
  // The streak's week by week (components/StreakCalendar.jsx), with Motivation on and a workout
  // to count: a mark at the end of each row, the frozen weeks washed, one tapped week explained.
  const streakOn = isOn(st, 'motivation') && st.workouts.length > 0
  const weeks = useMemo(() => (streakOn ? streakWeeks(st) : null), [streakOn, st.workouts, st.weekStart, st.streakRule, st.recoverySessions, st.recoveryStreak, st.activities, st.activityStreak]) // eslint-disable-line react-hooks/exhaustive-deps
  // Days with a sauna, an ice bath, a massage (lib/recovery-sessions.js): a teal dot of their own.
  const recDays = useMemo(() => recoveryDays(st), [st.recoverySessions]) // eslint-disable-line react-hooks/exhaustive-deps
  // Days with a run or a match (lib/activities.js): a blue dot of their own.
  const actDays = useMemo(() => activityDays(st), [st.activities]) // eslint-disable-line react-hooks/exhaustive-deps
  const [selWk, setSelWkRaw] = useState(null)
  // A tapped missed planned day (its line in WeekNote); a week and a day are never both picked.
  const [selDay, setSelDay] = useState(null)
  const setSelWk = wk => { setSelDay(null); setSelWkRaw(wk) }
  const today = todayISO()
  // A day as 'YYYY-MM-DD' is read at local noon: new Date('2026-09-01') is UTC midnight, which is
  // still August west of UTC, so a tap on the 1st in Stats opened the month before (found by the
  // weekly run in America/Los_Angeles, .github/workflows/audit.yml).
  const [cur, setCur] = useState(() => { const d = start ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(start) ? start + 'T12:00:00' : start) : new Date(); d.setDate(1); return d })
  const y = cur.getFullYear(), mo = cur.getMonth()
  const byDay = {}
  st.workouts.forEach(w => {
    const day = workoutDay(w)
    if (day) (byDay[day] = byDay[day] || []).push(w)
  })
  // Which column the 1st sits in, and therefore how many blanks come before it.
  const ws = weekStartOf(st)
  const startOffset = weekDayOffset(new Date(y, mo, 1).getDay(), ws)
  const daysIn = new Date(y, mo + 1, 0).getDate()
  const monthWs = st.workouts.filter(w => workoutDay(w)?.startsWith(y + '-' + String(mo + 1).padStart(2, '0')))
  const monthVol = monthWs.reduce((a, w) => a + sessionVolume(w, st), 0)
  const monthMs = monthWs.reduce((a, w) => a + Math.max(0, (w.end || w.start) - w.start), 0)
  const cells = []
  for (let i = 0; i < startOffset; i++) cells.push(<div key={'e' + i} />)
  for (let d = 1; d <= daysIn; d++) {
    const iso = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0')
    // A fulfilled pin (a coach session pinned here and since done) reads as no override, as it does everywhere else.
    const ws = byDay[iso], planned = effectiveRoutineIds(st, iso).length > 0, ovr = dayOverridden(st, iso, todayISO())
    // A day off with a note on it (#261) shows the note's dot instead of the plan's, and its
    // note as the tooltip; tapping it opens the day sheet, where the note is.
    const note = !ws && dayNoteOf(st, iso)
    // A planned day gone by without a workout is missed, not still planned (Discord 11-04: it
    // looked like a day still to come). Only the week counts for the streak; the day says so.
    const missed = !ws && !note && planned && iso < today
    // A trained day that was moved keeps a hint of the orange (index.css .cal-d i.moved).
    const moved = !!ws && ovr && st.dayPlan[iso] !== 'rest'
    const rec = !ws && recDays.has(iso)
    const act = !ws && actDays.has(iso)
    const dotCls = ws ? (moved ? 'done moved' : 'done') : note ? 'noted' : act ? 'sport' : rec ? 'recov' : missed ? 'miss' : ovr && planned ? 'ovr' : planned ? 'plan' : ''
    const wkOf = weeks ? weekKey(iso, weekStartOf(st)) : null
    const frozenDay = !!wkOf && weeks.log.get(wkOf)?.s === 'frozen'
    const excusedDay = !!wkOf && weeks.log.get(wkOf)?.s === 'excused'
    cells.push(<button key={d} className={'cal-d' + (ws ? ' has' : '') + (note ? ' noted' : '') + (missed ? ' missed' : '') + (selDay === iso ? ' sel-day' : '') + (frozenDay ? ' wk-frozen' : '') + (excusedDay ? ' wk-excused' : '') + (iso === today ? ' today' : '')}
      title={note ? dayNoteLine(note, t) : undefined} aria-pressed={missed && weeks ? selDay === iso : undefined}
      aria-label={missed ? fmtDate(iso, true) + ': ' + t('Missed plan') : undefined} onClick={() => {
      // With the streak shown, a missed planned day first says what it meant; its line has the way in.
      if (missed && weeks) { setSelWkRaw(null); setSelDay(selDay === iso ? null : iso); return }
      if (!ws) { close(); dayOverrideSheet(iso); return }
      if (ws.length === 1) { close(); workoutDetailSheet(ws[0]); return }
      close(); ui().openSheet(c2 => <><h3>{fmtDate(iso, true)}</h3><div className="list">{ws.map(w => <WorkoutRow key={w.id} w={w} onClick={() => { c2(); workoutDetailSheet(w) }} />)}</div></>)
    }}><span>{d}</span><i className={dotCls} /></button>)
    // The week's mark closes its row (the last row too, short as it may be: it sits in column 8).
    if (weeks && ((startOffset + d) % 7 === 0 || d === daysIn)) {
      cells.push(<WeekMark key={'w' + wkOf} wk={wkOf} entry={weeks.log.get(wkOf)} selected={selWk === wkOf} onSelect={setSelWk} />)
    }
  }
  return <>
    {weeks && <StreakSummary info={weeks.info} help={help} />}
    <div className="row between" style={{ marginBottom: 2 }}>
      <button className="iconbtn" onClick={() => setCur(new Date(y, mo - 1, 1))} aria-label={t('Previous month')}><Icon name="chevronLeft" /></button>
      <h3 style={{ margin: 0 }}>{t(MONTHS_LONG[mo])} {y}</h3>
      <button className="iconbtn" onClick={() => setCur(new Date(y, mo + 1, 1))} aria-label={t('Next month')}><Icon name="chevronRight" /></button>
    </div>
    <div className="small muted" style={{ textAlign: 'center' }}>{monthWs.length ? `${tn('{0} workout', '{0} workouts', monthWs.length)} · ${fmtDur(monthMs)} · ${fmtVol(monthVol, st.unit)}` : t('No workouts this month')}</div>
    <div className={'cal-grid' + (weeks ? ' with-wk' : '')}>{weekOrder(ws).map(d => <div key={d} className="cal-h">{t(DAYS[d])}</div>)}{weeks && <div className="cal-h" aria-hidden="true" />}{cells}</div>
    <div className="cal-legend">
      <span><i style={{ background: 'var(--acc)' }} />{t('Trained')}</span>
      <span><i style={{ background: 'var(--label-3)' }} />{t('Planned')}</span>
      <span><i style={{ background: 'var(--orange)' }} />{t('Rescheduled')}</span>
      <span><i className="miss" />{t('Missed plan')}</span>
      {Object.keys(st.dayNotes || {}).some(k => k.startsWith(y + '-' + String(mo + 1).padStart(2, '0')) && dayNoteOf(st, k)) &&
        <span><i style={{ background: 'var(--indigo)' }} />{t('Day note')}</span>}
      {[...recDays].some(k => k.startsWith(y + '-' + String(mo + 1).padStart(2, '0'))) &&
        <span><i style={{ background: 'var(--teal)' }} />{t('Recovery')}</span>}
      {[...actDays].some(k => k.startsWith(y + '-' + String(mo + 1).padStart(2, '0'))) &&
        <span><i style={{ background: 'var(--blue)' }} />{t('Sport')}</span>}
    </div>
    {weeks && <><StreakLegend /><WeekNote wk={selWk} day={selDay}
      entry={selDay ? weeks.log.get(weekKey(selDay, weekStartOf(st))) : selWk ? weeks.log.get(selWk) : null}
      onOpenDay={iso => { close(); dayOverrideSheet(iso) }} /></>}
    <div className="small dim" style={{ textAlign: 'center', marginTop: 10 }}>{t('Tap a trained day for details · tap any other day to plan a session')}</div>
  </>
}
// `help` opens the streak's how-to even after "Got it" (Stats → the streak card's link).
export const calendarSheet = (start, { help = false } = {}) => ui().openSheet(close => <Calendar start={start} close={close} help={help} />)

/* shared small workout row (used in lists) */
// History grows as it is scrolled; rows far off screen skip layout and paint (size remembered once seen).
const OFFSCREEN_ROW = { contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }
export function WorkoutRow({ w, onClick, tour }) {
  const st = useStore(s => s.S)
  const glyph = glyphOf((st.routines.find(r => r.id === w.routineId) || {}).emoji)
  const mediaN = workoutMediaCount(w)
  // The gym it was done at, with two gyms or more (#1097): the same house as the workout's gym chip.
  const gym = workoutGymLabel(st, w)
  return <div className="item" data-tour={tour} style={OFFSCREEN_ROW} {...tappable(onClick)}>
    <span className="lrow-i" style={{ width: 34, height: 34, borderRadius: 8, fontSize: 19 }}><Icon name={glyph} /></span>
    <div className="grow"><div className="tt">{w.name}</div>
      <div className="ss">{[fmtDate(w.d, true), ...durPart(w.end - w.start), tn('{0} set', '{0} sets', setsDone(w)), fmtVol(sessionVolume(w, st), st.unit)].join(' · ')}</div>
      {gym && <div className="ss wrow-gym"><Icon name="house" />{gym}</div>}</div>
    {mediaN > 0 && <span className="wrow-media" title={tn('{0} photo or video', '{0} photos or videos', mediaN)} aria-label={tn('{0} photo or video', '{0} photos or videos', mediaN)}><Icon name="image" />{mediaN}</span>}
    {w.prs && w.prs.length > 0 && <span className="pr"><Icon name="trophy" />{w.prs.length} PR</span>}
    <Icon name="chevronRight" className="chev" />
  </div>
}

/* a day off with a note (#261), as History lists it between the workouts */
export function DayNoteRow({ iso, note }) {
  return <div className="item day-note-row" {...tappable(() => dayNoteSheet(iso))}>
    <span className="lrow-i" style={{ width: 34, height: 34, borderRadius: 8, fontSize: 19, background: 'var(--surface-3)' }}><Icon name={note.tag ? DAY_NOTE_ICON[note.tag] : 'note'} /></span>
    <div className="grow"><div className="tt">{note.tag ? t(DAY_NOTE_LABEL[note.tag]) : t('Day note')}</div>
      <div className="ss">{fmtDate(iso, true)}{note.text?.trim() && <> · <NoteText inline text={note.text} /></>}</div></div>
    <Icon name="chevronRight" className="chev" />
  </div>
}

/* ============================ workout lifecycle ============================ */
// `routineIds` accepts `string | string[] | null` — `[r.id]` for one routine,
// `effectiveRoutineIds(...)` for today's planned session, `[]` / null for explicit freestyle.
// `opts.lead`: exercises a last session did not get to (lib/leftovers.js, #985), done first.
export function startFlow(routineIds, opts = {}) {
  // The daily-form check-in comes first (v1.4.5, lib/daily-form.js): only when switched on
  // (Settings → Workout), never with the Health module off, once a day.
  if (!opts.checked && checkinMode(S(), todayISO())) { dailyCheckinSheet(routineIds, opts); return }
  // The weigh-in is a setting (Settings → During a workout, issue #137): off goes straight
  // into the session with no body weight on it, same as "Start without weighing in".
  // Off in Settings → Workout, or with the Body module (Settings → Modules): straight into the session.
  // The reminder (#2114, lib/start-reminder.js) comes after the weigh-in, just before the session.
  const begin = bw => remindThen(() => beginWorkout(routineIds, bw, opts))
  if (S().weighIn === false || !isOn(S(), 'body')) { begin(null); return }
  bwSheet({ required: true, onDone: begin })
}
// "Start your watch" in the user's own words, when Settings → Workout has it on: the centred
// dialog, locked so a stray tap cannot dismiss it, and both buttons carry on into the session.
function remindThen(go) {
  withStartReminder(S(), go, (text, done) => confirmSheet({
    title: text, confirmText: t('Started'), cancelText: t('Skip'), locked: true, onConfirm: done, onCancel: done,
  }))
}
function dailyCheckinSheet(routineIds, opts) {
  const st = S()
  const today = todayISO()
  // Which ways of going lighter this session can take, worked out on the entries it will start with.
  const preview = { entries: buildCombinedEntries(st, routineIds).entries }
  const lighter = LIGHTER_KINDS.filter(k => canGoLighter(preview, k))
  // Last night's sleep from the phone's health store, when its vitals are read (lib/vitals.js) and
  // this build may read them at all (lib/health-caps.ts: not the Play build).
  const sleep = MOBILE ? Promise.all([loadHealth(), nativePlatform(), healthCaps()])
    .then(([h, platform, caps]) => (h?.readVitals && vitalsReadable(caps) ? { hours: sleepHoursOn(h.vitals, today), platform } : null)).catch(() => null) : null
  const go = more => startFlow(routineIds, { ...opts, checked: true, ...more })
  ui().openSheet(close => <DailyCheckin lighter={lighter} sleep={sleep}
    onDone={({ form, lighter: kind }) => {
      close()
      if (readForm(form)) update(s => { s.dayForm = withForm(s.dayForm, today, { ...form, lighter: kind }) })
      go(kind ? { lighter: kind } : {})
    }}
    onSkip={() => { close(); go({}) }} />)
}
// `opts` from the Apple Watch (lib/watch-sync.js): a session started there keeps the watch's id,
// so the sets ticked on it find it, and its start time, however late the phone hears of it.
export function beginWorkout(routineIds, bw, { id = null, start = null, lead = null, lighter = null } = {}) {
  const st = S()
  // A start from the preview, the check-in or the weigh-in can land after another one began (the
  // watch, a second tap): resume that one, never replace it. A watch start carries its own id.
  if (st.active && !id) { navToWorkout(); return }
  const built = buildCombinedEntries(st, routineIds)
  const { routineIds: rids, routines } = built
  // The leftovers keep their own routine's `rid`, so the history reads them back per routine;
  // the session stays today's (routineIds), so the plan and the queue count today only.
  const first = leadEntries(st, lead)
  const entries = first.length ? [...first, ...built.entries] : built.entries
  const startAt = Number.isFinite(start) && start > 0 ? start : Date.now()
  update(s => {
    s.active = {
      id: id || uid(), d: id && start ? isoOf(new Date(startAt)) : todayISO(), start: startAt, tz: deviceZone(),
      // A session tracks its routines as a list; per-entry `rid` carries which one each
      // exercise came from. No top-level `excludeFromProgression` — per-entry `noProg` does it.
      routineIds: rids,
      name: routines.length ? deriveSessionName(routines.map(r => r.name)) : first.length ? deriveSessionName(lead.routines.map(r => r.name)) : t('Freestyle'),
      bw: bw || null, cur: 0, entries,
      // Snapshot the layout at start so the header ⋮ can change it for this session only —
      // changing the saved default (Settings → Workout view) mid-session leaves it alone.
      workoutView: st.workoutView || 'cards',
    }
  })
  // "Go lighter" from the check-in (lib/daily-form.js): today's numbers only, said so.
  if (lighter) {
    let n = 0
    update(s => { n = goLighter(s, lighter) })
    if (n) toast(lighter === 'load' ? t('Lighter day: 10% off the weights. Progression sits this one out.') : t('Lighter day: one set fewer per exercise. Progression sits this one out.'))
  }
  useUI.getState().stopRest()
  navToWorkout()
  // Started inside a gym reminder place linked to an equipment profile: that gym's (#808).
  autoGymHere()
  // Today's rows from a coach or planner that did not fit this routine (#972): said, not applied.
  const refused = refusalsFor(st, routines, todayISO(), { modeOf, isPerSide })
  if (refused.length) toast(t('Today’s planned rows for {0} didn’t fit, so the routine’s own are up: {1}', refused[0].routine, refused[0].errors[0]))
  // A tap that started it by mistake (#2070); not a watch start (it has its own Discard), and not
  // over the toasts above, which each have something to say.
  else if (!id && !lighter) offerStartUndo(S().active?.id)
}

// "Repeat today" (#58): a saved workout's exercises as a new freestyle session dated today, each
// seeded from what that workout logged (lib/session-repeat.js). The weigh-in asks first, the
// way starting any workout does.
export function repeatWorkout(w, close) {
  const st = S()
  if (st.active) { toast(t('Finish the current workout first.')); return }
  const { entries, skipped } = repeatSessionEntries(st, w)
  if (!entries.length) { toast(t('Nothing to repeat. Its exercises no longer exist.')); return }
  const go = bw => {
    if (S().active) { toast(t('Finish the current workout first.')); return }
    update(s => {
      s.active = {
        id: uid(), d: todayISO(), start: Date.now(), tz: deviceZone(), routineIds: [],
        name: w.name || t('Freestyle'), bw: bw || null, cur: 0, entries,
        workoutView: s.workoutView || 'cards',
      }
    })
    useUI.getState().stopRest()
    if (close) closeThenNav(close, '/workout'); else navToWorkout()
    autoGymHere()
    if (skipped) toast(tn('{0} exercise no longer exists and was left out.', '{0} exercises no longer exist and were left out.', skipped))
  }
  const goAfter = bw => remindThen(() => go(bw))
  if (st.weighIn === false || !isOn(st, 'body')) { goAfter(null); return }
  if (close) close()
  bwSheet({ required: true, onDone: goAfter })
}

// A built session (components/SessionBuilder.jsx, lib/session-builder.js) as a freestyle workout
// dated today: each exercise built the way one added to a running session is (buildSessionEntry),
// so it opens at last time's numbers, or the pick's own sets and reps for an exercise new to you.
export function startBuiltSession(cfgs, name, close) {
  const st = S()
  if (st.active) { toast(t('Finish the current workout first.')); return }
  const go = bw => {
    if (S().active) { toast(t('Finish the current workout first.')); return }
    const now = S()
    const entries = cfgs.map(c => ({ id: c.id, ...buildSessionEntry(now, c.id, c, null) }))
    update(s => {
      s.active = {
        id: uid(), d: todayISO(), start: Date.now(), tz: deviceZone(), routineIds: [],
        name: name || t('Freestyle'), bw: bw || null, cur: 0, entries,
        workoutView: s.workoutView || 'cards',
      }
    })
    useUI.getState().stopRest()
    if (close) closeThenNav(close, '/workout'); else navToWorkout()
    autoGymHere()
  }
  const goAfter = bw => remindThen(() => go(bw))
  if (st.weighIn === false || !isOn(st, 'body')) { goAfter(null); return }
  if (close) close()
  bwSheet({ required: true, onDone: goAfter })
}

/* ============================ log a past workout ============================ */
// The same screen as a live session, pointed at another day. `backfill` on the active
// session is what tells the workout screen to drop the clock and the rest timers, and tells
// the finish path to file the workout where its date belongs instead of at the end.
// `initial` is a missed day of the plan (#284): its date, and the routines planned for it. A
// combined day is offered as the one session it plans, next to each routine on its own.
const PLANNED_DAY = '__planned-day'
function LogPastWorkout({ initial, close }) {
  const st = useStore(s => s.S)
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1)
  const planned = [].concat(initial?.routineIds || []).map(id => st.routines.find(r => r.id === id)).filter(Boolean)
  const [date, setDate] = useState(initial?.iso || isoOf(yesterday))
  const [time, setTime] = useState('18:00')
  const [dur, setDur] = useState(60)
  const [routineId, setRoutineId] = useState(planned.length > 1 ? PLANNED_DAY : planned[0]?.id || '')
  const today = todayISO()
  const options = [
    { value: '', label: t('Freestyle') },
    ...(planned.length > 1 ? [{ value: PLANNED_DAY, label: deriveSessionName(planned.map(r => r.name)) }] : []),
    ...st.routines.map(r => ({ value: r.id, label: r.name })),
  ]

  const go = replaceId => {
    close()
    const routineIds = routineId === PLANNED_DAY ? planned.map(r => r.id) : routineId ? [routineId] : []
    beginBackfill({ iso: date, time, durationMin: Math.max(1, dur), routineIds, replaceId })
  }
  const submit = () => {
    if (!date || date > today) { toast(t('Pick a day up to today')); return }
    if (!(dur >= 1)) { toast(t('Enter how long it took (at least 1 minute).')); return }
    if (dur > MAX_DURATION_MIN) { toast(t('That’s more than a day. Keep it to 24 hours or less.')); return }
    if (endsInFuture(date, time, dur)) { toast(t('That’s still in the future. Try an earlier start.')); return }
    const existing = workoutsOn(st, date)
    if (!existing.length) { go(null); return }
    ui().openSheet(c => <SameDayChoice iso={date} existing={existing} close={c}
      onReplace={id => { c(); go(id) }} onAdd={() => { c(); go(null) }} />, { kind: 'center' })
  }

  return <>
    <h3>{t('Log a past workout')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Logged on the usual workout screen, without timers.')}</div>
    <Row icon="calendar" title={t('Date')}>
      <DateField compact value={date} max={today} onChange={setDate} label={t('Date')} /></Row>
    <Row icon="clock" title={t('Start time')}>
      <input type="time" className="timef" value={time} onChange={e => setTime(e.target.value)} /></Row>
    <Stepper label={t('Duration')} unit={t('min')} value={dur} step={5} min={0} decimal={false} invalid={!(dur >= 1) || dur > MAX_DURATION_MIN} onChange={v => setDur(Math.round(v))} />
    {!(dur >= 1) && <div className="small" style={{ color: 'var(--red)', marginTop: 6 }}>{t('Enter how long it took (at least 1 minute).')}</div>}
    {dur > MAX_DURATION_MIN && <div className="small" style={{ color: 'var(--red)', marginTop: 6 }}>{t('That’s more than a day. Keep it to 24 hours or less.')}</div>}
    <div style={{ height: 8 }} />
    <SelectRow icon="dumbbell" title={t('Routine')} value={routineId} options={options} onChange={setRoutineId} />
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={submit}>{t('Continue')}</Button>
    {/* The same day written out as text instead (components/TypedWorkoutSheet.jsx). */}
    <div style={{ height: 8 }} />
    <Button variant="ghost" icon="pencil" data-typed-open onClick={() => { close(); typedWorkoutSheet({ date, time, dur }) }}>{t('Type it out instead')}</Button>
  </>
}
// Three ways out when the day already has a workout. Replacing with several on that day means
// picking which one; the rest of the day is left alone. A workout with photos or videos says
// they come along.
function SameDayChoice({ iso, existing, onReplace, onAdd, close }) {
  return <div style={{ textAlign: 'center', padding: '4px 0' }}>
    <h3 style={{ marginBottom: 8 }}>{fmtDate(iso, true)}</h3>
    <div className="muted" style={{ marginBottom: 18, lineHeight: 1.5 }}>{t('There is already a workout on that day.')}</div>
    {existing.map(w => {
      // Replacing re-logs the sets; the photos and videos move to the new record (completeBackfill).
      const n = workoutMediaOf(w, Infinity).length
      return <div key={w.id} style={{ marginBottom: 8 }}>
        <button className="btn danger" onClick={() => onReplace(w.id)}>{existing.length > 1 ? t('Replace') + ' · ' + w.name : t('Replace')}</button>
        {n > 0 && <div className="small dim samed-media" style={{ marginTop: 4 }}>{tn('Its photo or video moves to the new workout.', 'Its {0} photos or videos move to the new workout.', n)}</div>}
      </div>
    })}
    <button className="btn primary" onClick={onAdd}>{t('Add as second workout')}</button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </div>
}
// History's button hands this its click event; only a day from the plan counts as `initial`.
export function logPastWorkoutSheet(initial) {
  if (S().active) { toast(t('Finish the current workout first.')); return }
  const from = typeof initial?.iso === 'string' ? initial : null
  ui().openSheet(close => <LogPastWorkout initial={from} close={close} />)
}
// The same sheet's "Type it out instead": one exercise per line, filed through lib/log-workout.js.
// Loaded on demand: its name matching (lib/import-csv.js) is not needed at startup.
export async function typedWorkoutSheet(initial) {
  if (S().active) { toast(t('Finish the current workout first.')); return }
  const pickExercise = (onPick, opts) => { const picker = exercisePicker(ex => { picker.close(); onPick(ex) }, opts) }
  const { TypedWorkout } = await import('./components/TypedWorkoutSheet.jsx')
  ui().openSheet(close => <TypedWorkout initial={initial} close={close} pickExercise={pickExercise} />)
}
// A backfilled session is built the way a live one is (buildCombinedEntries → buildPlannedEntry),
// so its entries carry the same stamps: the routine list, per-entry rid and the plan, no
// top-level routineId. One routine from the picker, or every routine of a missed combined day.
// Only from the history before that day (historyAsOf): a session logged later must not hand its
// progression back to the day it skipped.
function beginBackfill({ iso, time, durationMin, routineIds, replaceId }) {
  const st = S()
  const start = backfillStart(iso, time)
  const past = historyAsOf(st, { d: iso, start, replaceId })
  const { entries, routineIds: rids, routines } = buildCombinedEntries(past, routineIds || [])
  update(s => {
    s.active = {
      id: uid(), d: iso, start, tz: deviceZone(),
      routineIds: rids,
      name: routines.length ? deriveSessionName(routines.map(r => r.name)) : t('Freestyle'),
      bw: null, cur: 0, entries,
      backfill: { durationMin, replaceId: replaceId || null },
      // Same layout snapshot as a live session (see beginWorkout).
      workoutView: st.workoutView || 'cards',
    }
  })
  useUI.getState().stopRest()
  navToWorkout()
}

/* ============================ add a routine mid-session ============================ */
// The workout header ⋮ → Add routine. Single-pick: a routine already in the session, or one
// with no exercises, is shown disabled and tagged. Picking one appends its entries (each
// stamped with its `rid`), extends `s.active.routineIds`, and re-derives the session name.
// `s.active.cur` is left where it is — the appended block is reached by scrolling / Next.
function AddRoutineToSession({ close }) {
  const st = useStore(s => s.S)
  const active = st.active
  if (!active) return null
  const inSession = new Set([].concat(active.routineIds || []))
  const add = r => {
    const entries = buildSessionEntries(sessionHistory(st), r).map(e => ({ ...e, rid: r.id }))
    update(s => {
      if (!s.active) return
      // A session kept out of progression as a whole (the header ⋮) keeps the routine's
      // exercises out too, the same as an exercise added on its own.
      s.active.entries.push(...entries.map(e => joinSessionNoProg(s.active, e)))
      s.active.routineIds = [...[].concat(s.active.routineIds || []), r.id]
      if (!s.active.customName) {
        s.active.name = deriveSessionName(s.active.routineIds.map(id => s.routines.find(x => x.id === id)?.name).filter(Boolean))
      }
    })
    close()
    toast(t('{0} added ({1})', r.name, exCount(r.ex.length)))
  }
  return <>
    <h3>{t('Add routine')}</h3>
    <div className="list">
      {st.routines.map(r => {
        const already = inSession.has(r.id)
        const empty = !(r.ex || []).length
        const disabled = already || empty
        return <div key={r.id} className={'item' + (disabled ? ' disabled' : '')} aria-disabled={disabled || undefined}
          {...tappable(disabled ? null : () => add(r))}>
          <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
          <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
          {already ? <span className="tag">{capFirst(t('already added'))}</span> : empty ? <span className="tag">{capFirst(t('no exercises'))}</span> : <Icon name="chevronRight" className="chev" />}
        </div>
      })}
    </div>
  </>
}
export function addRoutineToSessionSheet() {
  if (!S().active) return
  ui().openSheet(close => <AddRoutineToSession close={close} />)
}

/* ============================ exercise notes ============================
   Two notes, one sheet, because from the user's side it is one question — "what do I want to
   remember about this exercise?" — with two different lifetimes:

     · today's note belongs to this session and is stored on the workout entry. It is history:
       what happened, how it felt. The PIN is the user saying "this one is for next time", which
       only they can know at the moment of writing — see pinnedNoteFor.
     · the standing note belongs to the exercise itself and lives in S.exNotes. Seat height, pin
       position, a form cue. True every session, so it is shown every session and never expires.

   A routine's own `note` (a plan's instruction for this exercise) is edited in the config sheet
   and is deliberately not here: it belongs to the plan, not to the day or to the movement. */
function ExerciseNote({ entryIdx, close }) {
  const noteRef = useRef(null)
  const onNoteFocus = useSheetKeyboard(noteRef)
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const A = st.active
  const editing = !!A?.editingWorkoutId
  const entry = A ? A.entries[entryIdx] : null
  const ex = entry ? exOr(entry.id) : null
  const [note, setNote] = useState(entry?.note || '')
  const [pin, setPin] = useState(!!entry?.notePin)
  const [standing, setStanding] = useState(entry ? (st.exNotes?.[entry.id] || '') : '')
  // Only true at one gym ("seat 4" on that brand of machine): pinned at the active gym (lib/journal.js).
  const gym = !editing ? activeGym(st) : null
  const [atGym, setAtGym] = useState(gym && entry ? gymNoteText(st, gym.id, entry.id) : '')
  useEffect(() => { if (!entry) close() }, [!entry])
  if (!entry) return null

  const save = () => {
    const today = note.trim().slice(0, NOTE_MAX)
    const always = standing.trim().slice(0, NOTE_MAX)
    update(s => {
      const e = s.active?.entries?.[entryIdx]
      if (e) {
        if (today) { e.note = today; if (pin) e.notePin = true; else delete e.notePin }
        else { delete e.note; delete e.notePin }
      }
      if (!editing) {
        s.exNotes = s.exNotes || {}
        if (always) s.exNotes[entry.id] = always
        else delete s.exNotes[entry.id]
      }
      if (gym && atGym.trim() !== gymNoteText(st, gym.id, entry.id)) s.gymNotes = withGymNote(s.gymNotes, gym.id, entry.id, atGym)
    })
    close()
  }

  return <>
    <h3 className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
    <div className="small muted" style={{ marginBottom: 6 }}>{t('This session')}</div>
    <NoteField ref={noteRef} rows={3} maxLength={NOTE_MAX} value={note}
      placeholder={t('How it went, what to change. Saved with today’s workout.')}
      onFocus={onNoteFocus} onChange={e => setNote(e.target.value)} onSave={save} />
    <div style={{ height: 10 }} />
    <div className="sect-b">
      <Row icon="pin" iconTint="var(--yellow)" title={t('Show this next time')}
        subtitle={t('Brings it up again the next time you train this exercise.')}>
        <Switch checked={pin} onChange={setPin} disabled={!note.trim()} />
      </Row>
    </div>
    {!editing && <>
      <div style={{ height: 18 }} />
      <div className="small muted" style={{ marginBottom: 6 }}>{t('Always for this exercise')}</div>
      <NoteField rows={2} maxLength={NOTE_MAX} value={standing}
        placeholder={t('Seat height, pin position, a form cue. Shown every session.')}
        onChange={e => setStanding(e.target.value)} onSave={save} />
    </>}
    {gym && <>
      <div style={{ height: 18 }} />
      <div className="small muted" style={{ marginBottom: 6 }}><Icon name="mapPin" style={{ marginInlineEnd: 4, verticalAlign: '-2px' }} />{t('Only at {0}', gymLabel(gym))}</div>
      <NoteField rows={2} maxLength={NOTE_MAX} value={atGym}
        placeholder={t('The machine here, the rack you like. Shown when you train at this gym.')}
        onChange={e => setAtGym(e.target.value)} onSave={save} />
    </>}
    <div style={{ height: 18 }} />
    <Button variant="primary" className="note-sheet-save" onClick={save}>{t('Save')}</Button>
  </>
}
export const exerciseNoteSheet = entryIdx => ui().openSheet(close => <ExerciseNote entryIdx={entryIdx} close={close} />)

// Seat height, pin, handle and a note for one machine at the gym in use (lib/machine-settings.ts),
// shown as a line under the exercise's name in the workout.
function MachineSheet({ exId, close }) {
  const ex = exOr(exId)
  const live = useStore(s => s.S)
  const gym = activeGym(live)
  const [m, setM] = useState(() => machineOf(useStore.getState().S, exId))
  const field = (k, label, ph) => <label className="small muted" style={{ display: 'block', marginBottom: 12 }}>{label}
    <input className="input" maxLength={200} value={m[k] || ''} placeholder={ph} style={{ marginTop: 4 }}
      onChange={e => setM(x => ({ ...x, [k]: e.target.value }))} /></label>
  return <>
    <h3 className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
    <div className="small muted" style={{ marginBottom: 14 }}>{gym ? t('Machine settings at {0}', gymLabel(gym)) : t('Machine settings')}</div>
    {field('seat', t('Seat height'), '4')}
    {field('pin', t('Pin'), '7')}
    {field('handle', t('Handle'), 'B')}
    {field('note', t('Note'), t('Anything else about this machine'))}
    <Button variant="primary" onClick={() => { update(s => { s.machineSettings = withMachine(s, exId, m) }); close() }}>{t('Save')}</Button>
  </>
}
export const machineSheet = exId => ui().openSheet(close => <MachineSheet exId={exId} close={close} />)

// A note on one set (lib/set-notes.js): the set menu's Note, or a tap on the note under the row.
// Saved on the row, so it goes with the workout when it is finished, and with the set when the
// set is removed.
function SetNote({ entryIdx, setIdx, title, close }) {
  const noteRef = useRef(null)
  const onNoteFocus = useSheetKeyboard(noteRef)
  const row = useStore(s => s.S.active?.entries?.[entryIdx]?.sets?.[setIdx])
  const update = useStore(s => s.update)
  const [had] = useState(() => setNoteOf(row))
  const [note, setNote] = useState(had)

  useEffect(() => { if (!row) close() }, [!row])
  if (!row) return null

  const save = text => {
    update(s => {
      const rows = s.active?.entries?.[entryIdx]?.sets
      if (rows?.[setIdx]) rows[setIdx] = withSetNote(rows[setIdx], text)
    }, true)
    close()
  }

  return <>
    <h3>{title || t('Set note')}</h3>
    <NoteField ref={noteRef} rows={2} maxLength={SET_NOTE_MAX} value={note}
      placeholder={t('Grip slipped, a little twinge, felt easy…')} aria-label={t('Set note')}
      onFocus={onNoteFocus} onChange={event => setNote(event.target.value)} onSave={() => save(note)} />
    <div style={{ height: 18 }} />
    <Button variant="primary" className="note-sheet-save" onClick={() => save(note)}>{t('Save')}</Button>
    {had && <><div style={{ height: 8 }} /><Button variant="ghost" className="dim" icon="trash" onClick={() => save('')}>{t('Remove note')}</Button></>}
  </>
}

export const setNoteSheet = (entryIdx, setIdx, title) =>
  ui().openSheet(close => <SetNote entryIdx={entryIdx} setIdx={setIdx} title={title} close={close} />)

/* The session note: how the whole workout went, as opposed to how one exercise went. It lives
   on the active session, so buildCompletedWorkout carries it onto the finished workout and it
   shows up again in history — where it stays editable. Written here rather than only after the
   fact because "notes you can write during a workout" is the point; a note you can only add
   once the session is filed is a different, smaller feature. */
function SessionNote({ close }) {
  const noteRef = useRef(null)
  const onNoteFocus = useSheetKeyboard(noteRef)
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const A = st.active
  const [note, setNote] = useState(A?.note || '')
  useEffect(() => { if (!A) close() }, [!A])
  if (!A) return null

  const save = () => {
    const text = note.trim().slice(0, NOTE_MAX)
    update(s => { if (!s.active) return; if (text) s.active.note = text; else delete s.active.note })
    close()
  }

  return <>
    <h3>{t('Session note')}</h3>
    <NoteField ref={noteRef} rows={4} maxLength={NOTE_MAX} value={note}
      placeholder={t('How the session went as a whole.')}
      onFocus={onNoteFocus} onChange={e => setNote(e.target.value)} onSave={save} />
    <div style={{ height: 18 }} />
    <Button variant="primary" className="note-sheet-save" onClick={save}>{t('Save')}</Button>
  </>
}
export const sessionNoteSheet = () => ui().openSheet(close => <SessionNote close={close} />)

function RenameWorkout({ close }) {
  const inputRef = useRef(null)
  const onFocus = useSheetKeyboard(inputRef)
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const A = st.active
  const [name, setName] = useState(A?.name || '')
  useEffect(() => { if (!A) close() }, [!A])
  if (!A) return null

  const trimmed = name.trim().slice(0, 60)
  const canSave = trimmed.length > 0

  const save = () => {
    if (!canSave) return
    update(s => {
      if (!s.active) return
      s.active.name = trimmed
      s.active.customName = true
    })
    close()
  }

  return <>
    <h3>{t('Rename workout')}</h3>
    <input ref={inputRef} className="input" type="text" autoFocus maxLength={60} value={name}
      placeholder={t('Workout title')}
      onFocus={onFocus} onChange={e => setName(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && canSave) save() }} />
    <div style={{ height: 18 }} />
    <Button variant="primary" disabled={!canSave} onClick={save}>{t('Save')}</Button>
  </>
}
export const renameWorkoutSheet = () => ui().openSheet(close => <RenameWorkout close={close} />)

// A superset's own name and rest between rounds (#292), from the routine editor.
// A group's settings: its name, and how it is done (lib/circuit.js). A superset at your own pace,
// or on the clock: a circuit, an AMRAP, an EMOM, intervals or the run/walk program. Each type shows
// only what it needs, so an EMOM asks for two numbers and nothing else.
const CIRCUIT_TYPES = ['superset', 'circuit', 'amrap', 'emom', 'intervals', 'segments', 'runwalk']
const typeOf = c => (!c ? 'superset' : c.program === 'runwalk' ? 'runwalk' : c.mode)
function SupersetSettings({ meta, onSave, close, single = false }) {
  const inputRef = useRef(null)
  const onFocus = useSheetKeyboard(inputRef)
  const [name, setName] = useState(meta.name || '')
  const [rest, setRest] = useState(meta.rest || 0)
  // A short rest between the members inside a round (#1656), off by default. Only a superset
  // has one: a circuit has its own rest between stations.
  const [gap, setGap] = useState(meta.gap || 0)
  const [circuit, setCircuitCfg] = useState(cleanCircuit(meta.circuit))
  const type = typeOf(circuit)
  const patch = p => setCircuitCfg(c => cleanCircuit({ ...c, ...p }))
  const save = () => { onSave({ name: name.trim().slice(0, SG_NAME_MAX), rest, gap: type === 'superset' ? gap : 0, circuit }); close() }
  const pick = v => setCircuitCfg(v === 'superset' ? null : defaultCircuit(v))
  const typeName = v => (v === 'superset' ? t('Superset') : modeName(v === 'runwalk' ? { program: 'runwalk' } : { mode: v }))
  const timeRow = (icon, title, field, { min = 0, max = REST_MAX, off = null } = {}) => <Row icon={icon} iconTint="var(--orange)" title={title}
    value={fmtDuration(circuit[field], off ? { off } : {})} accessory="chevron"
    onClick={() => durationSheet({ title, value: circuit[field], min, max, off, onDone: v => patch({ [field]: v }) })} />
  const countRow = (icon, title, field, min, max) => <Row icon={icon} title={title}>
    <Stepper value={circuit[field]} min={min} max={max} decimal={false} ariaLabel={title} onChange={v => patch({ [field]: v })} />
  </Row>
  // A superset without a round rest of its own rests as long as its longest exercise rest. Said
  // under the title rather than beside it: as the value it left the title a word wide at 390,
  // "Rest after each round" on four lines (QA 1.4.7).
  const longest = rest > 0 || type !== 'superset' ? null : t('Longest exercise rest')
  const roundRest = <Row icon="timer" iconTint="var(--orange)" title={t('Rest after each round')} subtitle={longest}
    value={rest > 0 ? fmtRest(rest) : longest ? null : t('Off')} accessory="chevron"
    onClick={() => durationSheet({ title: t('Rest after each round'), value: rest, max: REST_MAX, off: type === 'superset' ? t('Longest exercise rest') : t('Off'),
      footer: type === 'superset' ? t('Without one, the superset rests as long as its longest exercise rest.') : null, onDone: setRest })} />
  return <>
    <h3>{type === 'superset' ? t('Superset') : typeName(type)}</h3>
    <input ref={inputRef} className="input" type="text" maxLength={SG_NAME_MAX} value={name}
      placeholder={t('Name, e.g. Arm finisher')} onFocus={onFocus} onChange={e => setName(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') save() }} />
    <div style={{ height: 12 }} />
    <div className="list">
      <SelectRow icon="stopwatch" title={t('How it runs')} sheetTitle={t('How it runs')} value={type} onChange={pick}
        options={CIRCUIT_TYPES.filter(v => !(single && v === 'superset')).map(v => ({ value: v, label: typeName(v), subtitle: t(MODE_HINT[v]) }))} />
    </div>
    {circuit && <div className="small dim" style={{ margin: '6px 2px 0' }}>{t(MODE_HINT[type])}</div>}
    <div style={{ height: 12 }} />
    <div className="list">
      {type === 'superset' && <>
        <Row icon="timer" iconTint="var(--orange)" title={t('Rest between exercises')}
          value={gap > 0 ? fmtRest(gap) : t('Off')} accessory="chevron"
          onClick={() => durationSheet({ title: t('Rest between exercises'), value: gap, max: REST_MAX, off: t('Off'), onDone: setGap })} />
        {roundRest}
      </>}
      {type === 'circuit' && <>{countRow('repeat', t('Rounds'), 'rounds', 1, 50)}{timeRow('timer', t('Rest between stations'), 'gap', { max: 300, off: t('Off') })}{roundRest}</>}
      {type === 'amrap' && timeRow('stopwatch', t('Time cap'), 'cap', { min: 60, max: 3600 })}
      {type === 'emom' && <>{timeRow('stopwatch', t('A new interval every'), 'every', { min: 10, max: 600 })}{countRow('repeat', t('Intervals'), 'count', 1, 99)}</>}
      {type === 'intervals' && <>{timeRow('bolt', t('Work'), 'work', { min: 5, max: 3600 })}{timeRow('timer', t('Rest'), 'rest', { max: 600, off: t('Off') })}{countRow('repeat', t('Rounds'), 'rounds', 1, 50)}{roundRest}</>}
      {type === 'segments' && <SegmentBuilder cfg={circuit} S={S()} onChange={setCircuitCfg} />}
      {type === 'runwalk' && <>{countRow('figureRun', t('Level'), 'level', 1, RUNWALK.length)}
        <Row icon="info" title={t('Run {0}, walk {1}, {2} times', fmtDuration(circuit.work), fmtDuration(circuit.rest), circuit.rounds)} subtitle={t('After a {0} warm-up walk.', fmtDuration(RUNWALK_WARM))} /></>}
    </div>
    {circuit && <div className="small dim" style={{ margin: '6px 2px 0' }}>{t('Each exercise is a station. Its own reps and weight are what one round asks for.')}</div>}
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const supersetSheet = (meta, onSave, opts = {}) => ui().openSheet(close => <SupersetSettings meta={meta} onSave={onSave} close={close} single={!!opts.single} />)

/* Drop-set drops and rest-pause bursts are edited inline on the set row itself (Workout.jsx) —
   no sheet, no timer. A planned exercise (see the "Intensifier" config below) arrives with them
   already computed via applyIntensifierPlan; an unplanned straight set can still grow one live
   by tapping "+ Drop"/"+ Burst", which appends with the same suggested-next-value math. */

// Shown when the last exercise's last set is checked — finish, or keep going.
function WorkoutComplete({ close }) {
  return <div style={{ textAlign: 'center', padding: '8px 0' }}>
    <div style={{ fontSize: '2.75rem', display: 'flex', justifyContent: 'center', color: 'var(--acc-ink)' }}><Icon name="checkCircle" /></div>
    <h3 style={{ margin: '8px 0' }}>{t("That's the whole workout")}</h3>
    <div className="muted small" style={{ marginBottom: 16 }}>{t('All exercises done. Nice work. Finish up, or add another one if you’ve got more in you.')}</div>
    <Button variant="primary" icon="flag" onClick={() => { close(); finishWorkout() }}>{t('Finish workout')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={() => { close(); useUI.getState().toast(t('Keep going: tap “+ Add exercise” below')) }}>{t('Continue workout')}</Button>
  </div>
}
export const workoutCompleteSheet = () => ui().openSheet(close => <WorkoutComplete close={close} />, { kind: 'center' })

export function saveWorkoutEdits(onExit = () => nav('/history')) {
  // A save decision left open after the editor already closed (a second prompt from a route
  // exit that raced the first save) has nothing to save or delete: it only finishes leaving.
  if (!S().active?.editingWorkoutId) { onExit(); return }
  // An edit that unticked or removed every set would save a workout with nothing in it, which
  // the history would still list and count as a training day. Deleting it is what that edit
  // means; Keep editing goes back to the sets.
  if (editLeftEmpty(S().active)) {
    confirmSheet({
      title: t('Delete workout?'),
      message: t('No sets are left in this workout, so there is nothing to save. Delete it from your history?') + mediaGoesToo(editedRecord(S())),
      confirmText: t('Delete workout'), cancelText: t('Keep editing'), danger: true,
      onConfirm: () => {
        useStore.getState().deleteHistoryEdit()
        useUI.getState().stopRest()
        useUI.getState().stopWork()
        useStore.getState().autoBackupNow()
        toast(t('Workout deleted'))
        onExit()
      },
    })
    return
  }
  try {
    useStore.getState().saveHistoryEdit()
    useUI.getState().stopRest()
    useUI.getState().stopWork()
    useStore.getState().autoBackupNow()
    toast(t('Workout updated'))
    onExit()
  } catch (error) { toast(t(error.message)) }
}

// The one save prompt that may be open: { id, onExit }. Closing the editor and a route exit
// can both ask in the same moment (the X, then the route change its tap set off); a second
// prompt stacked under the first came back after Save changes and asked all over again
// (QA 10-06). The second ask now joins the open prompt and only says where to go after it.
let savePrompt = null
const promptOpen = () => !!savePrompt && useUI.getState().sheets.some(x => x.id === savePrompt.id)

export function exitWorkoutEdit(onExit = () => nav('/history')) {
  if (!S().active?.editingWorkoutId) { onExit(); return }
  if (promptOpen()) { savePrompt.onExit = onExit; return }
  const prompt = { id: null, onExit }
  const done = () => prompt.onExit()
  const leave = () => {
    // A stale prompt's Don't save must not throw away whatever is in S.active by now.
    if (!S().active?.editingWorkoutId) { done(); return }
    useStore.getState().discardHistoryEdit()
    useUI.getState().stopRest()
    useUI.getState().stopWork()
    done()
  }
  // Nothing to save: closing just closes, as it does for a workout only looked at.
  if (editChangesNothing(S())) { leave(); return }
  prompt.id = ui().openSheet(close => <>
    <h3>{t('Save workout changes?')}</h3>
    <p className="muted">{t('Save your edits to this workout, or keep the original record.')}</p>
    <Button variant="primary" onClick={() => { close(); saveWorkoutEdits(done) }}>{t('Save changes')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={() => { close(); leave() }}>{t("Don't save")}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Keep editing')}</Button>
  </>, { kind: 'center' })?.id
  savePrompt = prompt
}

// "60 kg × 5, 5, 4", or "60×5 · 62.5×5" when the weight changed between sets; a bodyweight lift
// without load is just its reps. A set taken to failure keeps its "F", as it does in the history,
// and a band set its colours, "12 × Red".
// In a right-to-left language every set is an isolate of its own, its numbers a left-to-right run
// inside it: a Hebrew "כ" (F) loose in the run of numbers turned the list round (QA 1.4.7).
// Elsewhere isoRun and ltrRun hand the text back as it is.
// A rest-pause set reads as its bursts, "60 kg × 8+4+2+1+1", and a drop set with its drops,
// "100 kg × 8 ↘ 80×6", the way the set labels write them (finish-compare.js `rt` and `drops`).
export function setsLine(sets, unit) {
  const ws = new Set(sets.map(s => s.w))
  const tail = s => (s.drops?.length ? s.drops.map(d => ' ↘ ' + (d.w > 0 ? fmtNum(d.w) + '×' : '') + d.r).join('') : '')
    + (s.bands?.length ? ' × ' + bandText(s.bands) : '') + (s.f ? ' ' + t('F') : '')
  const one = (s, nums) => (tail(s) ? isoRun(ltrRun(nums) + tail(s)) : isoRun(nums))
  const reps = s => s.rt || String(s.r)
  if (ws.size === 1) {
    const w0 = sets[0].w
    return isoRun((w0 > 0 ? fmtNum(w0) + ' ' + unit + ' × ' : '') + sets.map(s => one(s, reps(s))).join(', '))
  }
  return sets.map(s => one(s, (s.w > 0 ? fmtNum(s.w) + '×' : '') + reps(s))).join(' · ')
}
// The holds of a session the same way: "0:45, 0:45, 0:45", "10 kg × 1:00, 1:00" with weight added,
// and a per-side hold side by side, "L 0:30, 0:30  ·  R 0:30, 0:25". Each hold isolated as above.
export function holdsLine(sets, unit) {
  const time = (s, nums) => isoRun(s.f ? ltrRun(nums) + ' ' + t('F') : nums)
  const one = list => {
    if (new Set(list.map(s => s.w)).size === 1) return (list[0].w > 0 ? fmtNum(list[0].w) + ' ' + unit + ' × ' : '') + list.map(s => time(s, fmtSec(s.sec))).join(', ')
    return list.map(s => time(s, (s.w > 0 ? fmtNum(s.w) + '×' : '') + fmtSec(s.sec))).join(' · ')
  }
  const groups = [['', sets.filter(s => !s.side)], ['L', sets.filter(s => s.side === 'L')], ['R', sets.filter(s => s.side === 'R')]].filter(g => g[1].length)
  return groups.map(([k, list]) => isoRun((k ? t(k) + ' ' : '') + one(list))).join('  ·  ')
}
// The reps of "Next time": a per-side lift says what each side opens at, "10 per side", or each
// side on its own when they differ, "L 10 · R 9", never the both-sides total (#2065).
export function nextReps(next) {
  const plus = next.amrap ? '+' : ''
  const sd = next.sides
  if (!sd) return next.r + plus
  if (sd.L === sd.R) return fmtNum(sd.L) + plus + ' ' + t('per side')
  return t('L') + ' ' + fmtNum(sd.L) + plus + ' · ' + t('R') + ' ' + fmtNum(sd.R) + plus
}
const TREND = { 1: ['arrowUp', 'var(--green)'], 0: ['minus', 'var(--text-2)'], [-1]: ['arrowDown', 'var(--orange)'] }
function LastAndNext({ st, w }) {
  const rows = finishCompare(st, w)
  if (!rows.length) return null
  const nextWord = { up: t('step up'), hold: t('same again'), down: t('lighter'), deload: t('deload'), shorter: t('shorter') }
  // One line for what was lifted and what was held: an exercise done both ways shows both.
  const line = (id, sets, holds) => [sets?.length ? setsLine(sets.map(x => viewRow(st, id, x)), exUnitOf(st, id)) : '', holds?.length ? holdsLine(holds.map(x => viewRow(st, id, x)), exUnitOf(st, id)) : ''].filter(Boolean).join('  ·  ')
  return <div style={{ textAlign: 'start', marginBottom: 14 }}>
    <h4 className="sec">{t('Last time and next time')}</h4>
    <div className="list">{rows.map(row => {
      const ex = EXIDX[row.id]
      const tr = row.trend == null ? null : TREND[row.trend]
      return <div key={row.id} className="item" style={{ display: 'block' }}>
        <div className="row between" style={{ gap: 8 }}>
          <span className={'tt ' + exerciseNameClass(ex)} style={{ fontWeight: 600 }}>{ex ? exerciseNameFor(ex) : row.id}</span>
          {tr ? <span style={{ color: tr[1], display: 'inline-flex' }} aria-label={row.trend > 0 ? t('Up on last time') : row.trend < 0 ? t('Down on last time') : t('Same as last time')}><Icon name={tr[0]} /></span>
            : <span className="tag nocap">{t('First time')}</span>}
        </div>
        <div className="small">{t('Today')}: {line(row.id, row.today, row.holds)}</div>
        {(row.last || row.lastHolds) && <div className="small dim">{t('Last time')}: {line(row.id, row.last, row.lastHolds)}</div>}
        {row.next && <div className="small accent">{t('Next time')}: {isoRun((row.next.w != null ? fmtNum(shownWeight(st, row.id, row.next.w)) + ' ' + exUnitOf(st, row.id) : '') + (row.next.w != null && row.next.r != null ? ' × ' : '') + (row.next.r != null ? nextReps(row.next) : '') + (row.next.bands ? ' × ' + bandText(row.next.bands) : ''))} · {row.next.sets > 0 && row.today?.length && row.next.sets !== row.today.length ? tn('{0} set', '{0} sets', row.next.sets) + ' · ' : ''}{nextWord[row.next.kind]}</div>}
        {row.nextHold && <div className="small accent">{t('Next time')}: {isoRun((row.nextHold.w != null ? fmtNum(shownWeight(st, row.id, row.nextHold.w)) + ' ' + exUnitOf(st, row.id) + ' × ' : '') + fmtSec(row.nextHold.sec))}{row.nextHold.side ? ' · ' + t('per side') : ''} · {nextWord[row.nextHold.kind]}</div>}
      </div>
    })}</div>
  </div>
}

// The cardio of the session, which "Last time and next time" leaves out: minutes, speed and the
// treadmill's incline as they were logged.
function CardioDone({ st, w }) {
  const rows = finishCardio(w)
  if (!rows.length) return null
  return <div style={{ textAlign: 'start', marginBottom: 14 }}>
    <h4 className="sec">{t('Cardio')}</h4>
    <div className="list">{rows.map((row, i) => {
      const ex = EXIDX[row.id]
      return <div key={i} className="item" style={{ display: 'block' }}>
        <span className={'tt ' + exerciseNameClass(ex)} style={{ fontWeight: 600 }}>{ex ? exerciseNameFor(ex) : row.id}</span>
        <div className="small">{row.sets.map(x => setLabel(row.id, x, row.target, speedUnitOf(st)) + hrLabel(x)).join('  ·  ')}</div>
      </div>
    })}</div>
  </div>
}

// Exercises added during a routine's session, offered to that routine for next time (#592). One
// tap adds them with today's setup; leaving the summary without it changes nothing.
function KeepInRoutine({ additions }) {
  const [added, setAdded] = useState({})
  if (!additions?.length) return null
  const keep = a => {
    let n = 0
    update(s => { n = addToRoutine(s.routines.find(r => r.id === a.routineId), a.ex) })
    setAdded(x => ({ ...x, [a.routineId]: true }))
    if (n) ui().toast(t('Routine updated'))
  }
  return <div style={{ textAlign: 'start', marginBottom: 14 }} data-keep-in-routine>
    <h4 className="sec">{t('New in this workout')}</h4>
    {additions.map(a => <div key={a.routineId} style={{ marginBottom: 8 }}>
      <div className="small dim" style={{ marginBottom: 6 }}>{a.ex.map(cfg => EXIDX[cfg.id] ? exerciseNameText(EXIDX[cfg.id]) : cfg.id).join(', ')}</div>
      {added[a.routineId]
        ? <div className="small accent row" style={{ gap: 6 }}><Icon name="checkCircle" /><span>{t('Added to “{0}”', a.name)}</span></div>
        : <Button icon="plusCircle" onClick={() => keep(a)}>{tn('Add it to “{1}”', 'Add them to “{1}”', a.ex.length, a.name)}</Button>}
    </div>)}
  </div>
}

// "Update <routine>" (#1705): a workout started from a routine that ended up different from it
// offers the differences to that routine (lib/routine-update.ts). Every part is ticked and can be
// unticked; "Not now" or leaving the summary changes nothing, and the workout stays as logged.
const exNameOf = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : id)
function routineChangeLine(st, c) {
  if (c.kind === 'swap') return t('Swap {0} for {1}', exNameOf(c.from), exNameOf(c.to))
  if (c.kind === 'remove') return t('Remove {0} from the routine', exNameOf(c.id))
  if (c.kind === 'add') return t('Add {0}', exNameOf(c.id))
  if (c.kind === 'order') return t('Do them in today’s order')
  if (c.kind === 'sets') return t('{0}: {1} → {2} sets', exNameOf(c.id), c.from, c.to)
  if (c.kind === 'rest') {
    const r = v => (v == null ? t('Default') : v === 0 ? t('No timer') : fmtRest(v))
    return t('{0}: {1} → {2}', exNameOf(c.id) + ' · ' + t('Rest'), r(c.from), r(c.to))
  }
  if (c.kind === 'weight') {
    const w = v => fmtNum(shownWeight(st, c.id, v)) + ' ' + exUnitOf(st, c.id)
    return t('{0}: {1} → {2}', exNameOf(c.id), w(c.from), w(c.to))
  }
  if (c.to.sec != null) return t('{0}: {1} → {2}', exNameOf(c.id), fmtSec(c.from.sec || 0), fmtSec(c.to.sec))
  if (c.to.m != null) return t('{0}: {1} → {2}', exNameOf(c.id), fmtMetres(c.from.m || 0), fmtMetres(c.to.m))
  const reps = p => (p.repsMin ? `${p.repsMin}–${p.reps}` : String(p.reps ?? '–'))
  return t('{0}: {1} → {2} reps', exNameOf(c.id), reps(c.from), reps(c.to))
}
// A swap takes over the slot the way a planned backup does in a session when it is one of the
// slot's backups (the old exercise becomes the first backup), else the way the editor's Replace
// does. `s` is the store draft, with this workout already saved: the swapped-in exercise's weight
// comes from its own history, today included.
const offerSwap = (s, rid) => (slot, id) => (Array.isArray(slot.subs) && slot.subs.includes(id)
  ? backupSlotConfig(slot, id, s, rid, x => !!EXIDX[x])
  : replaceSlotExercise(slot, id, s, rid))

function UpdateRoutine({ offers }) {
  const st = useStore(s => s.S)
  const [picked, setPicked] = useState(() => Object.fromEntries((offers || []).map(o => [o.routineId, o.changes.map(c => c.key)])))
  const [shut, setShut] = useState({})
  if (!offers?.length) return null
  const toggle = (rid, key) => setPicked(p => ({ ...p, [rid]: p[rid].includes(key) ? p[rid].filter(k => k !== key) : [...p[rid], key] }))
  const keep = o => {
    const keys = picked[o.routineId] || []
    let applied = null, gone = false, before = null, after = null
    update(s => {
      const r = s.routines.find(x => x.id === o.routineId)
      if (!r) { gone = true; return }
      before = JSON.parse(JSON.stringify(r.ex))
      applied = applyRoutineOffer(r, o, keys, { swapSlot: offerSwap(s, r.id) })
      if (applied) after = JSON.stringify(r.ex)
    })
    if (gone || !applied) {
      ui().toast(gone ? t('That routine is gone, so there is nothing to update.') : t('“{0}” changed on another device meanwhile, so it stays as it is.', o.name))
      setShut(x => ({ ...x, [o.routineId]: 'gone' }))
      return
    }
    setShut(x => ({ ...x, [o.routineId]: 'done' }))
    // Undo puts the exercises back, as long as nothing has changed them since.
    ui().toast(t('Routine updated'), { action: t('Undo'), onAction: () => update(s => {
      const r = s.routines.find(x => x.id === o.routineId)
      if (r && JSON.stringify(r.ex) === after) r.ex = before
    }) })
  }
  return <div style={{ textAlign: 'start', marginBottom: 14 }} data-update-routine>
    {offers.map(o => {
      if (shut[o.routineId] === 'gone') return null
      if (shut[o.routineId] === 'done') return <div key={o.routineId} className="small accent row" style={{ gap: 6, marginBottom: 8 }}><Icon name="checkCircle" /><span>{t('“{0}” is up to date', o.name)}</span></div>
      const on = picked[o.routineId] || []
      return <div key={o.routineId} style={{ marginBottom: 10 }} data-offer={o.routineId}>
        <h4 className="sec">{t('Different from “{0}”', o.name)}</h4>
        <div className="small dim" style={{ marginBottom: 6 }}>{t('Keep any of it for next time? This workout stays as you logged it.')}</div>
        <div className="list">{o.changes.map(c => {
          const line = routineChangeLine(st, c)
          return <div key={c.key} className="item" data-change={c.key}>
            <span className="grow">{line}</span>
            <Check checked={on.includes(c.key)} onChange={() => toggle(o.routineId, c.key)} label={line} />
          </div>
        })}</div>
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <Button variant="tinted" icon="check" disabled={!on.length} onClick={() => keep(o)}>{tn('Keep {0} change', 'Keep {0} changes', on.length)}</Button>
          <Button variant="ghost" onClick={() => setShut(x => ({ ...x, [o.routineId]: 'gone' }))}>{t('Not now')}</Button>
        </div>
      </div>
    })}
  </div>
}

// The takeaway in one line (lib/workout-insight.js): volume against the last time this routine
// was done, a first time, and a lift of it that has stalled.
function FinishInsight({ w, st }) {
  const ins = useMemo(() => workoutInsight(st, w), [w, st.workouts])
  const parts = []
  if (ins.first) parts.push(t('First time doing this workout'))
  else if (ins.vol) parts.push(ins.vol.pct > 0 ? t('Volume up {0}% on last time', ins.vol.pct) : ins.vol.pct < 0 ? t('Volume down {0}% on last time', -ins.vol.pct) : t('Same volume as last time'))
  if (ins.stalled) parts.push(t('{0} has stalled', EXIDX[ins.stalled] ? exerciseNameFor(EXIDX[ins.stalled]) : ins.stalled))
  if (!parts.length) return null
  return <p className="fin-insight" data-fin-insight>{parts.join(' · ')}</p>
}

export const stepsOf = w => (Array.isArray(w?.steps?.n) ? w.steps.n : []).reduce((a, v) => a + (Number(v) || 0), 0)
function FinishSummary({ w, prs, e1prs = [], additions = [], offers = [], close }) {
  const st = useStore(s => s.S)
  const trained = loadOfWorkouts([w])
  // Read from the store, so a heart rate Health delivers after the summary opened shows up by itself.
  const live = useStore(s => s.S.workouts.find(x => x.id === w.id)) || w
  const hr = workoutHr(live)
  const hrr = hr ? hrRecovery(live) : null
  const stepsN = MOBILE ? stepsOf(live) : 0
  const zones = repZones([w])
  // The moment it is saved: the trophy pops in on a burst of confetti and the phone taps once.
  const [still] = useState(() => reducedMotion())
  useEffect(() => { haptic('success') }, [])
  // A line about what just happened (lib/encourage.js), picked once; Settings can turn it off.
  const [cheer] = useState(() => {
    const ins = workoutInsight(st, w)
    return lineFor(st, finishContext(finishFacts(st, w, { streak: streakNow(st).current, volPct: ins.vol?.pct ?? null })))
  })
  return <div style={{ textAlign: 'center', padding: '8px 0' }}>
    {/* Sticky, so the summary can be left from the top however far it has been scrolled. */}
    <div className="fin-x"><button type="button" className="iconbtn" aria-label={t('Close')} onClick={() => closeThenNav(close, '/home')}><Icon name="xmark" /></button></div>
    <div className={'fin-trophy' + (still ? ' still' : '')} style={{ fontSize: '2.75rem', display: 'flex', justifyContent: 'center', color: 'var(--acc-ink)', position: 'relative' }}>
      <span className="fin-trophy-art"><Icon name="trophy" /></span>{!still && <span className="fin-burst"><Burst /></span>}
    </div>
    <h3 style={{ margin: '8px 0' }}>{t('Workout complete')}</h3>
    {cheer && <p className="fin-cheer" data-fin-cheer>{cheer.text}</p>}
    <FinishInsight w={live} st={st} />
    <AutoEndedNote w={w} />
    <div className="tiles fin" style={{ textAlign: 'start' }}>
      <div className="tile"><div className="l">{t('Duration')}</div><div className="v v-sm">{fmtDur(w.end - w.start)}</div></div>
      <div className="tile"><div className="l">{t('Volume')}</div><div className="v v-sm"><CountUp value={sessionVolume(w, st)} from={0} ms={900} fmt={v => fmtVol(v, st.unit)} /></div></div>
      <div className="tile wide"><div className="l">{t('Sets')}</div><div className="v v-sm">{setsWorkCount(setsDone(w), workSetsDone(w))}</div></div>
      <div className="tile narrow"><div className="l">{t('PRs')}</div><div className="v v-sm">{prs.length || '–'}</div></div>
      {stepsN > 0 && <div className="tile full" data-fin-steps><div className="l">{t('Steps')}</div><div className="v v-sm">{fmtNum(stepsN)}</div></div>}
      {hr && <div className="tile full" data-fin-hr><div className="l">{t('Heart rate')}</div><div className="v v-sm">{t('{0} bpm', hr.avg)}<span className="v-max">{t('Max')} {hr.max}</span></div>{hrr && <div className="hr-rec small" data-fin-hrr>
        {hrr.recovery != null && <span>{t('Comes down {0} bpm in a rest', hrr.recovery)}</span>}
        {hrr.drift != null && <span>{hrr.drift >= 5 ? t('Up {0} bpm by the last sets', hrr.drift) : hrr.drift <= -5 ? t('Down {0} bpm by the last sets', -hrr.drift) : t('Steady from the first set to the last')}</span>}
      </div>}</div>}
    </div>
    {(prs.length > 0 || e1prs.length > 0) && <div style={{ textAlign: 'start', marginBottom: 12 }}>
      {prs.map(id => <div key={id} className="small accent row" style={{ gap: 6, alignItems: 'flex-start' }}><Icon name="trophy" style={{ fontSize: 'var(--fs-footnote)', marginTop: 2, flex: 'none' }} /><span>{t('New PR:')} <span className={exerciseNameClass(EXIDX[id])}>{EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id}</span></span></div>)}
      {e1prs.map(p => <div key={p.id} className="small accent row" style={{ gap: 6, alignItems: 'flex-start' }}><Icon name="chartLine" style={{ fontSize: 'var(--fs-footnote)', marginTop: 2, flex: 'none' }} /><span>{t('Best estimated 1RM:')} <span className={exerciseNameClass(EXIDX[p.id])}>{EXIDX[p.id] ? exerciseNameFor(EXIDX[p.id]) : p.id}</span> · {fmtNum(p.est)} {st.unit}</span></div>)}
    </div>}
    <WorkoutExtras w={live} st={st} />
    <SessionFeel w={live} />
    {zones.total > 0 && <div style={{ textAlign: 'start', marginBottom: 12 }} data-fin-zones>
      <h4 className="sec">{t('Rep ranges')}</h4>
      <RepZones amounts={zones.sets} total={zones.total} ariaLabel={t('Rep ranges')} />
    </div>}
    <CircuitResults w={w} />
    {/* Done is one tap away right under the numbers: the body map, what's next and the photo
        corner sit below it for whoever wants them, nobody has to scroll to leave (Discord). */}
    <div className="fin-actions">
      <Button variant="primary" onClick={() => closeThenNav(close, '/home')}>{t('Nice')}</Button>
      {/* The workout as a picture for a Story or a chat (components/ShareCard.jsx), the same
          card History's Share as image makes. */}
      {isOn(st, 'motivation') && <Button variant="tinted" icon="share" data-fin-share onClick={() => shareWorkoutSheet(S().workouts.find(x => x.id === w.id) || w)}>{t('Share')}</Button>}
    </div>
    {/* The workout as story cards to swipe through and share (lib/workout-story.js). */}
    {isOn(st, 'motivation') && w.id != null && <div className="fin-recap"><Button variant="ghost" icon="sparkles" data-fin-recap onClick={() => { closeThenNav(close, '/home'); openWorkoutStory(w.id) }}>{t('See your recap')}</Button></div>}
    <div style={{ height: 14 }} />
    <h4 className="sec" style={{ textAlign: 'start' }}>{t('What you just trained')}</h4>
    <BodyMap load={trained} body={st.body} hits={rankOf(trained).worked} />
    <div style={{ height: 14 }} />
    <LastAndNext st={st} w={w} />
    <CardioDone st={st} w={w} />
    <UpdateRoutine offers={offers} />
    <KeepInRoutine additions={additions} />
    {/* The moment for a progress photo or the clip of a set: the workout is already saved, so
        what is added here goes straight onto its record. */}
    <div style={{ textAlign: 'start' }}><WorkoutMediaSection w={w} hint /></div>
  </div>
}
export function finishWorkout() {
  if (S().active?.editingWorkoutId) { saveWorkoutEdits(); return }
  const A = S().active
  if (!A) return
  const done = setsDoneActive(A)
  const total = setUnitsTotal(A.entries)
  if (!done) { confirmSheet({ title: t('Nothing logged yet'), message: t('You haven’t checked off any sets. Finish the workout anyway?'), confirmText: t('Finish anyway'), onConfirm: doFinishWorkout }); return }
  if (done < total) { confirmSheet({ title: t('Finish early?'), message: tn('{0} set still unchecked. Finish the workout now?', '{0} sets still unchecked. Finish the workout now?', total - done), confirmText: t('Finish workout'), onConfirm: doFinishWorkout }); return }
  doFinishWorkout()
}
// The workout screen's Finish pill (v1.3.11): one sheet with both ways out, Finish and save or
// Discard. It says what finishWorkout's confirm would have said about sets still unchecked, so
// the save needs no second question. `onDiscard` is the screen's own discard, with its confirm.
// The editor of a saved workout still saves at once.
export function finishWorkoutSheet({ onDiscard } = {}) {
  if (S().active?.editingWorkoutId) { saveWorkoutEdits(); return }
  const A = S().active
  if (!A) return
  const done = setsDoneActive(A)
  const total = setUnitsTotal(A.entries)
  menuSheet({
    title: !done ? t('Nothing logged yet') : done < total ? t('Finish early?') : t('Finish workout?'),
    subtitle: !done ? t('You haven’t checked off any sets. Finish the workout anyway?')
      : done < total ? tn('{0} set still unchecked. Finish the workout now?', '{0} sets still unchecked. Finish the workout now?', total - done) : null,
    sections: [
      // Nothing logged: cancelling is the likelier ask, so it comes first (#2070).
      ...(!done && onDiscard ? [{ items: [{ icon: 'trash', danger: true, label: t('Cancel workout'), onClick: onDiscard }] }] : []),
      { items: [{ icon: 'flag', accent: true, label: t('Finish and save'), onClick: doFinishWorkout }] },
      ...(done && onDiscard ? [{ items: [{ icon: 'trash', danger: true, label: t('Discard workout'), onClick: onDiscard }] }] : []),
    ],
  })
}
// Finish and save without a question: the Apple Watch's Finish (lib/watch-sync.js) runs exactly
// what the phone's Finish and save runs.
// `end` and `auto` (lib/forgotten-workout.js): a workout that ended by itself is saved ending at
// its last set plus the usual rest, marked as such, and can be reopened for 24 hours.
export const finishWorkoutNow = (opts) => doFinishWorkout(opts && typeof opts === 'object' && !opts.nativeEvent ? opts : undefined)
function doFinishWorkout({ end: endAt, auto, kcal } = {}) {
  // A circuit's clock still running (store/useCircuit.js) stops first, so its result is saved too.
  useCircuit.getState().wrapUp()
  const st = S()
  const A = st.active
  if (!A) return
  const past = !!A.backfill
  // A workout logged into the past is held against the history before it, the way an edit of a
  // saved one is (rebuildPrHistory, below): it gains a badge it leads with, and a later session
  // it outdoes loses its own. It used to report none at all while the editor's Save awarded them
  // (QA 1.3.9). The confirmed weights are left alone either way.
  // The decision itself is lib/finish-workout.js sessionPrs, shared with the live trophy.
  const { prs, e1prs } = past ? { prs: [], e1prs: [] } : sessionPrs(st, A.entries, { workout: A })
  const autoEnd = !past && auto && Number(endAt) > 0 ? Math.max(Number(A.start) || 0, Math.min(Date.now(), Number(endAt))) : null
  // Finish tapped on a watch at `endAt` and heard of later (no `auto`): the workout ended as if
  // Finish had been tapped here at that moment, never before its last set.
  const lastTick = Math.max(0, ...(A.entries || []).flatMap(e => e.sets || []).map(x => (x && x.done && Number.isFinite(x.at) ? x.at : 0)))
  const tappedAt = !past && !auto && Number(endAt) > 0 ? Math.max(Number(A.start) || 0, lastTick, Math.min(Date.now(), Number(endAt))) : null
  const w = buildCompletedWorkout(A, {
    end: past ? backfillEnd(A) : autoEnd || (tappedAt ? sessionEnd(A, tappedAt) : sessionEnd(A)),
    prs,
    snapshotFor: e => isCustomEx(EXIDX[e.id]) ? exerciseMuscleSnapshot(EXIDX[e.id]) : null,
    brandFor: id => (isGymSplit(st, id) ? brandAt(st, id, A.gym?.id) : ''),
    tz: deviceZone(),
    nameFor: ids => deriveSessionName(ids.map(id => (st.routines || []).find(r => r && r.id === id)?.name).filter(Boolean)),
  })
  w.vol = workoutVolume(w)
  // A run/walk session's step up its ladder was only noted when the run ended (store/useCircuit.js);
  // it is taken below, with the save, and the saved workout does not carry it.
  if (Array.isArray(w.circuits)) w.circuits = withoutAdvances(w.circuits)
  // Ended by itself: said on the summary and in History, and Reopen kept here for 24 hours.
  if (autoEnd) { w.autoEnded = auto === 'left' ? 'left' : 'idle'; saveReopen(reopenRecord(st, A, w, { reason: w.autoEnded })) }
  // The calories a Wear OS watch measured (lib/watch-sync.js): Health Connect gets them, not the estimate.
  if (Number(kcal) > 0) w.kcal = Math.round(Number(kcal))
  // Read before the session is gone: the summary offers these to their routines (#592).
  const additions = past ? [] : routineAdditions(A, st.routines)
  let shown = w
  update(s => {
    if (past) {
      // Its start and end are in the past; the stamp says when it was logged, which is what a
      // merge after a reset elsewhere asks of it (lib/sync-merge.js sinceReset).
      stampWorkout(w)
      const replaced = A.backfill.replaceId ? s.workouts.find(x => x.id === A.backfill.replaceId) : null
      const touched = [...new Set([...(replaced?.entries || []), ...w.entries].map(e => e?.id).filter(id => id != null))]
      s.workouts = rebuildPrHistory(completeBackfill(s.workouts, A, w), touched, w)
      shown = s.workouts.find(x => x === w || (w.id != null && x.id === w.id)) || w
      prs.push(...[...(shown.prs || [])])
    } else {
      w.entries.forEach(e => {
        const mx = bestWeightForEntry(e)
        if (mx > 0 && beatsWeight(e.id, mx, (s.exWeights[e.id] || {}).w || 0)) s.exWeights[e.id] = { w: mx, d: w.d }
      })
      s.workouts.push(w)
    }
    // The run/walk ladder moves up now that the session is saved (lib/circuit.js).
    applyProgramAdvances(s.routines, A.circuits)
    // A session target (#972) is for one workout: this one, now saved, has used it.
    if (!past) s.sessionTargets = markUsed(s.sessionTargets, A.entries, w.id)
    s.active = null
    // A rotation pass this app manages starts its next pass the moment the last session lands
    // (lib/rotation.js). A planner's queue is left alone: it completes and waits for its writer.
    // A session redone first starts the pass over from it.
    restartOnRedo(s, w)
    refillAfter(s, w)
    // More loops (lib/loops.js) move on past what this session trained. A past workout does not.
    if (!past) advanceLoops(s, w)
  })
  useStore.getState().autoBackupNow()
  useUI.getState().stopRest()
  // A hold still counting (a plank left unchecked, then Finish early) goes with the workout, as
  // on Discard: its bar is app-wide and would chime over the summary, and its callback writes
  // into s.active, which is gone. What it held is not logged, like any set left unchecked.
  useUI.getState().stopWork()
  celebrationSound(snd(), 'finish')
  // The workout is saved: a sheet still open about it (the watch's Finish lands while "That's the
  // whole workout!" shows) would ask to finish it again once the summary closes.
  useUI.getState().closeAll()
  // What differs from the routines it was started from (#1705), read against the routines as
  // finishing left them. A routine offered there takes its additions along, so "New in this
  // workout" leaves that routine out.
  const offers = past ? [] : routineOffers(A, S().routines, { fromLast: startsFromLast(st), addedSlot: slotFromEntry }).filter(offersMoreThanAdditions)
  const kept = additions.filter(a => !offers.some(o => o.routineId === a.routineId))
  ui().openSheet(close => <FinishSummary w={shown} prs={prs} e1prs={e1prs} additions={kept} offers={offers} close={close} />, { kind: 'center', locked: true, wide: true })
}

/**
 * Reopen (lib/forgotten-workout.js): a workout that ended by itself goes back to running, as it
 * was, within 24 hours and on the device that ended it. False when that is no longer possible.
 */
export function reopenWorkout(wid) {
  const rec = readReopen()
  if (!rec || rec.wid !== wid || S().active) {
    if (S().active) toast(t('Finish the workout you’re on first, then reopen this one.'))
    return false
  }
  let ok = false
  update(s => { ok = applyReopen(s, rec) })
  if (!ok) return false
  saveReopen(null)
  useUI.getState().closeAll()
  nav('/workout')
  toast(t('Back in the workout. Pick up where you left off.'))
  return true
}

// "Ended by itself" on the summary and in History, with Reopen while it can be.
export function AutoEndedNote({ w, close }) {
  const [rec] = useState(() => readReopen())
  if (!w?.autoEnded) return null
  const when = fmtClock(w.end)
  return <div className="auto-ended" data-auto-ended>
    <Icon name="clock" className="auto-ended-i" />
    <div className="auto-ended-m">
      <div className="auto-ended-t">{w.autoEnded === 'left' ? t('Ended by itself when you left the gym') : t('Ended by itself after a quiet spell')}</div>
      <div className="auto-ended-s">{t('Saved as ending at {0}, after your last set and its rest.', when)}</div>
    </div>
    {canReopen(w, rec) && <Button size="sm" variant="tinted" onClick={() => { close?.(); reopenWorkout(w.id) }}>{t('Reopen workout')}</Button>}
  </div>
}
