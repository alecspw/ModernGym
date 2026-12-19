import { favRoutinesFirst, isFavRoutine } from '../lib/routine-favs.js'
import Icon from './Icon.jsx'
import { useMemo, useState, Fragment, lazy, Suspense } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { startFlow, menuSheet } from '../sheets.jsx'
import { t, tn, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { exCount, todayISO, DAYN, fmtDaysAgo, exerciseNameText } from '../lib/format.ts'
import { setLabel, setsFromRows } from '../lib/history.ts'
import { isWarmupRow } from '../lib/workout-model.ts'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { daySessionsStatus } from '../lib/day-sessions.js'
import { exOr, EXIDX } from '../lib/exercises.ts'
import { speedUnitOf } from '../lib/speed.js'
import { glyphOf } from '../lib/glyphs.js'
import { leftoversBefore } from '../lib/leftovers.js'
import { navToWorkout } from '../lib/nav.js'
import { Button, Row, SearchField } from './ui.jsx'
import { filterRoutines, ROUTINE_SEARCH_MIN } from '../lib/routine-search.js'
import './StartSheets.css'
import MiniBodyMap from './MiniBodyMap.jsx'
import { Thumb } from './Media.jsx'
import { isOn } from '../lib/modules.js'
import { overAndTired, fatigueWarningText } from '../lib/fatigue-warning.js'
import { plateaus } from '../lib/plateau.js'
import { activitySheet } from './ActivitySheet.jsx'
import { recoverySheet } from './RecoverySheet.jsx'
import { groupRoutines, folderOpen, setFolderOpen } from '../lib/routine-folders.js'
import { gymsOf, activeGym, gymLabel, switchGym } from '../lib/gym-inventory.ts'
import { lastDoneOf, totalWorkSets, previewMinutes } from '../lib/routine-preview.js'

const WarmupPlayer = lazy(() => import('./WarmupPlayer.jsx'))
const ui = () => useUI.getState()
const S = () => useStore.getState().S

// Settings → Workout → "Preview before starting" (#976): a planned session opens on what it
// holds, with Start at its foot, instead of starting on the tap. Off (the default) starts at once,
// the way it always did. Every start of a planned session goes through here.
export function startOrPreview(routineIds) {
  const ids = [].concat(routineIds || [])
  // #985: the last session ended before its routine did. Asked once per such session, then the
  // answer is remembered (S.leftoverSeen) and Start goes back to one tap.
  const left = ids.length ? leftoversBefore(S(), todayISO(), ids) : null
  if (left) return askLeftovers(left, ids)
  if (S().previewStart === true && ids.length) { previewSheet(ids); return }
  startFlow(ids)
}

const answered = left => useStore.getState().update(s => { s.leftoverSeen = left.key })
const leftFrom = left => t('From {0}, {1}', deriveSessionName(left.routines.map(r => r.name)), fmtDaysAgo(left.d))
/** Starts the leftovers first, then `ids` (today's plan, or nothing). */
export function startWithLeftovers(left, ids = []) {
  answered(left)
  startFlow(ids, { lead: left })
}
function askLeftovers(left, ids) {
  const n = left.ex.length
  menuSheet({
    title: tn('You didn’t get to {0} exercise last time', 'You didn’t get to {0} exercises last time', n),
    subtitle: leftFrom(left),
    items: [
      { icon: 'play', label: tn('Start with the {0} exercise you didn’t get to', 'Start with the {0} exercises you didn’t get to', n), sub: t('Then today’s plan, as usual'), onClick: () => startWithLeftovers(left, ids) },
      { icon: 'skipForward', label: t('Just today’s plan'), sub: t('Let them go. No one’s counting.'), onClick: () => { answered(left); startOrPreview(ids) } },
    ],
  })
}

/* ---------- the start picker (#930) ---------- */
// Which workout to start, straight from the Start button (a long press, or every tap with
// Settings → Workout → Start button → "Lets you pick"), and from Home's "Choose a different
// workout": today's plan on top, every other routine below it (scheduled on another day or on
// none), and a freestyle session last. One tap starts it, or opens its preview. Under it, a run
// or a sauna for today (#1545): the day sheet's two rows, here too because a rotation shows no
// week strip on Home to open that sheet from.
// Starred routines first, then the rest in Plan's folders (same fold state as Plan and Workout, #2091).
function PickerRoutines({ routines: all, go }) {
  const [openF, setOpenF] = useState({})
  const [q, setQ] = useState('')
  const searching = !!q.trim()
  const routines = searching ? filterRoutines(all, q) : all
  const row = r => <Row key={r.id} icon={glyphOf(r.emoji)} title={isFavRoutine(r) ? <><Icon name="starFill" className="fav-star" />{r.name}</> : r.name} subtitle={exCount((r.ex || []).length)}
    accessory="chevron" onClick={() => go([r.id])} />
  const toggle = (f, open) => { setFolderOpen(f, open); setOpenF(o => ({ ...o, [f.toLowerCase()]: open })) }
  const list = rows => <div className="list menu-list" style={{ marginBottom: 14 }}>{rows.map(row)}</div>
  const favs = routines.filter(isFavRoutine)
  return <>
    {all.length > ROUTINE_SEARCH_MIN && <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder={t('Search')} aria-label={t('Search')} style={{ marginBottom: 10 }} />}
    {searching && !routines.length && <p className="muted small">{t('No match')}</p>}
    {favs.length > 0 && list(favs)}
    {groupRoutines(routines.filter(r => !isFavRoutine(r))).map(g => {
      if (!g.routines.length) return null
      if (!g.folder) return <Fragment key="loose">{list(g.routines)}</Fragment>
      const open = searching || (openF[g.folder.toLowerCase()] ?? folderOpen(g.folder))
      return <div key={'f' + g.folder} className="plan-folder-sect" data-folder={g.folder}>
        <button type="button" className="plan-folder" aria-expanded={open} onClick={() => toggle(g.folder, !open)}>
          <Icon name="folder" /><span className="grow">{g.folder}</span><span className="n">{g.routines.length}</span>
          <Icon name="chevronRight" className="chev" />
        </button>
        {open && list(g.routines)}
      </div>
    })}
  </>
}

function StartPicker({ close }) {
  const st = useStore(s => s.S)
  const today = todayISO()
  const sessions = daySessionsStatus(st, today).filter(x => x.routines.length)
  const planned = new Set(sessions.flatMap(x => x.ids))
  // Starred routines first (lib/routine-favs.js, #327), each half in Plan's order.
  const others = favRoutinesFirst((st.routines || []).filter(r => !planned.has(r.id)))
  const go = ids => { close(); startOrPreview(ids) }
  const nameOf = s => deriveSessionName(s.routines.map(r => r.name))
  const firstOpen = sessions.find(x => !x.done)
  const left = leftoversBefore(st, today, firstOpen ? firstOpen.ids : [])
  return <>
    <h3 style={{ marginBottom: 2 }}>{t('What are we training?')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {sessions.length ? t('Today is {0}. Or pick anything else.', sessions.map(nameOf).join(', ')) : t('Rest day, but no one’s stopping you.')}
    </div>
    {left && <div className="list menu-list" style={{ marginBottom: 14 }}>
      <Row icon="history" iconTint="var(--orange)" title={tn('Start with the {0} exercise you didn’t get to', 'Start with the {0} exercises you didn’t get to', left.ex.length)}
        subtitle={leftFrom(left) + (firstOpen ? ' · ' + t('then {0}', nameOf(firstOpen)) : '')} accessory="chevron"
        onClick={() => { close(); startWithLeftovers(left, firstOpen ? firstOpen.ids : []) }} />
    </div>}
    {sessions.length > 0 && <>
      <h4 className="sec">{t('Today')} · {t(DAYN[new Date(today + 'T12:00:00').getDay()])}</h4>
      <div className="list menu-list start-today" style={{ marginBottom: 14 }}>
        {sessions.map((s, i) => <Row key={s.ids.join('+')} icon={s.done ? 'checkCircle' : glyphOf(s.routines[0].emoji)}
          iconTint={s.done ? 'var(--green)' : 'var(--acc)'} title={nameOf(s)}
          subtitle={s.done ? t('Done today. Again?') : exCount(s.routines.reduce((n, r) => n + (r.ex || []).length, 0))}
          accessory="chevron" className={!s.done && i === sessions.findIndex(x => !x.done) ? 'start-first' : ''}
          onClick={() => go(s.ids)} />)}
      </div>
    </>}
    {others.length > 0 && <>
      <h4 className="sec">{sessions.length ? t('Other routines') : t('Your routines')}</h4>
      <PickerRoutines routines={others} go={go} />
    </>}
    <div className="list menu-list" style={{ marginBottom: 14 }}>
      <Row icon="shuffle" title={t('Freestyle workout (pick as you go)')} accessory="chevron" onClick={() => { close(); startFlow([]) }} />
    </div>
    <div className="list menu-list start-log" style={{ marginBottom: 14 }}>
      <Row icon="figureRun" iconTint="var(--blue)" title={t('Log an activity')} subtitle={t('A run, a ride, a match')} accessory="chevron"
        onClick={() => { close(); activitySheet({ day: today }) }} />
      <Row icon="sparkles" iconTint="var(--teal)" title={t('Log recovery')} subtitle={t('Sauna, ice bath, massage, mobility')} accessory="chevron"
        onClick={() => { close(); recoverySheet({ day: today }) }} />
    </div>
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}
export const startPickerSheet = () => ui().openSheet(close => <StartPicker close={close} />)

/* ---------- the preview (#976) ---------- */
// What the session will put on screen, built the way Start builds it (lib/session-merge.js), so
// the weights shown are the ones you will get: each exercise with its work sets, and the warm-ups
// counted. Nothing is started or stored until Start.
function setsLine(entry, speedUnit) {
  const sets = entry.sets || []
  const work = sets.filter(s => !isWarmupRow(s))
  const warm = sets.length - work.length
  const labels = work.map(s => setLabel(entry.id, s, entry.target, speedUnit))
  const same = labels.length > 0 && labels.every(l => l === labels[0])
  // A per-side hold is a left and a right row per set (buildSets): 3 × 0:45 per side is 3 sets,
  // not 6 (QA 1.4.7), and says it is per side, as the finish summary does.
  const perSide = work.some(s => s.side === 'L' || s.side === 'R')
  const n = perSide ? setsFromRows({ ...entry.target, id: entry.id }, labels.length) : labels.length
  const body = !labels.length ? '' : same ? `${tn('{0} set', '{0} sets', n)} · ${labels[0]}${perSide ? ' · ' + t('per side') : ''}` : labels.join(', ')
  return [body, warm ? t('warm-ups: {0}', String(warm)) : ''].filter(Boolean).join(' · ')
}

// The superset an exercise is done in, by its name or "Superset", as the workout card says it; ''
// for one done on its own. A group is neighbours sharing a tag (lib/circuit.js).
function supersetOf(entries, i) {
  const sg = entries[i]?.sg
  if (sg == null || sg === '' || (entries[i - 1]?.sg !== sg && entries[i + 1]?.sg !== sg)) return ''
  return entries[i].target?.sgName || t('Superset')
}

function Preview({ ids, close }) {
  const st = useStore(s => s.S)
  const built = useMemo(() => buildCombinedEntries(st, ids), [st, ids])
  const name = built.routines.length ? deriveSessionName(built.routines.map(r => r.name)) : t('Freestyle')
  const speedUnit = speedUnitOf(st)
  const tired = useMemo(() => isOn(st, 'health') && st.recoveryHint !== false ? overAndTired(st, built.routines.flatMap(r => r.ex || [])) : [], [st, built])
  const stalled = useMemo(() => plateaus(st).find(p => built.routines.some(r => (r.ex || []).some(x => x.id === p.exId))), [st, built])
  const last = useMemo(() => lastDoneOf(st, built.routineIds), [st, built])
  // #2014: with two or more gyms, the one this session runs at; applied at Start, like the
  // workout header's switch (switchGym), so backing out changes nothing.
  const gyms = gymsOf(st)
  const nowGym = activeGym(st)
  const [gymId, setGymId] = useState(null)
  const chosen = gyms.find(g => g.id === gymId) || nowGym
  // A workout may have begun while the preview was open (the watch, another start): never replace it.
  const start = () => {
    close()
    if (useStore.getState().S.active) { navToWorkout(); return }
    if (chosen && chosen.id !== nowGym?.id) useStore.getState().update(s => { switchGym(s, chosen.id) })
    startFlow(built.routineIds)
  }
  // Optional 5-8 min warm-up from today's muscles (lib/warmup-plan.js), then the same start. Never logged.
  // The plan is worked out inside the lazy player, so none of it is on the startup path.
  const exIds = built.routines.flatMap(r => (r.ex || []).map(x => x.id))
  const warm = () => { close(); ui().openSheet(c => <Suspense fallback={null}><WarmupPlayer exIds={exIds} close={c} onDone={start} /></Suspense>) }
  const other = () => { close(); startPickerSheet() }
  const more = () => menuSheet({ items: [{ icon: 'swap', label: t('Choose a different workout'), onClick: other }] })
  const pickGym = () => menuSheet({ title: t('Gym'), items: gyms.map(g => ({ icon: 'house', label: gymLabel(g), on: g.id === chosen?.id, onClick: () => setGymId(g.id) })) })
  const sets = totalWorkSets(built.entries)
  return <>
    <div className="sp-head">
      <div className="sp-head-m">
        <h3 className="sp-title">{name}</h3>
        <div className="sp-last">{last ? t('Last time: {0}', fmtDaysAgo(last)) : t('Never done')}</div>
      </div>
      <button type="button" className="iconbtn" aria-label={t('More')} onClick={more}><Icon name="more" /></button>
    </div>
    <div className="sp-card">
      <div className="sp-cell"><b>{sets}</b><span>{t('Sets')}</span></div>
      <div className="sp-cell"><b>{t('~{0} min', previewMinutes(built.entries))}</b><span>{t('Duration')}</span></div>
      <div className="sp-cell sp-cell-map"><MiniBodyMap routines={built.routines} body={st.body} /></div>
    </div>
    {gyms.length > 1 && <div className="list menu-list sp-gym">
      <Row icon="house" title={t('Gym')} value={chosen ? gymLabel(chosen) : t('Pick a gym')} accessory="chevron" onClick={pickGym} />
    </div>}
    {built.entries.length
      ? <ol className="list preview-list sp-list" aria-label={t('In this workout')}>
        {built.entries.map((e, i) => {
          const ex = exOr(e.id)
          // Its picture, as the library and the routine editor show it (#1856): a still, or the
          // plain tile for an exercise without one. Decoration beside the name, nothing to tap.
          return <li key={e.id + ':' + i} className="lrow">
            <Thumb ex={ex} />
            <span className="lrow-m">
              <span className={'lrow-t ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
              <span className="lrow-s">{[supersetOf(built.entries, i), setsLine(e, speedUnit) || t('Pick sets as you go')].filter(Boolean).join(' · ')}</span>
            </span>
          </li>
        })}
      </ol>
      : <div className="muted small" style={{ margin: '12px 0 16px' }}>{t('No exercises in it yet. You can add them once it runs.')}</div>}
    {tired.length > 0 && <div className="muted small" role="note" style={{ marginBottom: 12 }}>{fatigueWarningText(tired[0])}</div>}
    {stalled && <div className="muted small" role="note" style={{ marginBottom: 12 }}>{t('{0} has stalled for {1} weeks', EXIDX[stalled.exId] ? exerciseNameText(EXIDX[stalled.exId]) : stalled.exId, stalled.weeks)}</div>}
    <div className="sp-bar">
      <Button variant="primary" icon="play" onClick={start}>{t('Start {0}', name)}</Button>
      {built.entries.length > 0 && <Button variant="ghost" icon="sunrise" className="sp-warm" onClick={warm}>{t('Warm up first')}</Button>}
    </div>
  </>
}
export const previewSheet = ids => ui().openSheet(close => <Preview ids={[].concat(ids || [])} close={close} />)
