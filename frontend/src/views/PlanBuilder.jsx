// Plan → Build a plan: one question per screen, then the proposed week to review and create in
// one tap, with Undo. The plan itself comes from lib/plan-builder.js; this screen only asks.
import { useMemo, useRef, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { DAYN, exerciseNameText } from '../lib/format.ts'
import { exOr } from '../lib/exercises.ts'
import { profileEquipment } from '../lib/equipment.js'
import { profileMachines } from '../lib/machine-kinds.js'
import { generatePlan, materializePlan, applyBuiltPlan, undoBuiltPlan, LENGTHS, DAYS_MIN, DAYS_MAX } from '../lib/plan-builder.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import './PlanBuilder.css'

const STEPS = ['goal', 'days', 'minutes', 'level', 'equipment', 'review']
const DUMBBELLS = ['dumbbell', 'bench', 'adjustable bench']
const NONE = ['pull-up bar']

function Choice({ label, sub, on, onPick }) {
  return <button type="button" className={'pb-choice' + (on ? ' on' : '')} aria-pressed={on} onClick={onPick}>
    <span className="grow"><span className="tt">{label}</span>{sub && <span className="ss">{sub}</span>}</span>
    {on && <Icon name="check" />}
  </button>
}

export default function PlanBuilder() {
  const nav = useNavigate()
  const profiles = useStore(s => s.S.equipProfiles) || []
  const [step, setStep] = useState(0)
  const [a, setA] = useState({ goal: null, days: null, minutes: null, level: null, eq: 'gym' })
  const head = useRef(null)
  useEffect(() => { head.current?.focus() }, [step])

  const equipment = a.eq === 'gym' ? null : a.eq === 'db' ? DUMBBELLS : a.eq === 'none' ? NONE
    : profileEquipment(profiles.find(p => p.id === a.eq))
  const machines = profileMachines(profiles.find(p => p.id === a.eq))
  const plan = useMemo(() => (step === STEPS.length - 1 ? generatePlan({ ...a, equipment, machines }) : null), [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = STEPS[step]
  const set = (k, v) => setA(x => ({ ...x, [k]: v }))
  const canNext = key === 'review' ? !!plan?.routines.length : key === 'equipment' ? true : a[key] != null
  const back = () => (step ? setStep(step - 1) : nav('/plan'))

  const create = () => {
    const built = materializePlan(plan)
    let before
    useStore.getState().update(s => { before = applyBuiltPlan(s, built) })
    nav('/plan')
    useUI.getState().toast(tn('Plan created with {0} routine.', 'Plan created with {0} routines.', built.routines.length), {
      action: t('Undo'), onAction: () => useStore.getState().update(s => undoBuiltPlan(s, before)),
    })
  }

  const SPLIT = { 'full-body': t('Full body'), 'upper-lower': t('Upper / lower'), ppl: t('Push / pull / legs') }
  const PROG = { linear: t('Add weight every session you hit your reps.'), double: t('Add reps up to the top of the range, then add weight.'), undulating: t('Heavy, medium and light days in turn.') }

  return <div className="narrow pb">
    <div className="hdr">
      <button className="iconbtn" data-back="/plan" onClick={back} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <h1 tabIndex={-1} ref={head}>{t('Build a plan')}</h1>
    </div>
    <div className="pb-dots" role="img" aria-label={t('Step {0} of {1}', step + 1, STEPS.length)}>
      {STEPS.map((s, i) => <span key={s} className={i === step ? 'on' : i < step ? 'done' : ''} />)}
    </div>

    {key === 'goal' && <><h2 className="pb-q">{t('What is your goal?')}</h2>
      <Choice label={t('Strength')} sub={t('Heavier lifts, fewer reps.')} on={a.goal === 'strength'} onPick={() => set('goal', 'strength')} />
      <Choice label={t('Muscle')} sub={t('More volume in the middle rep range.')} on={a.goal === 'muscle'} onPick={() => set('goal', 'muscle')} />
      <Choice label={t('General fitness')} sub={t('A bit of everything, easy to keep up.')} on={a.goal === 'general'} onPick={() => set('goal', 'general')} />
    </>}
    {key === 'days' && <><h2 className="pb-q">{t('How many days a week?')}</h2>
      {Array.from({ length: DAYS_MAX - DAYS_MIN + 1 }, (_, i) => DAYS_MIN + i).map(n =>
        <Choice key={n} label={tn('{0} day', '{0} days', n)} on={a.days === n} onPick={() => set('days', n)} />)}
    </>}
    {key === 'minutes' && <><h2 className="pb-q">{t('How long is a session?')}</h2>
      {LENGTHS.map(m => <Choice key={m} label={t('{0} min', m)} on={a.minutes === m} onPick={() => set('minutes', m)} />)}
    </>}
    {key === 'level' && <><h2 className="pb-q">{t('How much have you trained?')}</h2>
      <Choice label={t('Beginner')} sub={t('Less than a year of regular training.')} on={a.level === 'beginner'} onPick={() => set('level', 'beginner')} />
      <Choice label={t('Intermediate')} sub={t('One to three years.')} on={a.level === 'intermediate'} onPick={() => set('level', 'intermediate')} />
      <Choice label={t('Advanced')} sub={t('More than three years.')} on={a.level === 'advanced'} onPick={() => set('level', 'advanced')} />
    </>}
    {key === 'equipment' && <><h2 className="pb-q">{t('What can you train with?')}</h2>
      <Choice label={t('A full gym')} on={a.eq === 'gym'} onPick={() => set('eq', 'gym')} />
      {profiles.map(p => <Choice key={p.id} label={p.name} on={a.eq === p.id} onPick={() => set('eq', p.id)} />)}
      <Choice label={t('Dumbbells only')} on={a.eq === 'db'} onPick={() => set('eq', 'db')} />
      <Choice label={t('No equipment')} on={a.eq === 'none'} onPick={() => set('eq', 'none')} />
    </>}
    {key === 'review' && (plan?.routines.length ? <>
      <h2 className="pb-q">{t('Your plan')}</h2>
      <p className="small dim">{SPLIT[plan.split]} · {PROG[plan.prog]}</p>
      {plan.routines.map(r => <section key={r.key} className="card pb-routine">
        <div className="tt">{r.name}</div>
        <div className="ss">{plan.schedule.filter(s => s.key === r.key).map(s => t(DAYN[s.day])).join(', ')}</div>
        <ul>{r.lines.map(([id, sets, amt, mode]) => <li key={id}>
          <span className="grow">{exerciseNameText(exOr(id))}</span>
          <span className="dim">{mode === 'time' ? t('{0} × {1} s', sets, amt) : t('{0} × {1}', sets, amt)}</span>
        </li>)}</ul>
      </section>)}
      <p className="small dim">{t('Your other routines stay. The weekly plan is replaced; Undo puts it back.')}</p>
    </> : <p className="small dim">{t('Nothing fits that equipment. Try another choice.')}</p>)}

    <div className="pb-nav">
      <Button variant="plain" onClick={back}>{t('Back')}</Button>
      {key === 'review'
        ? <Button variant="primary" disabled={!canNext} onClick={create}>{t('Create plan')}</Button>
        : <Button variant="primary" disabled={!canNext} onClick={() => setStep(step + 1)}>{t('Next')}</Button>}
    </div>
  </div>
}
