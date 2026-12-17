// What an import file holds, before it is merged (sheets.jsx importFromApp). Its own chunk (lib/lazy-sheets.js).
import RoutinesFromHistory from './components/RoutinesFromHistory.jsx'
import { addRoutinesFromHistory } from './lib/routines-from-history.js'
import { useMemo, useState } from 'react'
import { useStore } from './store/useStore.js'
import { fmtDateRange, fmtDate } from './lib/format.ts'
import { duplicateDays, newWorkoutCount, importSnapshot, restoreImport } from './lib/import-review.js'
import { useUI } from './store/useUI.js'
import { effortOf } from './lib/history.ts'
import { t, tn } from './lib/i18n.js'
import { Button, Segmented, Row, Check } from './components/ui.jsx'
import { choiceOpts, rememberPicks } from './lib/import-choices.js'
import { freshChoices, choicesChanged } from './components/ImportChoices.jsx'
import { mergeImportedActivities } from './lib/activities.js'
import { APPS, toast, effortLine, ImportChoicesFor } from './sheets.jsx'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)

export default function ImportSummary({ parsed: initial, text, close }) {
  const st = useStore(s => s.S)
  const [histRoutines, setHistRoutines] = useState([])
  // What you chose under "Check and choose" (#931, #849): the file is read again with it, so the
  // tiles and lines below show what Import will do. Nothing is written before Import.
  const [choices, setChoices] = useState(freshChoices)
  const parsed = useMemo(() => {
    if (text == null || !choicesChanged(choices)) return initial
    try {
      const p = APPS.parseImportFile(text, choiceOpts(S(), choices))
      return p && !p.error ? p : initial
    } catch { return initial }
  }, [text, choices, initial])
  const isBW = parsed.kind === 'bodyweight'
  // Our own body CSV brings measurement check-ins along (#718); a day that has one keeps its
  // values, and only one the file cannot add anything to counts as already here (#1206).
  const checkIns = isBW ? parsed.measurements || [] : []
  const mPlan = isBW && checkIns.length ? APPS.measurementImportPlan(st, checkIns) : null
  const haveM = mPlan ? [...mPlan].filter(([d, a]) => a === 'keep' && (st.measurements || []).some(x => x.d === d)).length : 0
  const have = (isBW
    ? parsed.bodyweight.filter(b => APPS.importHasWeighIn(st, b)).length
    : parsed.workouts.filter(w => st.workouts.some(x => x.d === w.d)).length) + haveM
  // Liftosaur and Liftoff bring plans as well (lib/import-apps.js); one already imported stays as it is.
  const plans = !isBW && parsed.routines?.routines?.length ? parsed.routines : null
  const newPlans = plans ? APPS.freshRoutines(st, plans) : 0
  // Activities from an Apple Health export or a Strava archive (lib/activities.js). Counted by the
  // merge itself on a copy, so a session already here from the health store is not "new" either.
  const newActs = parsed.activities?.length ? mergeImportedActivities({ workouts: st.workouts, activities: { ...st.activities } }, parsed.activities) : 0
  const fresh = (isBW ? parsed.bodyweight.length + checkIns.length : parsed.workouts.length) - have + newPlans + newActs
  const hasWorkouts = isBW || parsed.workouts.length > 0
  const unmatched = [...new Set([...(isBW ? [] : parsed.unmatchedNames), ...(plans?.unmatchedNames || [])])].sort()

  // Workouts on a day already logged here are duplicates: mergeImport leaves those days alone.
  const dupDays = isBW ? [] : duplicateDays(parsed.workouts, st.workouts)
  const newWorkouts = isBW ? 0 : newWorkoutCount(parsed.workouts, st.workouts)
  // The unit the file is read in: what it says, or what you picked. Only a CSV can be read again.
  const canPickUnit = !isBW && hasWorkouts && text != null && !initial.mixedUnits
  const shownUnit = choices.srcUnit || initial.fileUnit || st.unit

  const doImport = () => {
    let res, planRes
    const before = importSnapshot(S())
    update(s => {
      res = APPS.mergeImport(s, parsed)
      if (plans) planRes = APPS.mergeImportedRoutines(s, plans)
      if (histRoutines.length) planRes = { added: (planRes?.added || 0) + addRoutinesFromHistory(s, histRoutines) }
      rememberPicks(s, choices.picks)
    })
    close()
    const measured = res.measurements ? tn('{0} measurement check-in imported', '{0} measurement check-ins imported', res.measurements) : ''
    const routinesLine = planRes?.added ? tn('{0} routine imported', '{0} routines imported', planRes.added) : ''
    // Runs and matches (lib/activities.js): the export's workouts, or sessions that were only sport.
    const sportLine = res.activities ? tn('{0} activity imported', '{0} activities imported', res.activities) : ''
    const msg = (isBW
      ? [res.added || (!measured && !sportLine) ? tn('{0} weigh-in imported', '{0} weigh-ins imported', res.added) : '', measured, sportLine].filter(Boolean).join(' · ')
      : [res.added || (!routinesLine && !sportLine) ? tn('{0} workout imported', '{0} workouts imported', res.added) : '', routinesLine, sportLine].filter(Boolean).join(' · '))
    useUI.getState().toast(msg, { action: t('Undo'), onAction: () => update(s => restoreImport(s, before)) })
  }

  return <>
    <h3>{parsed.source ? t('Import from {0}', parsed.source) : t('Import history')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {hasWorkouts && fmtDateRange(parsed.from, parsed.to, true)}
    </div>

    <div className="tiles" style={{ textAlign: 'start' }}>
      {isBW ? <>
        {(parsed.bodyweight.length > 0 || !parsed.activities?.length) && <div className="tile"><div className="l">{t('Weigh-ins')}</div><div className="v v-sm">{parsed.bodyweight.length}</div></div>}
        {parsed.activities?.length > 0 && <div className="tile"><div className="l">{t('Activities')}</div><div className="v v-sm">{parsed.activities.length}</div></div>}
        {checkIns.length > 0 && <div className="tile"><div className="l">{t('Body measurements')}</div><div className="v v-sm">{checkIns.length}</div></div>}
        <div className="tile"><div className="l">{t('New')}</div><div className="v v-sm">{fresh}</div></div>
      </> : <>
        {hasWorkouts && <>
          <div className="tile"><div className="l">{t('Workouts')}</div><div className="v v-sm">{parsed.workouts.length}</div></div>
          <div className="tile"><div className="l">{t('Sets')}</div><div className="v v-sm">{parsed.sets}</div></div>
        </>}
        {plans && <div className="tile"><div className="l">{t('Routines')}</div><div className="v v-sm">{plans.routines.length}</div></div>}
        <div className="tile"><div className="l">{t('Exercises matched')}</div><div className="v v-sm">{plans ? new Set([...(parsed.matchedIds || []), ...plans.matchedIds]).size : parsed.matched}</div></div>
        <div className="tile"><div className="l">{t('Added as your own')}</div><div className="v v-sm">{plans ? unmatched.length : parsed.created}</div></div>
      </>}
    </div>

    {parsed.mixedUnits ? <div className="small" style={{ color: 'var(--gold-ink)', marginBottom: 10 }}>
      {t('The file mixes kg and lb, so each set is converted to {0}.', st.unit)}
    </div> : parsed.converted ? <div className="small" style={{ color: 'var(--gold-ink)', marginBottom: 10 }}>
      {t('The file is in {0} and your profile is in {1}, so weights get converted.', parsed.fileUnit, st.unit)}
    </div> : null}
    {canPickUnit && <Row title={t('Weight unit in the file')}>
      <Segmented className="seg-inline" value={shownUnit} onChange={v => setChoices(c => ({ ...c, srcUnit: v }))}
        options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
    </Row>}
    {hasWorkouts && !isBW && !parsed.fileUnit && !parsed.mixedUnits && <div className="small dim" style={{ marginBottom: 10 }}>
      {t('The file doesn’t say which unit it uses, so numbers are imported as they are.')}
    </div>}
    {have > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {t('{0} days already have data here and will be left alone.', have)}
      {dupDays.length > 0 && <div>
        {t('Already logged, skipped: {0}', dupDays.slice(0, 6).map(d => fmtDate(d, false, true)).join(', ') + (dupDays.length > 6 ? ', …' : ''))}
      </div>}
    </div>}
    {/* The file rated its sets. Say so: the column is off by default, so the ratings would
        otherwise arrive invisibly and look like they had been dropped. */}
    {!isBW && (parsed.rirSets + parsed.rpeSets) > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {effortLine(effortOf(st), parsed.rirSets || parsed.rpeSets, parsed.rirSets ? 'RIR' : 'RPE')}
    </div>}
    {/* Rows the parser could not use (no date or name, nothing measured, impossible numbers)
        are left out; say how many, so a short history does not look like a lost one. */}
    {!isBW && parsed.skipped > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {tn('{0} row skipped (couldn’t read it)', '{0} rows skipped (couldn’t read them)', parsed.skipped)}
    </div>}
    {/* A Liftosaur plan's progression is a script; it arrives as a note on each exercise. */}
    {plans?.scripted > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {t('Liftoscript progressions come along as notes on the exercises. openGym doesn’t run them.')}
    </div>}
    {plans && newPlans < plans.routines.length && <div className="small dim" style={{ marginBottom: 10 }}>
      {tn('{0} routine is already here and will be left alone.', '{0} routines are already here and will be left alone.', plans.routines.length - newPlans)}
    </div>}
    {!isBW && parsed.source === 'Lyfta' && <RoutinesFromHistory workouts={parsed.workouts} existing={st.routines} onPick={setHistRoutines} />}
    {!isBW && <ImportChoicesFor parsed={parsed} plans={plans} bounds={initial} choices={choices} setChoices={setChoices} st={st} />}

    <Button variant="primary" onClick={doImport} disabled={!fresh}>
      {!fresh ? t('Nothing new to import') : newWorkouts && fresh === newWorkouts ? tn('Import {0} workout', 'Import {0} workouts', newWorkouts) : t('Import')}
    </Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}
