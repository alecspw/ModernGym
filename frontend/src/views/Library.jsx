import { laddersSheet } from '../components/Ladders.jsx'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { searchWithBrands } from '../lib/brand-search.js'
import EquipIcon from '../components/EquipIcon.jsx'
import { EXDB, BODYPARTS, allExercises, byCategories, byEquipment, togglePick, warmSearch, similarExercises } from '../lib/exercises.ts'
import { MUSCLE_NAME } from '../lib/muscles.ts'
import { activeProfile, exAvailable } from '../lib/equipment.js'
import { groupEquipment } from '../lib/equipment-groups.ts'
import { byMuscles, byShow, countBy, showContext } from '../lib/library-filters.ts'
import { NotHereButton } from '../components/MachinePicker.jsx'
import { bestWeightFor } from '../lib/history.ts'
import { aliasSnapshot } from '../lib/exercise-aliases.js'
import { fmtNum, exCount, exerciseNameText, capFirst } from '../lib/format.ts'
import { t, tn, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { tnf } from '../lib/i18n-core.ts'
import { said } from '../lib/a11y-name.js'
import { Thumb } from '../components/Media.jsx'
import { exerciseDetailSheet, addToRoutineSheet, customExSheet, exercisePeekSheet, useHoldToPeek, menuSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import SyncIcon from '../components/SyncIcon.jsx'
import ExerciseViewToggle from '../components/ExerciseViewToggle.jsx'
import GymHiddenLine from '../components/GymHiddenLine.jsx'
import { Button } from '../components/ui.jsx'
import { useRevealActiveChip } from '../lib/use-sheet-keyboard.js'
import { useAutoMore } from '../lib/use-auto-more.js'
import { isFav, sortFavouritesFirst, sortYoursFirst, usageOf } from '../lib/favourites.js'
import { libraryOn } from '../lib/shared-api.js'
import { isOn } from '../lib/modules.js'
import { groupByBodyPart } from '../lib/body-part-groups.js'
import './Library.css'

// Rows far from the screen skip layout and paint (the list pages in as it is scrolled, so it can grow
// long); the size is remembered once a row has been seen, so the scrollbar and scroll restoration hold.
const OFFSCREEN_ROW = { contentVisibility: 'auto', containIntrinsicSize: 'auto 64px' }
// The catalogue's "(male)" / "(female)" tags are about the demo figure, not the move (as in the warm-up).
const MALE_TAG = /\s*\((fe)?male\)/i
const OFFSCREEN_CARD = { contentVisibility: 'auto', containIntrinsicSize: 'auto 210px' }

export default function Library() {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  // The server's community library (views/Community.jsx), where it has one.
  const community = useStore(s => libraryOn(s.config, s.user)) && isOn(S, 'community')
  const [q, setQ] = useState('')
  // The filters stay as you left them while the app is open (LAST below); Home's rest-day
  // suggestion still arrives with its own kinds: navigate('/library', { state: { cat } }).
  const [bp, setBp] = useState(() => LAST.bp)
  // Several picks each (Discord): cables or dumbbells, strength or stretching.
  const [eq, setEq] = useState(() => LAST.eq)
  const [cat, setCat] = useState(() => (Array.isArray(loc.state?.cat) ? loc.state.cat : LAST.cat))
  // The target muscle and the quick picks (favourites, your own, done before): lib/library-filters.ts
  const [mu, setMu] = useState(() => LAST.mu)
  const [show, setShow] = useState(() => LAST.show)
  useEffect(() => { LAST = { bp, eq, cat, mu, show } }, [bp, eq, cat, mu, show])
  const ctx = useMemo(() => showContext(S), [S.favEx, S.customEx, S.workouts])
  const [showAll, setShowAll] = useState(false)   // ignore the active equipment profile for this session
  const [shown, setShown] = useState(40)
  const bpStrip = useRef(null)
  const moreRef = useAutoMore(() => setShown(s => s + 40))
  const profile = activeProfile(S)
  // Your own exercises, counted the way the list below shows them (allExercises puts every
  // custom entry in front of the catalogue; deleting one removes it from customEx outright).
  const ownCount = (S.customEx || []).filter(c => c && c.id).length
  // The search words of every exercise, built while the phone is idle before the first letter.
  useEffect(() => { warmSearch(allExercises(useStore.getState().S)) }, [])
  // By name, and by the machine brand you gave it at a gym (#1082, lib/brand-search.js).
  // Searched on the deferred query so a keystroke never waits for it; memoised on what it reads.
  const qLate = useDeferredValue(q)
  const inPart = useMemo(() => searchWithBrands(allExercises(S).filter(e => !bp || e.bp === bp), S, qLate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qLate, bp, S.customEx, S.exGym, S.workouts, aliasSnapshot()])
  // Kind of exercise (strength, stretching, cardio...), the same fallback as equipment below: a
  // choice the search or body part has narrowed away is ignored for now, never a dead end.
  const { on: showOn, list: picked } = byShow(inPart, show, ctx)
  const { on: catOn, list: base } = byCategories(picked, cat)
  const eqFiltered = (profile && !showAll) ? base.filter(e => exAvailable(S, e)) : base
  // What a search found that the gym leaves out, counted under the results.
  const gymHidden = q.trim() ? base.length - eqFiltered.length : 0
  // An equipment pick the search narrowed away is dropped for this view, so you never hit a dead end.
  const { on: muOn, list: muList } = byMuscles(eqFiltered, mu)
  const { on: eqOn, list: narrowedList } = byEquipment(muList, eq)
  // Favourites float to the top of whatever the filters left (issue #6), the rest keeps its order;
  // while searching, the exercises you have logged or planned follow right after them.
  const usage = useMemo(() => (q.trim() ? usageOf(S) : null), [q, S.routines, S.workouts])
  const f = usage ? sortYoursFirst(narrowedList, S, usage) : sortFavouritesFirst(narrowedList, S)
  useRevealActiveChip(bpStrip, bp)
  // Type and equipment live in the Filters sheet (P7). It works out its own options from the same
  // search and body part, so a choice it offers is never a dead end either.
  const sheetOn = catOn.length + eqOn.length + muOn.length + showOn.length
  // Every section's options and counts, each counted over what the sections before it leave, so a
  // number on a chip is what you get by tapping it. `total` is the list the sheet would show.
  const filtersFor = F => {
    const sh = byShow(inPart, F.show, ctx)
    const showN = Object.fromEntries(sh.opts.map(p => [p, byShow(inPart, [p], ctx).list.length]))
    const by = byCategories(sh.list, F.cat)
    const pool = (profile && !showAll) ? by.list.filter(x => exAvailable(S, x)) : by.list
    const m = byMuscles(pool, F.mu)
    const ex = byEquipment(m.list, F.eq)
    return { showOpts: sh.opts, showOn: sh.on, showN, catOpts: by.opts, catOn: by.on, catN: countBy(sh.list, x => x.cat),
      muOpts: m.opts, muOn: m.on, muN: countBy(pool, x => x.tg), eqOpts: ex.opts, eqOn: ex.on, eqN: countBy(m.list, x => x.eq), total: ex.list.length }
  }
  const openFilters = () => useUI.getState().openSheet(close => <LibraryFilters close={close} F={{ cat, eq, mu, show }} filtersFor={filtersFor}
    onChange={F => { setCat(F.cat); setEq(F.eq); setMu(F.mu); setShow(F.show); setShown(40) }} />)
  // A live count at the end of the search field while a search or filter narrows the list
  // (idea and first version: GitLab !31) — how many are left, before scrolling to find out.
  const narrowed = !!(q.trim() || bp || eqOn.length || catOn.length || muOn.length || showOn.length)
  // Close but not exact (a typo too many, most of the words, a similar name), under the results
  // once they are all on screen, so a search almost never ends on "No match".
  // Worked out a beat behind the typing (useDeferredValue): the list itself never waits for it.
  const [holdBind, holdUsed] = useHoldToPeek(e => exercisePeekSheet(e)) // long press: the quick look
  const similar = q.trim() && qLate === q && f.length <= shown
    ? similarExercises(allExercises(S).filter(e => (!bp || e.bp === bp) && (!profile || showAll || exAvailable(S, e))), q, f, f.length ? 12 : 30)
    : []
  // Body part sections (⋯ → Group by body part), over the same searched and filtered list. Paged
  // like the flat list: the first `shown` exercises in section order, so a long list stays light.
  const grouped = !!S.libraryGroup
  let left = shown
  const sections = grouped ? groupByBodyPart(f).map(g => {
    const items = g.items.slice(0, Math.max(0, left)); left -= items.length
    return { ...g, items, total: g.items.length }
  }).filter(g => g.items.length) : null
  const row = e => {
    const best = bestWeightFor(S, e.id)
    // The row is not a button: its name is, stretched over the row (.tap-main), with Add to my plan
    // a sibling above it (card dismiss pass), so neither tap can land on the other.
    return <div key={e.id} className="item tap-host" style={S.exerciseView === 'cards' ? OFFSCREEN_CARD : OFFSCREEN_ROW}>
      <Thumb ex={e} />
      <button type="button" className="grow item-open tap-main" data-peek aria-haspopup="dialog" {...holdBind(e)} onClick={() => { if (!holdUsed()) exerciseDetailSheet(e) }}><span className={`tt ${exerciseNameClass(e)}`}>{isFav(S, e.id) && <Icon name="starFill" className="fav-star" />}<bdi>{exerciseNameText(e).replace(MALE_TAG, '')}</bdi></span><span className="ss capitalize">{t(MUSCLE_NAME[e.tg] || e.tg || e.bp)} · {t(e.eq)}</span></button>
      {best > 0 && <span className="tag acc">{fmtNum(best)}</span>}
      {/* "Not at my gym" (#923): this machine off the active gym's list, with Undo. */}
      {profile && !showAll && <NotHereButton profile={profile} ex={e} />}
      {/* a quiet trailing button (P7): the accent stays on the one action of the screen */}
      <button type="button" className="iconbtn lib-add" aria-label={t('Add “{0}” to my plan', said(exerciseNameText(e)))} title={t('Add to my plan')}
        onClick={() => addToRoutineSheet(e)}><Icon name="plus" /></button>
    </div>
  }

  return <>
    {/* Two header buttons where there were three pills and a row (unslop 2026-12-17): + creates an
        exercise, ⋯ holds the other ways in, By muscle, Ladders (bodyweight skill chains, easiest to
        hardest, components/Ladders.jsx) and Community. */}
    <div className="hdr lib-hdr"><div><h1>{t('Exercises')}</h1></div>
      <div className="hdr-actions"><SyncIcon />
        <button type="button" className="iconbtn" data-tour="lib-new" aria-label={t('Create your own exercise')} aria-haspopup="dialog"
          onClick={() => customExSheet(null, ex => exerciseDetailSheet(ex), q.trim())}><Icon name="plus" /></button>
        <button type="button" className="iconbtn lib-more" aria-label={t('More')} aria-haspopup="dialog" onClick={() => menuSheet({
          items: [
            { icon: 'list', label: grouped ? t('Show as one list') : t('Group by body part'), onClick: () => { useStore.getState().update(s => { s.libraryGroup = !grouped }); setShown(40) } },
            { icon: 'figureStrength', label: t('By muscle'), onClick: () => nav('/muscles') },
            { icon: 'stairs', label: t('Ladders'), onClick: laddersSheet },
            ...(community ? [{ icon: 'globe', label: t('Community'), onClick: () => nav('/community') }] : []),
          ],
        })}><Icon name="more" /></button>
      </div>
      <div className="sub lib-count">{ownCount
        ? tn('{1} animated exercises + 1 of your own', '{1} animated exercises + {0} of your own', ownCount, EXDB.length)
        : t('{0} exercises with animations', EXDB.length)}</div>
    </div>
    <div className="search-row" data-tour="lib-search" style={{ marginBottom: 10 }}><div className={'search' + (narrowed ? ' has-count' : '') + (q ? ' has-clear' : '')}><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
      <input className="input" placeholder={t('Search…')} value={q} onChange={e => { setQ(e.target.value); setShown(40) }} />
      {narrowed && <span className="search-count" role="status" aria-label={exCount(f.length)}>{fmtNum(f.length)}</span>}
      {q && <button className="clear" onClick={() => { setQ(''); setShown(40) }} aria-label={t('Clear')}><Icon name="xmark" /></button>}</div>
      <ExerciseViewToggle /></div>
    {profile && <div className="small dim row" style={{ margin: '-4px 2px 10px', gap: 6, alignItems: 'center' }}>
      <Icon name="kettlebell" style={{ fontSize: 'var(--fs-footnote)' }} />
      {showAll ? t('Showing all equipment') : t('Showing what you have in "{0}"', profile.name)}
      <button className="chip nocap" style={{ marginInlineStart: 'auto', padding: '3px 10px', fontSize: 'var(--fs-caption)' }} onClick={() => setShowAll(v => !v)}>
        {showAll ? t('Filter by "{0}"', profile.name) : t('Show all equipment')}
      </button>
    </div>}
    {/* One row of filters (redesign 1.4.5, P7), where there were three: Filters opens the sheet with
        the kind of exercise and the equipment, any choice made there sits beside it as a chip you
        can clear, then the body parts. Nothing is filled while nothing is chosen, and a chosen chip
        is a neutral fill, not the accent. Tapping the chosen body part again shows them all (the
        old "All" chip). Changing body part keeps the equipment filter (issue #71): the eqOn
        fallback above drops it only for the current view if the new body part has nothing under
        it, without forgetting the choice. */}
    <div className="chips lib-filters" data-tour="lib-filters" ref={bpStrip}>
      <button type="button" className={'chip nocap ichip lib-fbtn' + (sheetOn ? ' on' : '')} aria-haspopup="dialog" onClick={openFilters}>
        <Icon name="slider" />{t('Filters')}{sheetOn ? <span className="lib-fn">{sheetOn}</span> : null}
      </button>
      {showOn.map(x => <button key={'s' + x} type="button" className="chip on ichip" aria-label={t('Clear') + ': ' + showLabel(x)} onClick={() => { setShow(v => v.filter(y => y !== x)); setShown(40) }}>{showLabel(x)}<Icon name="xmark" /></button>)}
      {muOn.map(x => <button key={'m' + x} type="button" className="chip on ichip" aria-label={t('Clear') + ': ' + muscleLabel(x)} onClick={() => { setMu(v => v.filter(y => y !== x)); setShown(40) }}>{muscleLabel(x)}<Icon name="xmark" /></button>)}
      {catOn.map(x => <button key={'c' + x} type="button" className="chip on ichip" aria-label={t('Clear') + ': ' + t(x)} onClick={() => { setCat(c => c.filter(y => y !== x)); setShown(40) }}>{capFirst(t(x))}<Icon name="xmark" /></button>)}
      {eqOn.map(x => <button key={'e' + x} type="button" className="chip on ichip" aria-label={t('Clear') + ': ' + t(x)} onClick={() => { setEq(e => e.filter(y => y !== x)); setShown(40) }}>{capFirst(t(x))}<Icon name="xmark" /></button>)}
      {BODYPARTS.map(b => <button key={b} className={'chip' + (bp === b ? ' on ichip' : '')} aria-pressed={bp === b}
        onClick={() => { setBp(bp === b ? '' : b); setShown(40) }}>{capFirst(t(b))}{bp === b && <Icon name="xmark" />}</button>)}
    </div>
    {sections && sections.map(g => <section key={g.group} className="lib-group" aria-label={capFirst(t(g.group))}>
      <h4 className="sec lib-group-h">{capFirst(t(g.group))}<span className="lib-group-n">{fmtNum(g.total)}</span></h4>
      <div className={'list lib-group-list' + (S.exerciseView === 'cards' ? ' ex-grid' : '')}>{g.items.map(row)}</div>
    </section>)}
    <div className={'list' + (S.exerciseView === 'cards' ? ' ex-grid' : '')}>
      {!sections && f.slice(0, shown).map(row)}
      {f.length === 0 && !similar.length && <div className="empty"><div className="ico"><Icon name="magnifier" /></div>{t('No match')}</div>}
      {f.length <= shown && <GymHiddenLine count={gymHidden} profile={profile} onShowAll={() => setShowAll(true)} />}
      {similar.length > 0 && <h4 className="sec similar-label">{f.length ? t('Similar exercises') : t('No exact match. These come close:')}</h4>}
      {similar.map(row)}
    </div>
    {f.length > shown && <><div style={{ height: 10 }} /><Button ref={moreRef} onClick={() => setShown(s => s + 40)}>{t('Show more')}</Button></>}
  </>
}


// The Library's Filters sheet (P7): the kind of exercise and the equipment, as wrapping chips. Every
// tap filters the list behind it at once; Done only closes.
function LibraryFilters({ close, F: init, filtersFor, onChange }) {
  const [F, setF] = useState(init)
  const [allMuscles, setAllMuscles] = useState(false)
  const r = filtersFor(F)
  const set = patch => { const nf = { ...F, ...patch }; setF(nf); onChange(nf) }
  const n = x => (x ? <span className="chip-n">{fmtNum(x)}</span> : null)
  const chip = (key, on, label, count, onClick, icon) => <button type="button" key={key} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>{icon}{label}{n(count)}</button>
  const eqChip = x => chip(x, r.eqOn.includes(x), capFirst(t(x)), r.eqN[x], () => set({ eq: togglePick(F.eq, x) }), <EquipIcon eq={x} />)
  const eqGroups = r.eqOpts.length > 8 ? groupEquipment(r.eqOpts) : []
  const eqGroupName = { body: t('Body weight & bands'), free: t('Free weights'), machines: t('Machines'), cardio: t('Cardio machines'), balls: t('Balls & recovery'), other: t('Other') }
  // The muscles: the ten with the most exercises, the rest one tap away; a chosen one always shows.
  const muShown = allMuscles ? r.muOpts : r.muOpts.filter((x, i) => i < 10 || r.muOn.includes(x))
  const any = r.catOn.length + r.eqOn.length + r.muOn.length + r.showOn.length > 0
  return <div className="lib-fsheet">
    <h3>{t('Filters')}</h3>
    {r.showOpts.length > 0 && <>
      <h4 className="sec">{t('Show')}</h4>
      <div className="chips wrap">{r.showOpts.map(x => chip(x, r.showOn.includes(x), showLabel(x), r.showN[x], () => set({ show: togglePick(F.show, x) }), <Icon name={SHOW_ICON[x]} />))}</div>
    </>}
    {r.muOpts.length > 1 && <>
      <h4 className="sec">{t('Target muscle')}</h4>
      <div className="chips wrap">
        {muShown.map(x => chip(x, r.muOn.includes(x), muscleLabel(x), r.muN[x], () => set({ mu: togglePick(F.mu, x) })))}
        {r.muOpts.length > 10 && <button type="button" className="chip nocap lib-fmore" onClick={() => setAllMuscles(v => !v)}>{allMuscles ? t('Fewer') : t('All muscles')}</button>}
      </div>
    </>}
    {r.catOpts.length > 1 && <>
      <h4 className="sec">{t('Exercise type')}</h4>
      <div className="chips wrap">{r.catOpts.map(x => chip(x, r.catOn.includes(x), capFirst(t(x)), r.catN[x], () => set({ cat: togglePick(F.cat, x) })))}</div>
    </>}
    {/* Equipment by kind (lib/equipment-groups.ts), one small heading per kind; a short list needs none. */}
    {r.eqOpts.length > 1 && <>
      <h4 className="sec">{t('Equipment')}</h4>
      {eqGroups.length < 2 && <div className="chips wrap">{r.eqOpts.map(eqChip)}</div>}
      {eqGroups.length > 1 && eqGroups.map(g => <div key={g.id} className="lib-eqgroup" role="group" aria-label={eqGroupName[g.id]}>
        <div className="lib-eqgroup-h">{eqGroupName[g.id]}</div>
        <div className="chips wrap">{g.items.map(eqChip)}</div>
      </div>)}
    </>}
    {/* The answer before you close: how many the choices leave, on the one button that closes. */}
    <div className="lib-ffoot">
      <Button variant="primary" onClick={close} disabled={!r.total}>{r.total ? tnf('Show {0} exercise', 'Show {0} exercises', r.total, fmtNum(r.total)) : t('No match')}</Button>
      {any && <Button variant="ghost" className="dim" onClick={() => set({ cat: [], eq: [], mu: [], show: [] })}>{t('Clear filters')}</Button>}
    </div>
  </div>
}

// While the app is open, the Exercises screen keeps the filters you left it with.
let LAST = { bp: '', eq: [], cat: [], mu: [], show: [] }
/** Back to no filters (tests, and a sign-out). */
export const resetLibraryFilters = () => { LAST = { bp: '', eq: [], cat: [], mu: [], show: [] } }
const SHOW_ICON = { favourites: 'starFill', mine: 'person', done: 'check' }
const showLabel = x => ({ favourites: t('Favourites'), mine: t('Your own'), done: t('Done before') }[x] || x)
const muscleLabel = x => capFirst(t(MUSCLE_NAME[x] || x))
