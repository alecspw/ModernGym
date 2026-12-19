// The exercise settings sheet (sheets.jsx exConfigSheet): sets, reps, weight, progression, warm-ups
// and backups for one exercise of a routine or the live workout. Its own chunk (lib/lazy-sheets.js).
import { tempoSheet } from './components/Tempo.jsx'
import { COUNT_IN_CHOICES } from './lib/auto-holds.js'
import { normalizeTempo, repSec } from './lib/tempo.js'
import { cleanRepHold, REP_HOLD_MAX } from './lib/rep-hold.ts'
import { useEffect, useRef, useState } from 'react'
import { useStore } from './store/useStore.js'
import { exView, exUnitOf, viewTarget, storedTarget } from './lib/ex-unit.js'
import { useUI } from './store/useUI.js'
import { EXIDX, isCardio, isBodyweightEq, allExercises, isAssisted, isCustomEx } from './lib/exercises.ts'
import { exAvailable } from './lib/equipment.js'
import { fmtNum, cleanNum, exerciseNameText } from './lib/format.ts'
import { buildSets, defaultConfig, pickedExerciseConfig, modeOf, isBw, isPerSide, sideReps, MAX_PLANNED_WARMUPS, exLine } from './lib/history.ts'
import { dropGrid } from './lib/plates.ts'
import { t, tn, descFor, exerciseNameFor, exerciseNameClass } from './lib/i18n.js'
import { nameIn, said } from './lib/a11y-name.js'
import Stepper from './components/Stepper.jsx'
import { durationSheet } from './components/DurationWheel.jsx'
import { cleanBackups, cleanBackupConfigs, withBackups, MAX_BACKUPS } from './lib/routine-backups.js'
import { replaceSlotExercise } from './lib/routines.ts'
import { REST_MAX, fmtRest, restWheelValue } from './lib/duration.js'
import Icon from './components/Icon.jsx'
import { usesBands, withBandEx, setBandsOf, toggleSetBand } from './lib/bands.js'
import { BandChips } from './components/Bands.jsx'
import { Button, Switch, Segmented, SelectRow, Row, openSelectSheet } from './components/ui.jsx'
import ExerciseViews from './components/ExerciseViews.jsx'
import { backupSuggestions } from './lib/backup-suggestions.js'
import { MUSCLE_NAME } from './lib/muscles.ts'
import { best1RM } from './lib/onerm.ts'
import { isBellEx, dbLoadOf, dbLoadFor, canHaveStack, ownedWeightsFor, stepOwned } from './lib/dumbbells.ts'
import { nextStep } from './lib/weight-step.js'
import { mergeSlotEdit } from './lib/slot-edit.ts'
import { policyFor, profileRule, defaultIncrement, weightIncrement, POLICIES_FOR, POLICY_NAME, POLICY_DESC, MAX_BW_SETS, MAX_TRIPLE_SETS, DENSITY_FLOOR, dupReps } from './lib/progression.ts'
import { normalizeRepRange } from './lib/rep-range.js'
import { isBackoff, backoffWeights, backoffPctAt, BACKOFF_PCT_MIN, BACKOFF_PCT_MAX } from './lib/backoff.js'
import { isTmPolicy, tmParams, TM_DEFAULTS, TM_FACTOR } from './lib/training-max.ts'
import { failureSetsOf, failureFieldsOf } from './lib/failure-selection.ts'
import { isPyramid, normalizePyramid, normalizePyramidRest, normalizePyramidWeight, pyramidFromFlat, flatFromPyramid, pyramidLabel, PYRAMID_MAX, MAX_PYRAMID_SETS, PYRAMID_PRESETS } from './lib/pyramid.js'
import { speedUnitOf, toSpeed, fromSpeed } from './lib/speed.js'
import { clampIncline, inclineFits, INCLINE_MAX, INCLINE_STEP, clampLevel, levelFits, LEVEL_MAX } from './lib/incline.js'
import { ownExerciseRest, warmupTiersOf } from './lib/supersetFlow.js'
import WarmupConfig from './components/WarmupConfig.jsx'
import { warmupModeOf, ownRowsOf } from './lib/warmup-ramp.js'
import { buildSessionEntry } from './lib/session-start.js'
import { menuSheet, GymSplitRow, ExUnitRow, BarWeightEditor, DbLoadPicker, StackEditor, detailTags, FavButton, customExSheet, exercisePicker, exConfigSheet } from './sheets.jsx'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)
const ui = () => useUI.getState()

/* ============================ exercise config ============================ */
// Progression settings for one exercise (issue #17). Shown inside the config sheet because
// "how does this lift go up" belongs next to sets and reps, not in a separate screen. Left
// on "follow the routine" it inherits, so most people never touch it.
const progressionStepOf = (c, mode, ex, unit) =>
  c.inc >= 0 ? c.inc : (mode === 'time' ? 5 : defaultIncrement(ex.id, unit))
// Back-off sets step down by the same Step, so a plan using them needs one even with no rule.
// Bodyweight reps with nothing added (#583) have no load to step: they climb in reps, then sets
// (lib/progression.js climbsReps), so no step is asked for there.
const progressionStepIsValid = (step, policy, backoff = false, weightless = false) =>
  weightless || (policy === 'off' && !backoff) || (Number.isFinite(step) && step > 0)
const weightlessOf = (c, mode, bw) => mode === 'reps' && bw && !(Number(c.weight) > 0)
// Back-off sets (lib/backoff.js) are offered where there is a load to step down: rep work on a
// loaded exercise, not a pyramid (it owns each set), not a rest-pause (one work set), not an
// assistance machine (less load is harder there).
const backoffOffered = (c, mode, ex, bw) => mode === 'reps' && !bw && !isAssisted({ ...c, id: ex.id })
  && !(Array.isArray(c.pyramid) && c.pyramid.length) && c.intensifier?.type !== 'restpause'

// Double and triple progression both climb a rep range (`repsMin`..`reps`), so the sheet keeps it
// normalised for either.
// Accumulation (lib/training-max.ts) climbs the same range before its heavy phase.
const climbsRange = policy => policy === 'double' || policy === 'steady' || policy === 'triple' || policy === 'accumulation'
// The default % of a top set for "Top set, then % lighter" (giulioleuci's engine v2 template).
const BACKOFF_PCT_DEFAULT = 90
// Triple progression's set ceiling while it is being edited: never below the starting sets.
const setsMaxOf = c => Math.max(Math.max(1, Math.round(c.sets) || 1), Math.min(MAX_TRIPLE_SETS, Math.round(c.setsMax) || 0))

function ProgressionFields({ ex, mode, c, setC, routine, unit, perSide, bw, fallback, freestyle }) {
  const live = useStore(st => st.S)
  // The accumulation / intensification numbers sit behind "More".
  const [moreTm, setMoreTm] = useState(false)
  // Triple progression adds sets and then load. Bodyweight work with nothing added already climbs
  // reps and then sets on its own (the rep ceiling below), and has no load to finish the cycle
  // with, so it is not offered there.
  // Undulating days and shorter rests move a load too, so the same holds for them.
  // A training max (5/3/1, accumulation / intensification) is a load as well.
  const LOADED_ONLY = ['triple', 'undulating', 'density', 'wendler', 'accumulation']
  const options = (POLICIES_FOR[mode] || ['off']).filter(p => !LOADED_ONLY.includes(p) || !bw || c.weight > 0 || c.prog === p)
  if (options.length < 2) return null
  const inherited = policyFor({ id: ex.id }, routine, mode, fallback)
  // Freestyle has no routine to follow (#910). An exercise added there opens at what you did last
  // time (#50, lib/session-start.js buildSessionEntry) whatever rule it says, so the add and swap
  // sheets (`freestyle: 'add'`) offer no rule. A freestyle exercise's own settings mid-workout
  // (`'edit'`) rebuild its rows: with no rule at the numbers saved, with one picked by that rule
  // (Workout.jsx openProgressionSettings). It said "Follow the routine (Linear progression)".
  const active = freestyle === 'add' || (freestyle && !c.prog) ? 'off' : policyFor({ ...c, id: ex.id }, routine, mode, fallback)
  const inc = progressionStepOf(c, mode, ex, unit)
  const tmRule = mode === 'reps' && isTmPolicy(active)
  // A training-max rule plans every set's weight itself, so back-off sets are not offered beside it.
  const canBackoff = backoffOffered(c, mode, ex, bw) && !tmRule
  const backoff = canBackoff && c.backoff === true
  const pctMode = backoff && c.backoffPct != null
  // An empty training max starts from 90 % of the best estimated 1RM (training-max.ts startTm),
  // in the unit this sheet shows, on the step's grid.
  const tmFromBest = (() => {
    if (!tmRule || Number(c.tm) > 0) return null
    const best = best1RM(live, ex.id)?.est
    if (!(best > 0)) return null
    const shown = Number(viewTarget(live, ex.id, { weight: best }).weight) || 0
    const ideal = shown * TM_FACTOR
    return inc > 0 ? Math.max(inc, Math.round(Math.round(ideal / inc) * inc * 1000) / 1000) : Math.round(ideal * 10) / 10
  })()
  const weightless = weightlessOf(c, mode, bw)
  const invalid = !progressionStepIsValid(inc, active, backoff, weightless)
  // "26 → 24 → 22 kg": what the sets will open at, from the weight and step typed above.
  const setCount = Math.max(1, Math.round(c.sets) || 1)
  // The gym's plates or rack, as the session will build the % back-off rows (session-start.js);
  // only when the sheet shows the profile's unit, which is the one those are counted in.
  const pctGrid = pctMode && unit === (live.unit === 'lb' ? 'lb' : 'kg') ? dropGrid(live, { ...c, id: ex.id }) : null
  const preview = backoff && c.weight > 0 && inc > 0
    ? (pctMode
      ? Array.from({ length: setCount }, (_, k) => (k === 0 ? c.weight : backoffPctAt(c.weight, Number(c.backoffPct) || BACKOFF_PCT_DEFAULT, inc, pctGrid)))
      : backoffWeights(c.weight, setCount, inc)).map(fmtNum).join(' → ') + ' ' + unit
    : ''
  const stride = mode === 'reps' && perSide ? 2 : 1
  const range = climbsRange(active) ? normalizeRepRange(c.reps, c.repsMin, stride) : null
  const epleyEligible = mode === 'reps' && !isBw({ ...c, id: ex.id }) && !tmRule && (active === 'linear' || climbsRange(active))
  // What is typed is shown as typed, 0 for an emptied field included: shown as the default 90
  // instead, the field could not be emptied to type a new percentage.
  const deloadPercent = Math.round((c.deloadFactor != null && Number.isFinite(Number(c.deloadFactor)) ? Number(c.deloadFactor) : 0.9) * 100)
  const setRule = v => setC(x => {
    const next = { ...x, prog: v || undefined }
    // Greyskull's final set is taken to failure by design, so choosing it here switches "Last set
    // to failure" on too, unless it was already decided. Only the sheet's draft: nothing is
    // written until Save, and a plan saved before stays what it was.
    if (v === 'greyskull' && next.lastToFailure == null && next.failureSets == null) next.lastToFailure = true
    const picked = policyFor({ ...next, id: ex.id }, routine, mode, fallback)
    // Triple progression opens with room for two more sets, the usual 3 to 5.
    if (picked === 'triple' && !(next.setsMax > 0)) next.setsMax = Math.min(MAX_TRIPLE_SETS, Math.max(1, Math.round(next.sets) || 1) + 2)
    return climbsRange(picked)
      ? { ...next, ...normalizeRepRange(next.reps, next.repsMin, stride) }
      : next
  })
  return <>
    <h4 className="sec">{t('Progression')}</h4>
    {freestyle === 'add'
      ? <div className="small dim" style={{ marginBottom: 18 }}>{t('Freestyle repeats what you did last time, with no progression rule. Rules apply to exercises in a routine.')}</div>
      : <>
        <div className="sect-b" style={{ marginBottom: 8 }}>
          <SelectRow title={t('Rule')} sheetTitle={t('Progression')} value={c.prog || ''} onChange={setRule}
            options={[{ value: '', label: freestyle ? t('No rule (freestyle)') : t('Follow the routine ({0})', t(POLICY_NAME[inherited])) },
              ...options.map(p => ({ value: p, label: t(POLICY_NAME[p]) }))]} />
        </div>
        <div className="small dim" style={{ marginBottom: active === 'off' ? 18 : 10 }}>
          {freestyle && !c.prog ? t('Freestyle keeps the numbers you set. A rule picked here applies to this workout only.') : t(POLICY_DESC[active])}
        </div>
      </>}
    {/* Double progression on a weighted exercise fills this row with four steppers; `cfgrow-4`
        lets it wrap into two pairs on phones, where four abreast left the inputs a few px wide. */}
    {weightless && active !== 'off' && <div className="small dim" style={{ marginBottom: 12 }}>{t('Nothing to add in weight here: it goes up in reps, then sets.')}</div>}
    {(active !== 'off' || backoff) && (!weightless || climbsRange(active) || active === 'triple') && <div className={'row cfgrow' + ((active === 'double' && epleyEligible) || active === 'triple' ? ' cfgrow-4' : '')} style={{ marginBottom: 18 }}>
      {/* Under a training-max rule the step is the grid every share of the TM rounds to (and what
          "Add each cycle" starts from), so it says that (QA 1.4.7). */}
      {!weightless && <Stepper label={mode === 'time' ? t('Step (seconds)') : tmRule ? t('Round to ({0})', unit) : t('Step ({0})', unit)} value={inc}
        step={mode === 'time' ? 5 : 1.25} decimal={mode !== 'time'} invalid={invalid} className={invalid ? 'invalid' : ''}
        onStep={mode === 'time' ? undefined : (v, _s, dir) => nextStep(v, dir, unit)}
        onChange={v => setC(x => ({ ...x, inc: v }))} />}
      {climbsRange(active) && <>
        {/* The draft stays as typed: normalising on every keystroke turned "12" into 92 (the
            "1" was pulled above the lower bound first). Save and the engine normalise anyway. */}
        <Stepper label={t('Reps from')} value={c.repsMin ?? range.repsMin} step={stride} decimal={false}
          onChange={v => setC(x => ({ ...x, repsMin: v }))} />
        <Stepper label={t('Reps up to')} value={c.reps ?? range.reps} step={stride} decimal={false}
          onChange={v => setC(x => ({ ...x, reps: v }))} />
      </>}
      {/* Where triple progression stops adding sets; the Sets above are where it starts. */}
      {active === 'triple' && <Stepper label={t('Sets up to')} value={c.setsMax ?? setsMaxOf(c)} step={1} decimal={false}
        onChange={v => setC(x => ({ ...x, setsMax: v }))} />}
      {epleyEligible && <Stepper label={t('Deload 1RM (%)')} value={deloadPercent} step={5} min={50} max={95} decimal={false}
        onChange={v => setC(x => ({ ...x, deloadFactor: Number(v) / 100 }))} />}
      {/* Shorter rests stop at this floor; the start is the exercise's own rest (or the default). */}
      {active === 'density' && <Stepper label={t('Rest down to (s)')} value={c.restMin ?? DENSITY_FLOOR} step={15} min={15} max={600} decimal={false}
        onChange={v => setC(x => ({ ...x, restMin: v }))} />}
    </div>}
    {/* 5/3/1 and accumulation / intensification (lib/training-max.ts): the training max every
        weight is a share of, and what it grows by each cycle. An empty TM starts from the best
        estimated 1RM; neither is written unless set (commitDraft). */}
    {tmRule && <>
      <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Training max ({0})', unit)} value={Number(c.tm) > 0 ? c.tm : null} nullable
          placeholder={tmFromBest != null ? fmtNum(tmFromBest) : undefined} step={inc > 0 ? inc : 2.5}
          onStep={(v, s, dir) => (!(v > 0) && tmFromBest != null ? tmFromBest : Math.max(0, v + dir * s))}
          onChange={v => setC(x => ({ ...x, tm: v > 0 ? v : undefined }))} />
        {/* Grows by whole weight steps, 5 → 7.5 → 10 on a 2.5 step: the TM is loaded off the same
            grid. The Step stepper's list walk (nextStep) jumped 5 → 10 here (QA 1.4.7). */}
        <Stepper label={t('Add each cycle ({0})', unit)} value={c.tmInc > 0 ? c.tmInc : inc} step={inc > 0 ? inc : 2.5} min={inc > 0 ? inc : 0}
          onChange={v => setC(x => ({ ...x, tmInc: v }))} />
      </div>
      <div className="small dim" style={{ marginBottom: active === 'accumulation' ? 8 : 18 }}>
        {Number(c.tm) > 0 ? '' : tmFromBest != null ? t('90% of your best e1RM: {0} {1}.', fmtNum(tmFromBest), unit) + ' ' : t('No e1RM yet, so the first session sets the baseline.') + ' '}
        {/* With a TM to run on the line sits where Sets and Reps were (cycleSets); without one it is said here. */}
        {active === 'wendler' ? (Number(c.tm) > 0 || tmFromBest != null ? '' : t('Sets and reps come from the week of the cycle.')) : t('Then {0} × {1} at {2} % for {3} good sessions.', tmParams(c).intSets, tmParams(c).intReps, tmParams(c).intPct, tmParams(c).intWins)}
      </div>
      {active === 'accumulation' && <>
        <Button size="sm" variant="ghost" trailingIcon={moreTm ? 'chevronUp' : 'chevronDown'} aria-expanded={moreTm}
          style={{ marginBottom: moreTm ? 8 : 18 }} onClick={() => setMoreTm(v => !v)}>{t('More')}</Button>
        {moreTm && <div className="row cfgrow cfgrow-4" style={{ marginBottom: 18 }}>
          <Stepper label={t('Light (% of TM)')} value={c.accPct ?? TM_DEFAULTS.accPct} step={5} min={30} max={100} decimal={false}
            onChange={v => setC(x => ({ ...x, accPct: v }))} />
          <Stepper label={t('Heavy sets')} value={c.intSets ?? TM_DEFAULTS.intSets} step={1} min={1} max={10} decimal={false}
            onChange={v => setC(x => ({ ...x, intSets: v }))} />
          <Stepper label={t('Heavy reps')} value={c.intReps ?? TM_DEFAULTS.intReps} step={1} min={1} max={30} decimal={false}
            onChange={v => setC(x => ({ ...x, intReps: v }))} />
          <Stepper label={t('Heavy (% of TM)')} value={c.intPct ?? TM_DEFAULTS.intPct} step={5} min={30} max={100} decimal={false}
            onChange={v => setC(x => ({ ...x, intPct: v }))} />
          <Stepper label={t('Heavy sessions')} value={c.intWins ?? TM_DEFAULTS.intWins} step={1} min={1} max={20} decimal={false}
            onChange={v => setC(x => ({ ...x, intWins: v }))} />
        </div>}
      </>}
    </>}
    {/* What the three undulating days ask for, from the reps above. */}
    {active === 'undulating' && mode === 'reps' && <div className="small dim" style={{ marginTop: -8, marginBottom: 18 }}>
      {t('Medium {0} reps · heavy {1} · light {2}', dupReps({ ...c, id: ex.id }, 'medium'), dupReps({ ...c, id: ex.id }, 'heavy'), dupReps({ ...c, id: ex.id }, 'light'))}
    </div>}
    {invalid && <div className="small" role="alert" style={{ color: 'var(--red)', marginTop: -10, marginBottom: 18 }}>
      {t('Enter a positive step to use this progression rule.')}
    </div>}
    {/* Off by default and only written when on, so every plan saved before it stays the shape
        it was. The step is the one above: the gear's own increment, set once per exercise. */}
    {canBackoff && <>
      <div className="sect-b" style={{ marginBottom: 8 }}>
        <Row icon="steps" iconTint="var(--acc)" title={t('Back-off sets')}
          subtitle={pctMode ? t('A top set, then every set at a share of it. The weight above is the top set.') : t('Each set one step lighter than the one before. The weight above is the first set.')}>
          <Switch checked={backoff} onChange={v => setC(x => ({ ...x, backoff: v || undefined }))} />
        </Row>
        {/* Top set, then % back-off (lib/backoff.js backoffPctOf): only written when picked. */}
        {backoff && <SelectRow stackedValue title={t('Back-off weight')} value={pctMode ? 'pct' : 'step'}
          onChange={v => setC(x => (v === 'pct' ? { ...x, backoffPct: x.backoffPct ?? BACKOFF_PCT_DEFAULT } : { ...x, backoffPct: undefined, backoffReps: undefined }))}
          options={[{ value: 'step', label: t('One step lighter each set') }, { value: 'pct', label: t('Top set, then % lighter') }]} />}
      </div>
      {pctMode && <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Back-off (% of top set)')} value={c.backoffPct} step={5} min={BACKOFF_PCT_MIN} max={BACKOFF_PCT_MAX} decimal={false}
          onChange={v => setC(x => ({ ...x, backoffPct: v }))} />
        <Stepper label={t('Back-off reps')} value={c.backoffReps > 0 ? c.backoffReps : (Math.round(c.reps) || 0)} step={perSide ? 2 : 1} min={1} decimal={false}
          onChange={v => setC(x => ({ ...x, backoffReps: v }))} />
      </div>}
      <div className="small dim" style={{ marginBottom: 18 }}>
        {backoff
          ? pctMode
            ? (preview ? t('Sets open at {0}. Only the top set decides when the weight goes up.', preview) : t('Only the top set decides when the weight goes up.'))
            : (preview ? t('Sets open at {0}. The first set goes up when every set reaches its reps, and the rest follow it.', preview) : t('The first set goes up when every set reaches its reps, and the rest follow it.'))
          : t('All sets at the same weight.')}
      </div>
    </>}
  </>
}

// The drop-set and rest-pause fields take what is typed and are held to their minimums once left
// (Stepper `min`). A sheet saved from a field still being typed in is held to them here: an
// emptied weight drop would otherwise plan drops at the same weight.
const intensifierToSave = x => (x.type === 'dropset'
  ? (({ on, ...rest }) => ({ ...rest, count: Math.max(1, Math.round(x.count) || 0), pct: Math.max(5, Number(x.pct) || 0), ...(on === 'last' ? { on: 'last' } : {}) }))(x)
  : x.type === 'restpause'
    ? { ...x, totalReps: Math.max(1, Math.round(x.totalReps) || 0), restSec: Math.max(5, Number(x.restSec) || 0) }
    : x.type === 'cluster'
      ? { ...x, size: Math.max(1, Math.round(x.size) || 0), restSec: Math.max(5, Number(x.restSec) || 0) }
      : x)

// The slot's planned substitutes: listed, each removable, and added from the library (the same
// picker a swap uses, opened on the same muscle). A tap on one sets its own plan (#978): sets,
// reps, weight, rest and progression, as for any exercise; until then it takes the slot's.
function BackupsSheet({ ex, slot, routine, subs: initial, configs: initialConfigs, onChange, close }) {
  const live = useStore(s => s.S)
  const [subs, setSubs] = useState(() => cleanBackups(initial, ex.id, id => !!EXIDX[id]))
  const [configs, setConfigs] = useState(() => cleanBackupConfigs(initialConfigs, subs))
  // The newest list, for a plan saved from the sheet stacked over this one.
  const latest = useRef({ subs, configs })
  const set = (nextSubs, nextConfigs = latest.current.configs) => {
    const kept = cleanBackupConfigs(nextConfigs, nextSubs)
    latest.current = { subs: nextSubs, configs: kept }
    setSubs(nextSubs); setConfigs(kept); onChange(nextSubs, kept)
  }
  const add = () => {
    const picker = exercisePicker((pick) => {
      picker.close()
      set(cleanBackups([...latest.current.subs, pick.id], ex.id, id => !!EXIDX[id]))
    }, { title: t('Add a backup'), like: ex.id })
  }
  const suggestions = subs.length < MAX_BACKUPS
    ? backupSuggestions(allExercises(live), ex, { taken: subs, available: e => exAvailable(live, e), n: Math.min(3, MAX_BACKUPS - subs.length) })
    : []
  const configure = b => {
    const own = latest.current.configs[b.id]
    // Opened on what it would do today: its own plan, else the slot's carried over as a swap would.
    const start = own ? { ...own } : replaceSlotExercise({ ...(slot || {}), id: ex.id }, b.id, useStore.getState().S, routine?.id)
    exConfigSheet(b, start, cfg => set(latest.current.subs, { ...latest.current.configs, [b.id]: mergeSlotEdit(latest.current.configs[b.id], cfg) }), null, routine)
  }
  return <>
    <h3>{t('Backups for {0}', exerciseNameText(ex))}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Machine taken? Pick what you’d do instead, and a swap mid-workout offers these first.')}</div>
    {subs.length > 0 && <div className="sect-b" style={{ marginBottom: 12 }}>
      {subs.map(id => EXIDX[id]).filter(Boolean).map(b => <div key={b.id} className="lrow backup-row">
        <button type="button" className="backup-open" onClick={() => configure(b)}>
          <span className="lrow-m">
            <span className="lrow-t">{exerciseNameText(b)}</span>
            <span className="lrow-s">{configs[b.id]
              ? exLine(viewTarget(live, b.id, { ...configs[b.id], id: b.id }), exUnitOf(live, b.id), speedUnitOf(live))
              : t('Same plan as this exercise. Tap to give it its own.')}</span>
          </span>
          <Icon name="chevronRight" className="lrow-c" />
        </button>
        <button type="button" className="iconbtn" aria-label={t('Remove “{0}”', exerciseNameText(b))} onClick={() => set(latest.current.subs.filter(x => x !== b.id))}><Icon name="xmark" /></button>
      </div>)}
    </div>}
    {/* A few to add in one tap (#1003): no Coach needed, from what this gym has. */}
    {suggestions.length > 0 && <>
      <h4 className="sec">{t('Suggested')}</h4>
      <div className="sect-b" style={{ marginBottom: 12 }}>
        {suggestions.map(b => <div key={b.id} className="lrow backup-row backup-suggest">
          <span className="lrow-m">
            <span className="lrow-t">{exerciseNameText(b)}</span>
            <span className="lrow-s">{[b.eq ? t(b.eq) : '', b.tg ? t(MUSCLE_NAME[b.tg] || b.tg) : ''].filter(Boolean).join(' · ')}</span>
          </span>
          <button type="button" className="iconbtn" aria-label={t('Add “{0}” as a backup', exerciseNameText(b))}
            onClick={() => set(cleanBackups([...latest.current.subs, b.id], ex.id, id => !!EXIDX[id]))}><Icon name="plus" /></button>
        </div>)}
      </div>
    </>}
    {subs.length < MAX_BACKUPS
      ? <Button icon="plus" onClick={add}>{t('Add a backup')}</Button>
      : <div className="small dim">{t('That’s plenty of backups.')}</div>}
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Done')}</Button>
  </>
}

// The most a plan row can ask for. A typo of 999 sets saved as it was and the next workout drew
// 999 rows (41,000 nodes, 1.6 s per tick, QA 1.4.5); these are the limits a logged workout has
// anyway (lib/log-workout.js LOG_LIMITS). Typing more settles on the limit when the field is left.
const PLAN_MAX_SETS = 50
const PLAN_MAX_REPS = 1000
export default function ExConfig({ ex, existing, onSave, onDelete, onReplace, close, routine, initial, saveLabel, backupsEditable, freestyle, keepOnClose }) {
  // Shown and typed in the exercise's own weight unit when it has one (#657, lib/ex-unit.js); the
  // config it opened with and the one it saves are in the profile's.
  const live = useStore(s => s.S)
  const st = exView(live, ex.id)
  // No warm-up rest of its own: the profile's (Settings > Workout) when it has one, else the work rest.
  const warmAll = typeof st.warmupRestSec === 'number' ? st.warmupRestSec : null
  const warmTiers = warmupTiersOf(st.warmupRestTiers)
  const warmLikeAll = warmTiers ? t('Default ({0})', t('By warm-up weight')) : warmAll === null ? t('Like the work sets') : t('Default ({0})', warmAll > 0 ? fmtRest(warmAll) : t('No timer'))
  // And the rest into the next exercise (D#487): the profile's, else like the work sets.
  const nextAll = typeof st.nextRestSec === 'number' ? st.nextRestSec : null
  const nextLikeAll = nextAll === null ? t('Like the work sets') : t('Default ({0})', nextAll > 0 ? fmtRest(nextAll) : t('No timer'))
  // A hold's switch-sides pause when it has none of its own (Workout.jsx SWITCH_SIDES_SEC).
  const sideDefault = t('Default ({0})', fmtRest(10))
  // No rest of its own: the default rest timer's, which may itself be off.
  const restLikeAll = t('Default ({0})', fmtRest(st.restSec))
  // A catalogue cardio exercise logs intervals by default, but it can be counted in sets x reps
  // or timed like any other (#678). A saved duration/speed plan keeps its cardio form even after
  // the catalogue moved its exercise out of cardio (jumping jacks, #717).
  const speedUnit = speedUnitOf(st)
  const seedStored = existing || initial || pickedExerciseConfig(ex.id, undefined, live)
  const seed = viewTarget(live, ex.id, seedStored)
  const cardioEx = isCardio(ex.id) || modeOf({ ...seed, id: ex.id }) === 'cardio'
  const [c, setDraft] = useState(() => {
    const cfg = { ...seed }
    // A session's target carries the meaning of its dumbbell weight as a stamp (lib/dumbbells.js);
    // one that only repeats the exercise's own default is not the slot's choice, so it is not kept.
    if (cfg.dbLoad != null && dbLoadOf(cfg.dbLoad) === dbLoadFor(st, ex.id)) delete cfg.dbLoad
    return climbsRange(policyFor({ ...cfg, id: ex.id }, routine, modeOf({ ...cfg, id: ex.id }), profileRule(st)))
      ? { ...cfg, ...normalizeRepRange(cfg.reps, cfg.repsMin, isPerSide(cfg) ? 2 : 1) }
      : cfg
  })
  // Cardio keeps its own duration+speed form; the reps/time choice (issue #16) is offered for
  // everything else, which is where the gap was — planks, hangs, wall sits, loaded carries.
  // A cardio exercise gets Cardio as a third choice, and a slot that picked Reps or Time says so
  // in its `mode` (modeOf reads it before the body part).
  const mode = modeOf({ ...c, id: ex.id })
  const cardio = cardioEx && mode === 'cardio'
  // Any change made on the sheet marks it changed (#1079). In a live workout (`keepOnClose`) a
  // changed sheet is saved however it closes: swiped away, Back, the backdrop, not only with the
  // button, so a rest time or a per-side switch set mid-set is not lost. Nothing changed, nothing
  // saved; the buttons that leave for something else (edit the exercise) do not save either.
  // (Thanks @lodepav, whose #1213 had the idea.)
  const dirty = useRef(false)
  const done = useRef(false)
  const setC = v => { dirty.current = true; setDraft(v) }
  // What it opened with, so a change undone by hand (or a control that only re-set a value) is no change.
  const opened = useRef(null)
  if (opened.current == null) opened.current = JSON.stringify(c)
  const [showOther, setShowOther] = useState(false)
  // Sets to failure (lib/failure-selection.ts): none, the last set, all of them, or the ones picked.
  // "Choose sets" stays chosen while its list is emptied, so the chips do not vanish under the finger.
  const failureSel = failureSetsOf(c)
  const [failurePick, setFailurePick] = useState(() => Array.isArray(failureSel) && failureSel.length > 0)
  const failureChoice = typeof failureSel === 'string' ? failureSel : (failurePick || failureSel.length ? 'pick' : 'none')
  const failureCount = Math.min(PLAN_MAX_SETS, Math.max(1, Math.round(c.sets) || 1))
  const setFailure = v => {
    setFailurePick(v === 'pick')
    setC(x => {
      const { lastToFailure: _last, failureSets: was, ...rest } = x
      if (v === 'last') return { ...rest, lastToFailure: true }
      if (v === 'all') return { ...rest, failureSets: 'all' }
      if (v === 'pick') return { ...rest, failureSets: Array.isArray(was) && was.length ? was : [Math.min(PLAN_MAX_SETS, Math.max(1, Math.round(x.sets) || 1))] }
      return rest
    })
  }
  const toggleFailureSet = k => setC(x => {
    const { lastToFailure: _last, ...rest } = x
    const cur = failureSetsOf(x)
    const list = Array.isArray(cur) ? cur : []
    return { ...rest, failureSets: list.includes(k) ? list.filter(n => n !== k) : [...list, k].sort((a, b) => a - b) }
  })
  // Both default from the dataset and are then whatever the config says — see isBw.
  const bw = !cardio && isBw({ ...c, id: ex.id })
  const perSide = isPerSide(c)
  // The planned weight walks what you own, the way a set row does in a workout (views/Workout.jsx
  // stepLoad): bell to bell over the dumbbells listed, or along the machine's own stack
  // (lib/dumbbells.js ownedWeightsFor). Read from the draft, so the meaning, per side and
  // bodyweight picked on this sheet count before it is saved. A weight typed by hand stays as typed.
  // With no list a tap adds 2.5 at most, as it always did here: a heavy lift's 5 kg default would
  // skip the weights between (#1284). A finer step, the exercise's own or the profile's, is kept.
  // Holds and carries keep the plain 2.5 their rows have in a workout: a hold's Step counts seconds.
  const loadCfg = { ...c, id: ex.id }
  const owned = mode === 'reps' ? ownedWeightsFor(st, loadCfg) : null
  // The field holds two places (components/ui.jsx Stepper) and shows a hair off a half as the half
  // (lib/format.js cleanNum), so a listed 12.345 comes back as 12.35. A tap goes on from the listed
  // weights that read as the number on screen, or minus would land on 12.345 again and never reach
  // the bell below.
  const stepLoad = (v, step, dir) => {
    const same = owned.filter(w => cleanNum(Math.round(w * 100) / 100, step) === v)
    return stepOwned(owned, same.length ? same.at(dir > 0 ? -1 : 0) : v, dir)
  }
  const loadStepper = {
    step: mode === 'reps' ? Math.min(weightIncrement(loadCfg, st.unit), 2.5) : 2.5,
    onStep: owned ? stepLoad : undefined,
  }
  // Bands per set (lib/bands.js): the exercise's own say lives in S.bandEx, for every slot of it.
  const bandsByEq = usesBands({}, ex.id)
  const bandsOn = mode === 'reps' && usesBands(live, ex.id)
  const setBandsOn = on => update(s => { s.bandEx = withBandEx(s.bandEx, ex.id, on, bandsByEq) })
  // What a warm-up rests without one of its own, for its wheel to open on (#735): the profile's,
  // else the work sets' (lib/supersetFlow.js warmupRestSecFor).
  const warmApplies = warmAll !== null ? warmAll : ownExerciseRest(c) ?? st.restSec
  // Pyramid sets: one rep target per set, in place of the flat Sets × Reps (CONTEXT.md).
  const pyramid = mode === 'reps' && isPyramid({ ...c, mode })
  const setPyramidAt = (i, v) => setC(x => ({ ...x, pyramid: x.pyramid.map((p, j) => (j === i ? v : p)) }))
  // Freestyle follows no rule unless one is picked on the exercise mid-workout (ProgressionFields, #910).
  const ruleless = !routine && (freestyle === 'add' || (freestyle === 'edit' && !c.prog))
  const progressionPolicy = ruleless ? 'off' : policyFor({ ...c, id: ex.id }, routine, mode, profileRule(st))
  const progressionStepInvalid = !progressionStepIsValid(progressionStepOf(c, mode, ex, st.unit), progressionPolicy, c.backoff === true && backoffOffered(c, mode, ex, bw), weightlessOf(c, mode, bw))
  const activePolicy = progressionPolicy
  // Both climb a range: the flat Reps stepper gives way to "Reps from" / "Reps up to".
  const ranged = mode === 'reps' && climbsRange(activePolicy)
  const triple = mode === 'reps' && activePolicy === 'triple'
  // No automatic progression keeps a range as the plan (#2125): "3 × 5–8" or "3 × 30–45 s", with
  // nothing moving it. "Reps from" / "Seconds from" left empty is a single number, as before.
  const openRange = activePolicy === 'off' && !ruleless && !pyramid && (mode === 'reps' || mode === 'time')
  const fromStep = (top, step) => (v, s, dir) => (!(v > 0) ? Math.max(step, (Number(top) || 0) - (dir > 0 ? s : 2 * s)) : Math.max(0, v + dir * s))
  // 5/3/1 takes its sets and reps from the week of the cycle once it has a training max to run on
  // (the plan's, or 90 % of the best e1RM), so the Sets and Reps steppers would edit nothing and
  // give way to the line that says so (QA 1.4.7). Without either the first session is a baseline
  // at the plan's numbers, and they stay. Accumulation climbs the plan's sets and rep range.
  const cycleSets = mode === 'reps' && activePolicy === 'wendler' && (Number(c.tm) > 0 || best1RM(st, ex.id)?.est > 0)
  // Either training-max rule works every weight out of its TM once it has one, so the Weight
  // stepper would edit a number nothing reads (QA 1.4.7). Without a TM the first session is a
  // baseline at the plan's weight, and it stays. The saved weight is left as it was either way.
  const tmLoads = mode === 'reps' && isTmPolicy(activePolicy) && (Number(c.tm) > 0 || best1RM(st, ex.id)?.est > 0)
  // Keep whatever the other mode already had (sets, weight) and fill only what is missing.
  const setMode = m => setC(x => {
    // Intervals and sets count different things: crossing into or out of cardio starts from the
    // new mode's own count instead of 1 set of 10 jumping jacks.
    const { sets: _sets, ...rest } = x
    const crossing = (m === 'cardio') !== (modeOf({ ...x, id: ex.id }) === 'cardio')
    const next = { ...defaultConfig(ex.id, m, S()), ...(crossing ? rest : x), mode: m }
    return m === 'reps' && climbsRange(policyFor({ ...next, id: ex.id }, routine, 'reps', profileRule(st)))
      ? { ...next, ...normalizeRepRange(next.reps, next.repsMin, isPerSide(next) ? 2 : 1) }
      : next
  })
  // Back in the profile's unit, a number shown and left alone kept exactly as it was stored.
  const saveAs = out => onSave(storedTarget(useStore.getState().S, ex.id, out, seedStored))
  const save = () => {
    if (progressionStepInvalid) return
    done.current = true
    close()
    commitDraft()
  }
  const commitDraft = () => {
    const sets = Math.min(PLAN_MAX_SETS, Math.max(1, Math.round(c.sets) || (cardio ? 1 : 3)))
    // Only carry progression settings that differ from the inherited default, so a plan file
    // stays readable and "follow the routine" keeps meaning exactly that.
    const prog = {}
    if (c.prog) prog.prog = c.prog
    if (c.inc > 0) prog.inc = c.inc
    // Epley deloading is configurable per occurrence, but the default stays omitted so older
    // plans retain their compact shape and keep the existing 90% behaviour.
    if (mode === 'reps' && !bw && !isTmPolicy(activePolicy) && (activePolicy === 'linear' || climbsRange(activePolicy))) {
      const deloadFactor = Math.max(0.5, Math.min(0.95, Number(c.deloadFactor) || 0.9))
      if (deloadFactor !== 0.9) prog.deloadFactor = deloadFactor
    }
    // Shorter rests: the floor, only when it is not the default.
    if (mode === 'reps' && activePolicy === 'density') {
      const restMin = Math.max(15, Math.min(600, Math.round(Number(c.restMin)) || DENSITY_FLOOR))
      if (restMin !== DENSITY_FLOOR) prog.restMin = restMin
    }
    // A training-max rule (lib/training-max.ts): the TM only when typed, with the unit it was typed
    // in (`tmU`, so a kg/lb switch elsewhere cannot leave it meaning the other unit); the cycle's
    // step and the accumulation / intensification numbers only when they are not the defaults.
    if (mode === 'reps' && isTmPolicy(activePolicy)) {
      const tm = Number(c.tm)
      if (tm > 0) { prog.tm = Math.round(tm * 1000) / 1000; prog.tmU = st.unit }
      const tmInc = Number(c.tmInc)
      if (tmInc > 0 && tmInc !== progressionStepOf(c, mode, ex, st.unit)) prog.tmInc = tmInc
      if (activePolicy === 'accumulation') {
        const params = tmParams(c)
        for (const key of Object.keys(TM_DEFAULTS)) if (params[key] !== TM_DEFAULTS[key]) prog[key] = params[key]
      }
    }
    // Written only when it differs from what the dataset already says, so a barbell config
    // stays exactly the shape it was before these flags existed.
    // `bodyweight` is true of a hold as much as of a set of reps. `side` used to be dropped on
    // switching to Time too — a timed hold has no rep count to split — but "per side" does not
    // have to mean splitting: for a hold it means doing the whole thing once per side, so the
    // flag now survives the switch and buildWorkSets doubles the planned sets instead.
    const flags = {}
    if (bw !== isBodyweightEq(ex.id)) flags.bodyweight = bw
    // Free text, e.g. a pyramid's per-set loading ("bar only, +1 plate/side each set") — the
    // sets/reps/weight fields are one flat target and have no room for that on their own.
    // Mode-independent, so it is spread in below rather than folded into `flags`.
    const note = (c.note || '').trim().slice(0, 500)
    const withNote = note ? { note } : {}
    // Only written when there are any, so a plan that never asked for warm-ups keeps the exact
    // shape it had — and reads back as 0 either way (buildSets).
    // The slot's own warm-up choice (lib/warmup-ramp.js): Auto, a block of its own or none, written
    // only when picked; otherwise the older count, or nothing and the slot follows Settings.
    const warmChoice = warmupModeOf(c)
    const ownRows = warmChoice === 'own' ? ownRowsOf(c) : []
    const warmupSets = warmChoice ? 0 : Math.max(0, Math.min(MAX_PLANNED_WARMUPS, Math.round(c.warmupSets) || 0))
    const withWarmups = warmChoice ? { warmup: warmChoice, ...(ownRows.length ? { warmupRows: ownRows } : {}) } : warmupSets ? { warmupSets } : {}
    // Per-exercise rest (issue #10): written only when a positive value was set, so 0 keeps
    // inheriting the global rest timer and a config that never touched it stays the shape it
    // was. Mode-independent — a heavy triple, a plank and a cardio interval all rest.
    // "No timer" is its own `restOff` rather than a 0, which has always meant the default.
    const restSec = Math.max(0, Math.round(c.restSec) || 0)
    const withRest = restSec ? { restSec } : c.restOff === true ? { restOff: true } : {}
    // What a dumbbell weight means in this slot (lib/dumbbells.js): written only when the slot
    // picked its own, so every other config stays the shape it was.
    const dbLoad = isBellEx(ex) && !bw ? dbLoadOf(c.dbLoad) : null
    const withMeant = dbLoad ? { dbLoad } : {}
    // Sets to failure (lib/failure-selection.ts): "Last set" stays the `lastToFailure` flag older
    // apps read, all or picked sets are `failureSets`, and none writes nothing, so a plan that
    // never asked keeps its shape.
    const withFailure = failureFieldsOf(failureSetsOf(c), sets)
    // The warm-ups' own rest and the break between sides (Discord "set-specific rest timers"):
    // optional fields, written only when chosen, so a config that never touched them keeps its
    // exact shape and rests as it always did (lib/supersetFlow.js warmupRestSecFor, sideRestFor).
    // Planned substitutes (lib/routine-backups.js): kept whenever the slot has them, whichever
    // sheet saves it, so an edit here never drops them; only real exercises, never itself.
    const withSubs = withBackups(c.subs, ex.id, id => !!EXIDX[id], c.subCfg)
    // The rest into the next exercise (D#487), only when picked: else the profile's or the work rest.
    const withNext = c.nextRestOff === true ? { nextRestOff: true } : c.nextRestSec > 0 ? { nextRestSec: Math.round(c.nextRestSec) } : {}
    const withSetRests = {
      ...(c.warmupRestOff === true ? { warmupRestOff: true } : c.warmupRestSec > 0 ? { warmupRestSec: Math.round(c.warmupRestSec) } : {}),
      ...withNext,
      ...(perSide && mode === 'time' && c.sideRestOff === true ? { sideRestOff: true }
        : perSide && c.sideRestSec > 0 ? { sideRestSec: Math.round(c.sideRestSec) } : {}),
      // Holds that start by themselves, this exercise's own say (lib/auto-holds.js autoHoldsFor):
      // written only when picked, so every other hold follows Settings.
      ...(mode === 'time' && typeof c.autoHold === 'boolean' ? { autoHold: c.autoHold } : {}),
      // The count-in before this exercise's holds, in seconds (0 is none), the same way.
      ...(mode === 'time' && COUNT_IN_CHOICES.includes(c.countInSec) ? { countInSec: c.countInSec } : {}),
    }
    // The treadmill's grade, only when it has one, so a flat slot keeps the shape it had.
    const incline = clampIncline(c.incline)
    const level = clampLevel(c.level)
    if (cardio) saveAs({ sets, min: Math.max(1, Math.round(c.min) || 20), speed: Math.max(0, c.speed || 8), ...(incline > 0 ? { incline } : {}), ...(level > 0 ? { level } : {}), ...withNote, ...withRest, ...withNext, ...withSubs })
    else if (mode === 'distance') saveAs({ sets, mode: 'distance', m: Math.max(1, Math.round(c.m) || 20), weight: Math.max(0, c.weight || 0), ...flags, ...withNote, ...withWarmups, ...withRest, ...withSetRests, ...withMeant, ...withFailure, ...withSubs })
    else if (mode === 'time') saveAs({ sets, mode: 'time', sec: Math.max(1, Math.round(c.sec) || 45), ...(openRange && Math.round(c.secMin) > 0 && Math.round(c.secMin) < (Math.round(c.sec) || 45) ? { secMin: Math.round(c.secMin) } : {}), weight: Math.max(0, c.weight || 0), ...flags, ...(perSide ? { side: true } : {}), ...prog, ...withNote, ...withWarmups, ...withRest, ...withSetRests, ...withMeant, ...withFailure, ...withSubs })
    else {
      // A unilateral target is stored even: the split has to divide, and a typed 15 would
      // otherwise plan seven reps on one side and eight on the other, every session.
      const typed = Math.max(1, Math.round(c.reps) || 10)
      const stride = perSide ? 2 : 1
      let reps = perSide ? Math.ceil(typed / stride) * stride : typed
      let range = null
      if (ranged) {
        range = normalizeRepRange(reps, c.repsMin, stride)
        reps = range.reps
      }
      // The bands each set starts with (lib/bands.js), only on a band exercise and only when picked.
      const planBands = bandsOn ? setBandsOf({ bands: c.bands }) : []
      const out = { sets, mode: 'reps', reps, weight: Math.max(0, c.weight || 0), ...flags, ...(perSide ? { side: true } : {}), ...prog, ...withNote, ...withWarmups, ...withRest, ...withSetRests, ...withMeant, ...withSubs, ...(planBands.length ? { bands: planBands } : {}) }
      const tempo = normalizeTempo(c.tempo)
      if (tempo) out.tempo = tempo
      // Hold each rep (lib/rep-hold.ts): written only when set.
      const repHold = cleanRepHold(c.repHold)
      if (repHold) out.repHold = repHold
      // The list is the prescription; sets and reps follow it, so everything that reads the
      // flat target (a config sheet reopened with the toggle off, older builds) still makes sense.
      const list = pyramid ? normalizePyramid(c.pyramid, stride) : []
      if (list.length) Object.assign(out, flatFromPyramid(list), { pyramid: list })
      const pyramidRest = list.length ? normalizePyramidRest(c.pyramidRest, list.length) : []
      if (pyramidRest.length) out.pyramidRest = pyramidRest
      const pyramidWeight = list.length && !bw ? normalizePyramidWeight(c.pyramidWeight, list.length) : []
      if (pyramidWeight.length) out.pyramidWeight = pyramidWeight
      if (ranged) out.repsMin = range.repsMin
      // A rule that does not climb the range (linear) still keeps it as the plan: dropped, the
      // session's plan and the routine's stop matching (planChanged) and the next one holds.
      else if (!list.length && Math.round(c.repsMin) > 0 && Math.round(c.repsMin) < reps) out.repsMin = Math.round(c.repsMin)
      // Triple progression's set ceiling, written only when it is above the starting sets: at the
      // same number it would add nothing, and the plan keeps the shape it had.
      if (triple && !list.length && setsMaxOf(c) > sets) out.setsMax = setsMaxOf(c)
      // A ceiling below the working reps would tell you to add a set on day one.
      if (bw && !(out.weight > 0) && c.repsMax > 0) out.repsMax = Math.max(reps, Math.round(c.repsMax))
      // Every set in this exercise becomes a drop-set/rest-pause (buildSets stamps the rows) —
      // decided here, in the plan, not re-decided live each time you train it.
      if (!list.length && c.intensifier && c.intensifier.type) out.intensifier = intensifierToSave(c.intensifier)
      // Back-off sets: written only when on, and only where the sheet offered them.
      if (c.backoff === true && !isTmPolicy(activePolicy) && backoffOffered(out, 'reps', ex, bw) && isBackoff({ ...out, backoff: true })) out.backoff = true
      // Top set, then % lighter: the share, and the back-off reps only when they are not the top set's.
      if (out.backoff && c.backoffPct != null) {
        out.backoffPct = Math.max(BACKOFF_PCT_MIN, Math.min(BACKOFF_PCT_MAX, Math.round(Number(c.backoffPct)) || BACKOFF_PCT_DEFAULT))
        const backReps = perSide ? Math.ceil((Math.round(Number(c.backoffReps)) || 0) / 2) * 2 : Math.round(Number(c.backoffReps)) || 0
        if (backReps > 0 && backReps !== out.reps) out.backoffReps = Math.min(PLAN_MAX_REPS, backReps)
      }
      // A pyramid has its own Max set for this, so the flag is not offered (or kept) there.
      if (!list.length) Object.assign(out, withFailure)
      saveAs(out)
    }
  }
  // The latest draft's save, for the close below to run after the sheet has gone.
  const keep = useRef(null)
  keep.current = () => { if (keepOnClose && dirty.current && !done.current && !progressionStepInvalid && JSON.stringify(c) !== opened.current) { done.current = true; commitDraft() } }
  useEffect(() => () => keep.current?.(), [])
  return <>
    {ex.missing ? <h3 className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
      : <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
          <h3 className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
          <FavButton id={ex.id} />
        </div>}
    {/* Demo, 3D and Muscles here too, as in the exercise's detail sheet: choosing what goes into
        a plan is when the figure and the muscles matter most. */}
    <ExerciseViews ex={ex} notes={c.notes} />
    {/* The same tags the exercise detail sheet shows, secondaries included: choosing what goes
        into a plan is exactly when "what else does this hit" matters, and until now that was
        only visible from the Exercises tab, after the fact. Custom exercises and the newer
        metadata name muscles by the map's ids ("forearm", "gluteal"), which only MUSCLE_NAME
        turns into a translatable label. */}
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0 14px' }}>
      {detailTags(ex).map(tg => {
        if (tg.other) {
          if (!showOther) return <button key={tg.key} type="button" className="tag" onClick={() => setShowOther(true)}>{tg.label}</button>
          return [
            ...tg.other.map((m, i) => <span key={tg.key + '-o-' + i} className="tag dim">{m.label} {m.pct}</span>),
            <button key={tg.key + '-close'} type="button" className="tag" onClick={() => setShowOther(false)} aria-label={t('Close')}>×</button>,
          ]
        }
        return <span key={tg.key} className={'tag' + (tg.acc ? ' acc' : '')}>{tg.icon && <Icon name={tg.icon} />}{tg.label}</span>
      })}
    </div>
    {descFor(ex) && <div className="exnote">{descFor(ex)}</div>}
    <div style={{ marginBottom: 14 }}>
      <Segmented className="seg-range" value={mode} onChange={setMode}
        options={[...(cardioEx ? [{ value: 'cardio', label: t('Cardio') }] : []), { value: 'reps', label: t('Reps') }, { value: 'time', label: t('Time') }, { value: 'distance', label: t('Distance') }]} />
    </div>
    <div className="row cfgrow" style={{ marginBottom: mode === 'time' ? 8 : 18 }}>
      {cardio ? <>
        <Stepper label={t('Intervals')} value={c.sets} step={1} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />
        <Stepper label={t('Minutes')} value={c.min} step={1} decimal={false} onChange={v => setC(x => ({ ...x, min: v }))} />
        {/* Typed and stepped in the profile's unit, kept in km/h (lib/speed.js). */}
        <Stepper label={speedUnit === 'mph' ? t('Speed (mph)') : t('Speed (km/h)')} value={toSpeed(c.speed, speedUnit)} step={0.5}
          onChange={v => setC(x => ({ ...x, speed: fromSpeed(v, speedUnit) }))} />
        {/* The grade it starts at, where the exercise has one (lib/incline.js); the workout rows
            take it from here when last time had none. */}
        {(inclineFits(ex) || c.incline > 0) && <Stepper label={t('Incline (%)')} value={c.incline || 0} step={INCLINE_STEP} max={INCLINE_MAX}
          onChange={v => setC(x => ({ ...x, incline: clampIncline(v) }))} />}
        {/* The resistance level it starts at on a bike, a rower or a cross trainer. */}
        {(levelFits(ex) || c.level > 0) && <Stepper label={t('Level')} value={c.level || 0} step={1} decimal={false} max={LEVEL_MAX}
          onChange={v => setC(x => ({ ...x, level: clampLevel(v) }))} />}
      </> : mode === 'distance' ? <>
        {/* A carry or a sled (Reddit, #1011): metres per set, and the load. */}
        <Stepper label={t('Sets')} value={c.sets} step={1} min={1} max={PLAN_MAX_SETS} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />
        <Stepper label={t('Metres')} value={c.m} step={5} decimal={false} onChange={v => setC(x => ({ ...x, m: v }))} />
        {!bw && <Stepper label={t('Weight ({0})', st.unit)} value={c.weight} {...loadStepper} onChange={v => setC(x => ({ ...x, weight: v }))} />}
      </> : mode === 'time' ? <>
        <Stepper label={t('Sets')} value={c.sets} step={1} min={1} max={PLAN_MAX_SETS} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />
        {openRange && <Stepper label={t('Seconds from')} value={c.secMin > 0 ? c.secMin : null} nullable step={5} decimal={false}
          onStep={fromStep(c.sec, 5)} onChange={v => setC(x => ({ ...x, secMin: v > 0 ? v : undefined }))} />}
        <Stepper label={openRange && c.secMin > 0 ? t('Seconds up to') : t('Seconds')} value={c.sec} step={5} decimal={false} onChange={v => setC(x => ({ ...x, sec: v }))} />
        {/* A bodyweight hold's load is the "Added" row below — showing both put two fields on
            one value. */}
        {!bw && <Stepper label={t('Weight ({0})', st.unit)} value={c.weight} {...loadStepper} onChange={v => setC(x => ({ ...x, weight: v }))} />}
      </> : <>
        {/* Rest-pause trains as one work set (the activation set and its bursts, #1252), so
            "Sets" has nothing left to mean and only invites a mismatch. */}
        {c.intensifier?.type !== 'restpause' && !pyramid && !cycleSets &&
          <Stepper label={triple ? t('Sets from') : t('Sets')} value={c.sets} step={1} min={1} max={PLAN_MAX_SETS} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />}
        {openRange && !cycleSets && <Stepper label={t('Reps from')} value={c.repsMin > 0 ? c.repsMin : null} nullable step={perSide ? 2 : 1} decimal={false}
          onStep={fromStep(c.reps, perSide ? 2 : 1)} onChange={v => setC(x => ({ ...x, repsMin: v > 0 ? v : undefined }))} />}
        {!ranged && !pyramid && !cycleSets && <Stepper label={openRange && c.repsMin > 0 ? t('Reps up to') : t('Reps')} value={c.reps} step={perSide ? 2 : 1} max={PLAN_MAX_REPS} decimal={false} onChange={v => setC(x => ({ ...x, reps: v }))} />}
        {/* On bodyweight work the weight stepper is the click #32 is about, so it is not here
            until there is a belt to describe — see the added-weight row below. */}
        {!bw && !pyramid && !tmLoads && <Stepper label={t('Weight ({0})', st.unit)} value={c.weight} {...loadStepper} onChange={v => setC(x => ({ ...x, weight: v }))} />}
      </>}
    </div>
    {cycleSets && <div className="small dim" style={{ marginTop: -10, marginBottom: 18 }} data-cycle-sets>{t('Sets and reps come from the week of the cycle.')}</div>}
    {/* Pyramid sets: a row per set, each with its own reps or Max, rest and weight. A set left
        at 0 weight starts from that same set last time (buildSets). */}
    {pyramid && <div style={{ marginTop: -10, marginBottom: 18 }}>
      {/* Presets replace the list (and its rests and weights) in one tap; the sheet is not saved
          until Save. */}
      <div className="chips" style={{ marginBottom: 10 }}>
        {PYRAMID_PRESETS.map((preset, k) => <button key={k} type="button" className="chip"
          onClick={() => setC(x => ({ ...x, pyramid: [...preset], pyramidRest: undefined, pyramidWeight: undefined }))}>{pyramidLabel(preset)}</button>)}
      </div>
      {c.pyramid.map((p, i) => <div key={i} style={{ marginBottom: 10 }}>
        <div className="row cfgrow" style={{ marginBottom: 4 }}>
          {p === PYRAMID_MAX
            ? <div className="small"><strong>{t('Set {0}', i + 1)}</strong> · {t('Max: as many reps as you can')}</div>
            : <Stepper label={t('Set {0}', i + 1)} value={p} step={perSide ? 2 : 1} min={1} decimal={false} onChange={v => setPyramidAt(i, v)} />}
          <Stepper label={t('Rest (s)')} of={t('Set {0}', i + 1)} value={(c.pyramidRest || [])[i] || 0} step={15} decimal={false}
            onChange={v => setC(x => {
              const rest = Array.from({ length: x.pyramid.length }, (_, j) => (x.pyramidRest || [])[j] || 0)
              rest[i] = v
              return { ...x, pyramidRest: rest }
            })} />
        </div>
        {/* Bodyweight work has its one "Added" load below instead. */}
        {!bw && <div className="row cfgrow" style={{ marginBottom: 4 }}>
          <Stepper label={t('Weight ({0})', st.unit)} of={t('Set {0}', i + 1)} value={(c.pyramidWeight || [])[i] || 0} {...loadStepper}
            onChange={v => setC(x => {
              const weight = Array.from({ length: x.pyramid.length }, (_, j) => (x.pyramidWeight || [])[j] || 0)
              weight[i] = v
              return { ...x, pyramidWeight: weight }
            })} />
        </div>}
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Button size="sm" variant={p === PYRAMID_MAX ? 'primary' : 'plain'} aria-pressed={p === PYRAMID_MAX} aria-label={nameIn(t('Set {0}', i + 1), t('Max'))}
            onClick={() => setPyramidAt(i, p === PYRAMID_MAX ? (c.reps || 10) : PYRAMID_MAX)}>{t('Max')}</Button>
          {c.pyramid.length > 1 && <Button size="sm" icon="trash" aria-label={nameIn(t('Set {0}', i + 1), t('Remove set'))} title={t('Remove set')}
            onClick={() => setC(x => ({ ...x, pyramid: x.pyramid.filter((_, j) => j !== i), pyramidRest: x.pyramidRest?.filter((_, j) => j !== i), pyramidWeight: x.pyramidWeight?.filter((_, j) => j !== i) }))} />}
        </div>
      </div>)}
      <Button size="sm" icon="plus" disabled={c.pyramid.length >= MAX_PYRAMID_SETS}
        onClick={() => setC(x => ({
          ...x,
          pyramid: [...x.pyramid, x.pyramid[x.pyramid.length - 1]],
          // The new set copies the last one's rest too, like its target.
          pyramidRest: x.pyramidRest?.length ? [...x.pyramid.map((_, j) => x.pyramidRest[j] || 0), x.pyramidRest[x.pyramid.length - 1] || 0] : x.pyramidRest,
          pyramidWeight: x.pyramidWeight?.length ? [...x.pyramid.map((_, j) => x.pyramidWeight[j] || 0), x.pyramidWeight[x.pyramid.length - 1] || 0] : x.pyramidWeight,
        }))}>{t('Add set')}</Button>
      <div className="small dim" style={{ marginTop: 8 }}>{t('A set left at 0 rest uses the exercise’s rest.')}</div>
      {!bw && <div className="small dim" style={{ marginTop: 4 }}>{t('A set left at 0 weight starts from that set’s weight last time.')}</div>}
    </div>}
    {c.intensifier?.type === 'restpause' && <div className="small dim" style={{ marginTop: -10, marginBottom: 18 }}>
      {t('Rest-pause is one long set, so "Sets" isn’t used here. Want warm-ups first? Add them below.')}
    </div>}
    {/* Planned warm-ups: the session used to start at the work weight and you added every
        warm-up by hand, every time. Cardio is excluded because an interval plan has no load to
        ramp. Rest-pause gets them too: its activation set is the work set now (#1252), so it has
        no warm-up of its own any more. */}
    {!cardio && <WarmupConfig st={st} ex={ex} c={c} setC={setC} />}
    {mode === 'time' && !bw && <div className="small dim" style={{ marginBottom: 18 }}>
      {t('A timer runs while you hold the set. Leave the weight at 0 for bodyweight holds.')}
    </div>}
    {/* Per-exercise rest (issue #10). Its own full-width row, like the other steppers with an
        explanation under them, and outside every mode branch because a heavy triple, a plank
        and a cardio interval all rest — they just do not all want the same break. */}
    {/* The default rest, no timer, or a time of its own: the warm-ups' three choices. The wheel
        opens on the rest that applies now (#735), and 0:00 on it is no timer. */}
    <div className="sect-b cfg-rest" style={{ marginBottom: 6 }}>
      <Row icon="timer" iconTint="var(--orange)" title={t('Rest for this exercise')} accessory="chevron"
        value={c.restSec > 0 ? fmtRest(c.restSec) : c.restOff === true ? t('No timer') : restLikeAll}
        onClick={() => menuSheet({
          title: t('Rest for this exercise'),
          items: [
            { icon: 'timer', label: restLikeAll, on: !(c.restSec > 0) && c.restOff !== true, onClick: () => setC(x => { const { restOff, restSec, ...rest } = x; return rest }) },
            { icon: 'pause', label: t('No timer'), on: !(c.restSec > 0) && c.restOff === true, onClick: () => setC(x => { const { restSec, ...rest } = x; return { ...rest, restOff: true } }) },
            { icon: 'clock', label: t('Pick a time'), on: c.restSec > 0, onClick: () => durationSheet({
              title: t('Rest for this exercise'), value: restWheelValue(c.restSec, c.restOff === true ? 0 : st.restSec), max: REST_MAX, off: t('No timer'),
              onDone: v => setC(x => { const { restOff, restSec, ...rest } = x; return v > 0 ? { ...rest, restSec: v } : { ...rest, restOff: true } }),
            }) },
          ],
        })} />
    </div>
    <div className="small dim" style={{ marginBottom: 18 }}>
      {t('Rest after each set of this exercise. No timer means no countdown, you go when you’re ready.')}
    </div>
    {/* The rest after this exercise's last set, into the next one (D#487). */}
    {<>
      <div className="sect-b cfg-rest" style={{ marginBottom: 6 }}>
        <Row icon="timer" iconTint="var(--teal)" title={t('Rest before the next exercise')} accessory="chevron"
          value={c.nextRestOff === true ? t('No timer') : c.nextRestSec > 0 ? fmtRest(c.nextRestSec) : nextLikeAll}
          onClick={() => menuSheet({
            title: t('Rest before the next exercise'),
            items: [
              { icon: 'timer', label: nextLikeAll, on: !(c.nextRestOff === true) && !(c.nextRestSec > 0), onClick: () => setC(x => { const { nextRestOff, nextRestSec, ...rest } = x; return rest }) },
              { icon: 'pause', label: t('No timer'), on: c.nextRestOff === true, onClick: () => setC(x => { const { nextRestSec, ...rest } = x; return { ...rest, nextRestOff: true } }) },
              { icon: 'clock', label: t('Pick a time'), on: c.nextRestOff !== true && c.nextRestSec > 0, onClick: () => durationSheet({
                title: t('Rest before the next exercise'), value: c.nextRestSec > 0 ? c.nextRestSec : (nextAll > 0 ? nextAll : 120), max: REST_MAX, off: t('No timer'),
                onDone: v => setC(x => { const { nextRestOff, nextRestSec, ...rest } = x; return v > 0 ? { ...rest, nextRestSec: v } : { ...rest, nextRestOff: true } }),
              }) },
            ],
          })} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('The break after this exercise’s last set, to change machines before the next one.')}
      </div>
    </>}
    {/* The warm-ups' own rest: the profile's or like the work sets (no field, as always), no timer,
        or a time of their own. The last warm-up still rests the full work rest before the first work set. */}
    {!cardio && <>
      <div className="sect-b cfg-rest" style={{ marginBottom: 6 }}>
        <Row icon="timer" iconTint="var(--yellow)" title={t('Rest between warm-ups')} accessory="chevron"
          value={c.warmupRestOff === true ? t('No timer') : c.warmupRestSec > 0 ? fmtRest(c.warmupRestSec) : warmLikeAll}
          onClick={() => menuSheet({
            title: t('Rest between warm-ups'),
            items: [
              { icon: 'timer', label: warmLikeAll, on: !(c.warmupRestOff === true) && !(c.warmupRestSec > 0), onClick: () => setC(x => { const { warmupRestOff, warmupRestSec, ...rest } = x; return rest }) },
              { icon: 'pause', label: t('No timer'), on: c.warmupRestOff === true, onClick: () => setC(x => { const { warmupRestSec, ...rest } = x; return { ...rest, warmupRestOff: true } }) },
              { icon: 'clock', label: t('Pick a time'), on: c.warmupRestOff !== true && c.warmupRestSec > 0, onClick: () => durationSheet({
                title: t('Rest between warm-ups'), value: restWheelValue(c.warmupRestSec, warmApplies), max: REST_MAX, off: t('No timer'),
                onDone: v => setC(x => { const { warmupRestOff, warmupRestSec, ...rest } = x; return v > 0 ? { ...rest, warmupRestSec: v } : { ...rest, warmupRestOff: true } }),
              }) },
            ],
          })} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('Warm-ups are light, so they can rest less, or not at all. The last one still gets the full rest before your first work set.')}
      </div>
    </>}
    {/* The break between the two sides of a per-side set. Without one: none for reps, the short
        switch pause for a hold, as before. */}
    {!cardio && perSide && <>
      <div className="sect-b cfg-rest" style={{ marginBottom: 6 }}>
        {/* A reps set has no break by default, so 0:00 on the wheel is its "no timer". A hold's
            default is the 10 s switch, so it gets the warm-ups' three choices to turn it off (#636). */}
        <Row icon="sides" iconTint="var(--blue)" title={t('Rest between sides')} accessory="chevron"
          value={mode === 'time' && c.sideRestOff === true ? t('No timer') : c.sideRestSec > 0 ? fmtRest(c.sideRestSec) : mode === 'time' ? sideDefault : t('No timer')}
          onClick={() => mode === 'time' ? menuSheet({
            title: t('Rest between sides'),
            items: [
              { icon: 'timer', label: sideDefault, on: c.sideRestOff !== true && !(c.sideRestSec > 0), onClick: () => setC(x => { const { sideRestOff, sideRestSec, ...rest } = x; return rest }) },
              { icon: 'pause', label: t('No timer'), on: c.sideRestOff === true, onClick: () => setC(x => { const { sideRestSec, ...rest } = x; return { ...rest, sideRestOff: true } }) },
              { icon: 'clock', label: t('Pick a time'), on: c.sideRestOff !== true && c.sideRestSec > 0, onClick: () => durationSheet({
                title: t('Rest between sides'), value: c.sideRestSec > 0 ? c.sideRestSec : 10, max: REST_MAX, off: t('No timer'),
                onDone: v => setC(x => { const { sideRestOff, sideRestSec, ...rest } = x; return v > 0 ? { ...rest, sideRestSec: v } : { ...rest, sideRestOff: true } }),
              }) },
            ],
          }) : durationSheet({
            title: t('Rest between sides'), value: c.sideRestSec > 0 ? c.sideRestSec : 0, max: REST_MAX,
            off: t('No timer'),
            onDone: v => setC(x => { const { sideRestSec, sideRestOff, ...rest } = x; return v > 0 ? { ...rest, sideRestSec: v } : rest }),
          })} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('A breather after one side, before the other. The full rest comes once both sides are done.')}
      </div>
    </>}
    {/* Holds that start by themselves (Settings → Workout): as Settings says, or always on or off
        for this exercise (a plank yes, a dead hang you want to chalk up for, no). */}
    {!cardio && mode === 'time' && <div className="sect-b" style={{ marginBottom: 18 }}>
      <SelectRow icon="stopwatch" iconTint="var(--orange)" title={t('Holds start by themselves')} sheetTitle={t('Holds start by themselves')}
        value={c.autoHold === true ? 'on' : c.autoHold === false ? 'off' : 'default'}
        onChange={v => setC(x => { const { autoHold, ...rest } = x; return v === 'on' ? { ...rest, autoHold: true } : v === 'off' ? { ...rest, autoHold: false } : rest })}
        options={[
          { value: 'default', label: t('As in Settings') },
          { value: 'on', label: t('On') },
          { value: 'off', label: t('Off') },
        ]} />
      {/* How long the get-ready before each hold lasts (lib/auto-holds.js countInSecFor). */}
      <SelectRow icon="timer" iconTint="var(--teal)" title={t('Count-in before holds')} sheetTitle={t('Count-in before holds')}
        value={COUNT_IN_CHOICES.includes(c.countInSec) ? String(c.countInSec) : 'default'}
        onChange={v => setC(x => { const { countInSec, ...rest } = x; return v === 'default' ? rest : { ...rest, countInSec: Number(v) } })}
        options={[
          { value: 'default', label: t('As in Settings') },
          ...COUNT_IN_CHOICES.map(n => ({ value: String(n), label: n === 0 ? t('None') : t('{0} seconds', n) })),
        ]} />
    </div>}
    {/* Planned substitutes for this slot, in the routine editor: what the swap sheet offers first
        when the machine is taken. */}
    {backupsEditable && <>
      <div className="sect-b" style={{ marginBottom: 6 }}>
        <Row icon="swap" iconTint="var(--teal)" title={t('Backups')} accessory="chevron"
          value={(c.subs || []).length ? String((c.subs || []).filter(id => EXIDX[id]).length) : t('None')}
          subtitle={(c.subs || []).map(id => EXIDX[id]).filter(Boolean).map(exerciseNameFor).join(', ') || undefined}
          onClick={() => ui().openSheet(done => <BackupsSheet ex={ex} slot={c} routine={routine} subs={c.subs || []} configs={c.subCfg} onChange={(subs, subCfg) => setC(x => ({ ...x, subs, subCfg }))} close={done} />)} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('Machine taken? Pick what you’d do instead, and a swap mid-workout offers these first.')}
      </div>
    </>}
    {/* ---------- bodyweight + per side (issues #31/#32/#33) ---------- */}
    {!cardio && <div className="sect-b" style={{ marginBottom: 8 }}>
      <Row icon="figureStrength" iconTint="var(--acc)" title={t('Bodyweight')}
        subtitle={bw ? (mode === 'time' ? t('No weight to enter. Just time the hold.') : t('No weight to enter. Just log the reps.')) : t('Ask for a weight on every set.')}>
        <Switch checked={bw} onChange={v => setC(x => ({ ...x, bodyweight: v, weight: v ? 0 : x.weight }))} />
      </Row>
      {mode !== 'cardio' && mode !== 'distance' && <Row icon="sides" iconTint="var(--blue)" title={t('Per side')}
        subtitle={mode === 'time'
          ? (perSide
            ? tn('{0} set becomes {1}: one on each side, {2}s held every time.', '{0} sets become {1}: one on each side, {2}s held every time.', c.sets || 0, (c.sets || 0) * 2, c.sec || 0)
            : t('For side planks, single-arm holds and the like. Trains each side on its own.'))
          : (perSide ? t('You still log the total: {0} is {1} per side.', c.reps || 0, fmtNum(sideReps(c.reps))) : t('For lunges, single-arm rows and the like.'))}>
        {/* Reps: turning it on rounds the target up to an even number, since half of an odd total
            is a rep one side does not get. Time: nothing to round — a hold's whole duration
            happens twice, so only the flag changes (buildWorkSets doubles the planned sets). */}
        <Switch checked={perSide} onChange={v => setC(x => {
          if (mode === 'time') return { ...x, side: v || undefined }
          const next = { ...x, side: v || undefined, reps: v ? Math.ceil((x.reps || 0) / 2) * 2 : x.reps }
          return climbsRange(policyFor({ ...next, id: ex.id }, routine, 'reps', profileRule(st)))
            ? { ...next, ...normalizeRepRange(next.reps, next.repsMin, v ? 2 : 1) }
            : next
        })} />
      </Row>}
      {/* Sets and effort only (upstream #1922): no reps column, an effort rating on every set. */}
      {mode === 'reps' && <Row icon="gauge" iconTint="var(--purple)" title={t('Log sets and effort only')}
        subtitle={c.effortOnly ? t('No reps column. Rate each set by how much you had left.') : t('For work you do by feel rather than by count.')}>
        <Switch checked={c.effortOnly === true} onChange={v => setC(x => ({ ...x, effortOnly: v || undefined }))} />
      </Row>}
      {/* Resistance bands (Reddit): chips under every set, and the bands each set starts with. */}
      {mode === 'reps' && <Row icon="kettlebell" iconTint="var(--pink)" title={t('Log with bands')}
        subtitle={bandsOn ? t('Each set gets band chips. Pick the ones it starts with below.') : t('Pick the band colour per set, "15 × Red".')}>
        <Switch checked={bandsOn} onChange={setBandsOn} />
      </Row>}
      {bandsOn && <div style={{ padding: '4px 12px 10px' }}>
        <BandChips className="plan" label={t('Bands every set starts with')} value={setBandsOf({ bands: c.bands })}
          onToggle={id => setC(x => ({ ...x, bands: toggleSetBand({ bands: x.bands }, id).bands }))} />
      </div>}
      {/* Off keeps the list as `pyramidDraft`, so a stray tap does not lose it before Save
          (save writes neither field unless the toggle is on). */}
      {/* The last work set of every session is marked as taken to failure, like Greyskull's
          final AMRAP set (workout-model isFailureSet, history.js applyFailurePlan). A pyramid
          already has its Max set for that. */}
      {!pyramid && (() => {
        const options = [
          { value: 'none', label: t('No sets') },
          { value: 'last', label: t('Last set') },
          { value: 'all', label: t('All sets') },
          { value: 'pick', label: t('Choose sets') },
        ]
        const subtitle = {
          none: t('Every set leaves a little in the tank.'),
          last: t('The last set goes until nothing is left, and counts as all-out effort unless you rate it.'),
          all: t('Every set goes until nothing is left, and counts as all-out effort unless you rate it.'),
          pick: t('The sets you pick go until nothing is left, and count as all-out effort unless you rate them.'),
        }[failureChoice]
        return <>
          <Row icon="gauge" iconTint="var(--purple)" title={t('Sets to failure')} subtitle={subtitle} accessory="chevron"
            value={options.find(o => o.value === failureChoice).label}
            onClick={() => openSelectSheet({ title: t('Sets to failure'), value: failureChoice, options, onChange: setFailure })} />
          {failureChoice === 'pick' && <div className="chips failure-chips" role="group" aria-label={t('Sets to failure')}
            style={{ flexWrap: 'wrap', overflow: 'visible', touchAction: 'auto', padding: '4px 12px 12px' }}>
            {Array.from({ length: failureCount }, (_, i) => i + 1).map(k => {
              const on = Array.isArray(failureSel) && failureSel.includes(k)
              return <button key={k} type="button" className={'chip nocap' + (on ? ' on' : '')} aria-pressed={on}
                aria-label={t('Set {0}', k)} onClick={() => toggleFailureSet(k)}>{k}</button>
            })}
          </div>}
        </>
      })()}
      {mode === 'reps' && <Row icon="steps" iconTint="var(--acc)" title={t('Pyramid sets')}
        subtitle={t('A different rep target for each set, e.g. 12 · 8 · 6 · Max · 12.')}>
        <Switch checked={pyramid} onChange={v => setC(x => (v
          ? { ...x, pyramid: x.pyramidDraft || pyramidFromFlat(x), intensifier: undefined }
          : { ...x, ...flatFromPyramid(x.pyramid), pyramidDraft: x.pyramid, pyramid: undefined }))} />
      </Row>}
      {/* Tempo (#572): seconds down, pause, up, squeeze, shown on the exercise in every workout
          with a guide that counts it. Written only when set, so a slot without keeps its shape. */}
      {mode === 'reps' && <Row icon="stopwatch" iconTint="var(--teal)" title={t('Tempo')}
        subtitle={normalizeTempo(c.tempo) ? t('{0} s per rep, a guide in the workout counts it for you.', repSec(c.tempo)) : t('Like 3-1-1-0: three seconds down, one at the bottom, one up.')}
        value={normalizeTempo(c.tempo) || t('None')} accessory="chevron"
        onClick={() => tempoSheet({ value: normalizeTempo(c.tempo), onDone: v => setC(x => ({ ...x, tempo: v || undefined })) })} />}
    </div>}
    {/* Hold each rep (lib/rep-hold.ts, rehab feedback): seconds every rep stops in the position
        before going back to rest. 0 is off and writes nothing, so a slot without keeps its shape. */}
    {!cardio && mode === 'reps' && <>
      <div className="row cfgrow" style={{ marginBottom: 8 }} data-rep-hold>
        <Stepper label={t('Hold each rep (s)')} value={cleanRepHold(c.repHold)} step={1} min={0} max={REP_HOLD_MAX} decimal={false}
          onChange={v => setC(x => ({ ...x, repHold: cleanRepHold(v) || undefined }))} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {cleanRepHold(c.repHold)
          ? t('Every rep: into position, hold {0} s, back to rest. The workout has a guide that counts it.', cleanRepHold(c.repHold))
          : t('For rehab and control work: stop in the position on every rep. 0 is off.')}
      </div>
    </>}
    {/* A stepper is too wide to sit in a list row next to a label — it squeezes the text to
        one word per line — so added weight gets the same full-width treatment as sets and
        reps, with its explanation underneath. */}
    {bw && <>
      <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Added ({0})', st.unit)} value={c.weight || 0} {...loadStepper}
          onChange={v => setC(x => ({ ...x, weight: v }))} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('For dips or pull-ups with a belt. Progression then follows the weight.')}
      </div>
    </>}
    {/* The rep ceiling only means something when there is no load to add instead. */}
    {mode === 'reps' && bw && !(c.weight > 0) && <div className="row cfgrow" style={{ marginBottom: 18 }}>
      <Stepper label={t('Top of the range')} value={c.repsMax || 0} step={1} decimal={false}
        onChange={v => setC(x => ({ ...x, repsMax: v }))} />
    </div>}
    {mode === 'reps' && bw && !(c.weight > 0) && <div className="small dim" style={{ marginTop: -10, marginBottom: 18 }}>
      {c.repsMax > 0
        ? t('Reps climb to {0}, then a set is added and the reps start over. At {1} sets it asks you to add weight instead.', c.repsMax, MAX_BW_SETS)
        : t('Reps climb by one whenever every set was clean. Set a ceiling to add sets instead of reps forever.')}
    </div>}
    {/* A pyramid already shapes every set; a drop-set or rest-pause would reshape them again. */}
    {mode === 'reps' && !pyramid && <>
      <h4 className="sec">{t('Set type')}</h4>
      <div className="sect-b" style={{ marginBottom: 8 }}>
        <SelectRow title={t('Intensifier')} sheetTitle={t('Intensifier')} value={c.intensifier?.type || ''}
          onChange={v => setC(x => ({
            ...x,
            intensifier: !v ? undefined : v === 'dropset'
              ? { type: 'dropset', count: x.intensifier?.count || 1, pct: x.intensifier?.pct || 20 }
              // The activation set's own reps are whatever "Reps" above already says — a
              // rest-pause plan only adds two new numbers: the total extra reps wanted past
              // it, and the rest between the bursts that total gets split into.
              : v === 'cluster'
                // A cluster set keeps the sets and reps above and cuts each set into mini-sets.
                ? { type: 'cluster', size: x.intensifier?.size || Math.min(3, Math.max(1, Math.round((x.reps || 9) / 3))), restSec: x.intensifier?.type === 'cluster' ? x.intensifier.restSec : 20 }
                : { type: 'restpause', totalReps: x.intensifier?.totalReps || x.reps || 8, restSec: x.intensifier?.restSec || st.restPauseSec || 15 },
          }))}
          options={[
            { value: '', label: t('None') },
            { value: 'dropset', label: t('Drop-set') },
            { value: 'restpause', label: t('Rest-pause') },
            { value: 'cluster', label: t('Cluster') },
          ]} />
      </div>
      {c.intensifier?.type === 'dropset' && <>
        {/* Reddit: drops on the last set only, planned once instead of added every session. */}
        <Segmented className="seg-drops" value={c.intensifier.on === 'last' ? 'last' : 'all'}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, on: v === 'last' ? 'last' : undefined } }))}
          options={[{ value: 'all', label: t('Every set') }, { value: 'last', label: t('Last set only') }]} />
        <div className="row cfgrow" style={{ marginBottom: 8, marginTop: 8 }}>
          <Stepper label={t('Drops')} value={c.intensifier.count} step={1} min={1} decimal={false}
            onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, count: v } }))} />
          <Stepper label={t('Weight drop (%)')} value={c.intensifier.pct} step={5} min={5} decimal={false}
            onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, pct: v } }))} />
        </div>
      </>}
      {c.intensifier?.type === 'restpause' && <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Rest-pause reps')} value={c.intensifier.totalReps} step={1} min={1} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, totalReps: v } }))} />
        <Stepper label={t('Rest (s)')} value={c.intensifier.restSec} step={5} min={5} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, restSec: v } }))} />
      </div>}
      {c.intensifier?.type === 'cluster' && <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Reps per mini-set')} value={c.intensifier.size} step={1} min={1} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, size: v } }))} />
        <Stepper label={t('Rest (s)')} value={c.intensifier.restSec} step={5} min={5} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, restSec: v } }))} />
      </div>}
      {c.intensifier?.type && <div className="small dim" style={{ marginTop: -2, marginBottom: 18 }}>
        {c.intensifier.type === 'dropset'
          ? c.intensifier.on === 'last'
            ? t('Your last set becomes a drop-set: after it, {0} drop(s) with no rest, each about {1}% lighter. The other sets stay straight.', c.intensifier.count, c.intensifier.pct)
            : t('Every set becomes a drop-set: after the main set, {0} drop(s) with no rest, each about {1}% lighter.', c.intensifier.count, c.intensifier.pct)
          : c.intensifier.type === 'cluster'
            ? t('Every set becomes a cluster: {0} reps in mini-sets of {1}, {2}s to breathe between them, same weight throughout. Heavy work with fewer ugly last reps.', c.reps || 0, c.intensifier.size, c.intensifier.restSec)
          : t('One rest-pause set: {0} reps to start, then {1} more split into short bursts, {2}s rest before each, roughly halving each time.', c.reps || 0, c.intensifier.totalReps, c.intensifier.restSec)}
      </div>}
    </>}
    {/* What a dumbbell weight means, for this routine's slot (cfg.dbLoad). Picking what the
        exercise already means drops the key, so the slot follows the exercise's default again. */}
    {isBellEx(ex) && !bw && mode !== 'cardio' && <>
      <h4 className="sec">{t('Weight means')}</h4>
      <DbLoadPicker ex={ex} cfg={c} value={dbLoadFor(st, { ...c, id: ex.id })}
        onChange={v => setC(x => ({ ...x, dbLoad: v === dbLoadFor(st, ex.id) ? undefined : v }))} />
    </>}
    {/* How the weight is plate-loaded and what the bar weighs — per exercise, not per plan, so
        it sits apart from the config fields above and writes straight to S.barWeights/S.loadKind. */}
    {/* What is typed above is held in the unit on screen; a switch converts it with the unit. */}
    {!cardio && <>
      <h4 className="sec">{t('Weight unit')}</h4>
      <ExUnitRow ex={ex} onChange={(before, after) => setC(x => viewTarget(after, ex.id, storedTarget(before, ex.id, x, seedStored)))} />
      <GymSplitRow ex={ex} />
    </>}
    {mode === 'reps' && <>
      <h4 className="sec">{t('Plate loading')}</h4>
      <BarWeightEditor ex={ex} cfg={c} extra={t('Applies to this exercise everywhere, not just this plan.')} />
      {canHaveStack(ex) && !bw && <><h4 className="sec">{t('Weight stack')}</h4><StackEditor ex={ex} /></>}
    </>}
    {pyramid
      ? <div className="small dim" style={{ marginBottom: 18 }}>{t('Weight is up to you: pyramid sets are not progressed automatically.')}</div>
      : <ProgressionFields ex={ex} mode={mode} c={c} setC={setC} routine={routine} unit={st.unit} perSide={perSide} bw={bw} fallback={profileRule(st)} freestyle={routine ? false : freestyle} />}
    <textarea className="input" rows={3} maxLength={500} style={{ marginBottom: 18 }}
      placeholder={t('Note (optional): loading cues, "bar only, then +1 plate/side each set", anything worth remembering')}
      value={c.note || ''} onChange={e => setC(x => ({ ...x, note: e.target.value }))} />
    {/* What saving does, when it is neither of the two usual things: the routine editor's
        Replace (#110) seeds this sheet with the slot it replaces, and saving puts the exercise
        into that slot. */}
    <Button variant="primary" disabled={progressionStepInvalid} onClick={save}>{saveLabel || (keepOnClose ? t('Done') : existing ? t('Save') : t('Add to routine'))}</Button>
    {isCustomEx(ex) && <><div style={{ height: 8 }} /><Button icon="pencil" onClick={() => { done.current = true; close(); customExSheet(ex) }}>{t('Edit or delete this exercise')}</Button></>}
    {/* The routine editor's counterpart to a workout's Swap (#110): another exercise in this
        slot, with the slot's sets, reps, weight, rule and note kept (lib/routines.js). What was
        changed on this sheet and not saved is left behind, as closing it would. */}
    {onReplace && <><div style={{ height: 8 }} /><Button icon="swap" onClick={() => { done.current = true; close(); onReplace() }}>{t('Replace exercise')}</Button></>}
    {onDelete && <><div style={{ height: 8 }} /><Button variant="danger" onClick={() => { done.current = true; close(); onDelete() }}>{t('Remove from routine')}</Button></>}
  </>
}
