// The long-press preview (lib/context-preview.js loads this on the first hold): the screen behind
// dims and blurs, the pressed exercise or routine lifts into a card, and the actions it already
// has elsewhere sit in a short menu under it. A tap outside, a swipe down or Escape closes it.
// It is an extra: every action here is also on the row's own buttons, its sheet or its page,
// which stay the way in for a keyboard and a screen reader.
import './ContextPreview.css'

// What the preview reads comes from sheets.jsx (its previewKit, handed over by
// lib/context-preview.js) rather than from imports: imported here, each of those modules would be
// listed as this chunk's preload and pulled apart from the startup chunk it lives in.
let isFav, toggleFav, bestSetFor, MUSCLE_NAME, glyphOf, speedUnitOf, nav, Thumb, isCustomEx, exOr, setLabel, exLine, viewTarget, exUnitOf, haptic, Icon, useStore, useUI, t, exerciseNameFor, exerciseNameClass, exerciseNameText, fmtDaysAgo, useEffect, useRef, useState, addToRoutineSheet, exerciseDetailSheet, duplicateExercise, startFlow, shareRoutineSheet
/** Take the kit (once, before the first preview). */
export function takeKit(k) {
  ({ isFav, toggleFav, bestSetFor, MUSCLE_NAME, glyphOf, speedUnitOf, nav, Thumb, isCustomEx, exOr, setLabel, exLine, viewTarget, exUnitOf, haptic, Icon, useStore, useUI, t, exerciseNameFor, exerciseNameClass, exerciseNameText, fmtDaysAgo, useEffect, useRef, useState, addToRoutineSheet, exerciseDetailSheet, duplicateExercise, startFlow, shareRoutineSheet } = k)
}

const OUT_MS = 160
const SWIPE_CLOSE = 70
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

let current = null // one preview at a time

/** The overlay itself: `card` on top, `actions` ({ icon, label, onClick, danger, disabled }) under it. */
export function ContextPreview({ label, card, actions, close }) {
  const [out, setOut] = useState(false)
  const [dy, setDy] = useState(0)
  const panel = useRef(null)
  const drag = useRef(null)
  const shut = then => {
    if (out) return
    setOut(true)
    setTimeout(() => { close(); then?.() }, reduced() ? 0 : OUT_MS)
  }
  useEffect(() => {
    const before = document.activeElement
    panel.current?.querySelector('.cxp-act:not([disabled])')?.focus({ preventScroll: true })
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); shut() }
      // Tab stays inside, the way a sheet keeps it.
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll('button:not([disabled])')]
        if (!f.length) return
        const i = f.indexOf(document.activeElement)
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
      }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); try { before?.focus?.({ preventScroll: true }) } catch { /* gone */ } }
  }, [])
  // A swipe down on the card or the menu follows the finger and closes past SWIPE_CLOSE.
  const down = e => { drag.current = { id: e.pointerId, y: e.clientY } }
  const move = e => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setDy(Math.max(0, e.clientY - d.y))
  }
  const up = () => {
    if (!drag.current) return
    drag.current = null
    if (dy > SWIPE_CLOSE) shut(); else setDy(0)
  }
  return <div className={'cxp' + (out ? ' is-out' : '')} role="presentation">
    <div className="cxp-scrim" data-testid="cxp-scrim" onClick={() => shut()} />
    <div className="cxp-panel" ref={panel} role="dialog" aria-modal="true" aria-label={label}
      style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="cxp-card">{card}</div>
      <div className="cxp-menu" role="group">
        {actions.filter(Boolean).map(a => a.items
          ? <SubMenu key={a.label} a={a} shut={shut} />
          : <button key={a.label} type="button" disabled={a.disabled}
            className={'cxp-act' + (a.danger ? ' danger' : '')} onClick={() => shut(a.onClick)}>
            <span className="cxp-act-t">{a.label}</span><Icon name={a.icon} />
          </button>)}
      </div>
    </div>
  </div>
}

// An action that opens in place into its choices ("Superset with…" then the session's other
// exercises), rather than a second sheet over the first. `items`: [{ label, sub, onClick }].
function SubMenu({ a, shut }) {
  const [open, setOpen] = useState(false)
  const list = a.items.filter(Boolean)
  return <div className={'cxp-sub-wrap' + (open ? ' open' : '')}>
    <button type="button" className="cxp-act" aria-expanded={open} disabled={a.disabled || !list.length}
      onClick={() => setOpen(o => !o)}>
      <span className="cxp-act-t">{a.label}</span><Icon name={open ? 'chevronUp' : 'chevronDown'} />
    </button>
    {open && <div className="cxp-subs" role="group" aria-label={a.label}>
      {list.map(it => <button key={it.key || it.label} type="button" className="cxp-act cxp-subact" onClick={() => shut(it.onClick)}>
        <span className="cxp-act-t">{it.label}{it.sub && <span className="cxp-act-s">{it.sub}</span>}</span>
      </button>)}
    </div>}
  </div>
}

/** Open a preview over the page, as a bare sheet (Modals.jsx 'viewer'): the back button closes
 *  it like any sheet. Returns its close. */
export function openPreview(props) {
  current?.()
  let open = true
  const h = useUI.getState().openSheet(close => {
    const done = () => { if (open) { open = false; if (current === shut) current = null; close() } }
    return <ContextPreview {...props} close={done} />
  }, { kind: 'viewer' })
  const shut = () => { if (open) { open = false; current = null; h.close() } }
  current = shut
  return shut
}

const S = () => useStore.getState().S
const update = fn => useStore.getState().update(fn)
const toast = (msg, o) => useUI.getState().toast?.(msg, o)

// The newest day a saved workout used this routine (the Start sheet's lib/routine-preview.js
// lastDoneOf, kept here so the preview adds no startup chunk).
const lastDone = (st, id) => {
  let best = null
  for (const w of st?.workouts || []) {
    const ids = [].concat(Array.isArray(w?.routineIds) ? w.routineIds : w?.routineId ?? [])
    if (w?.d && ids.includes(id) && (!best || w.d > best)) best = w.d
  }
  return best
}

function ExerciseCard({ ex }) {
  const st = useStore(s => s.S)
  const best = bestSetFor(st, ex.id)
  const muscle = MUSCLE_NAME[ex.tg] || ex.tg || ex.bp
  return <>
    <div className="cxp-head">
      <Thumb ex={ex} />
      <div className="cxp-title">
        <h3 className={'cxp-name ' + exerciseNameClass(ex)}>{isFav(st, ex.id) && <Icon name="starFill" className="fav-star" />}{exerciseNameFor(ex)}</h3>
        <div className="cxp-sub capitalize">{[muscle && t(muscle), ex.eq && t(ex.eq)].filter(Boolean).join(' · ')}</div>
      </div>
    </div>
    <div className="cxp-line">{best
      ? <><span className="cxp-k">{t('Best set')}</span> {setLabel(ex.id, best.set, best.target, speedUnitOf(st))} <span className="dim">· {fmtDaysAgo(best.d)}</span></>
      : <span className="dim">{t('Best set: nothing logged this way yet')}</span>}</div>
  </>
}

export function openExercisePreview(ex, onAdd) {
  try { haptic('light') } catch { /* no buzzer */ }
  const fav = isFav(S(), ex.id)
  return openPreview({
    label: exerciseNameText(ex),
    card: <ExerciseCard ex={ex} />,
    actions: [
      onAdd && { icon: 'plus', label: t('Add'), onClick: onAdd },
      { icon: 'plusCircle', label: t('Add to my plan'), onClick: () => addToRoutineSheet(ex) },
      { icon: fav ? 'starFill' : 'star', label: fav ? t('Remove from favourites') : t('Add to favourites'), onClick: () => {
        let on = false
        update(s => { on = toggleFav(s, ex.id) })
        toast(on ? t('Added to favourites') : t('Removed from favourites'))
      } },
      { icon: 'info', label: t('Details'), onClick: () => exerciseDetailSheet(ex) },
      !ex.missing && { icon: 'copy', label: isCustomEx(ex) ? t('Duplicate') : t('Make a custom copy'), onClick: () => duplicateExercise(ex) },
    ],
  })
}

function RoutineCard({ r }) {
  const st = useStore(s => s.S)
  const last = lastDone(st, r.id)
  return <>
    <div className="cxp-head">
      <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
      <div className="cxp-title">
        <h3 className="cxp-name">{r.name}</h3>
        <div className="cxp-sub">{last ? t('Last time: {0}', fmtDaysAgo(last)) : t('Never done')}</div>
      </div>
    </div>
    {r.ex.length > 0 && <ul className="cxp-list">
      {r.ex.slice(0, 8).map((e, i) => <li key={i}>
        <span className={'cxp-ex ' + exerciseNameClass(exOr(e.id))}>{exerciseNameFor(exOr(e.id))}</span>
        <span className="cxp-ex-l dim">{exLine(viewTarget(st, e.id, e), exUnitOf(st, e.id), speedUnitOf(st))}</span>
      </li>)}
      {r.ex.length > 8 && <li className="dim">+{r.ex.length - 8}</li>}
    </ul>}
  </>
}

export function openRoutinePreview(r, { edit, duplicate, remove } = {}) {
  try { haptic('light') } catch { /* no buzzer */ }
  return openPreview({
    label: r.name,
    card: <RoutineCard r={r} />,
    actions: [
      { icon: 'play', label: t('Start'), disabled: !r.ex.length, onClick: () => startFlow([r.id]) },
      { icon: 'pencil', label: t('Edit'), onClick: edit || (() => nav('/plan/r/' + r.id)) },
      duplicate && { icon: 'copy', label: t('Duplicate'), onClick: duplicate },
      { icon: 'share', label: t('Share'), disabled: !r.ex.length, onClick: () => shareRoutineSheet(r) },
      remove && { icon: 'trash', label: t('Delete'), danger: true, onClick: remove },
    ],
  })
}

// The exercise you are doing, held in the workout: what you would want mid-session (superset it
// with another, replace it, note it, take it out), not the library's favourites and plans.
// The workout builds `actions` itself, since only it knows the session.
export function openWorkoutExercisePreview(ex, { sub, line, actions }) {
  try { haptic('light') } catch { /* no buzzer */ }
  return openPreview({
    label: exerciseNameText(ex),
    card: <>
      <div className="cxp-head">
        <Thumb ex={ex} />
        <div className="cxp-title">
          <h3 className={'cxp-name ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
          {sub && <div className="cxp-sub">{sub}</div>}
        </div>
      </div>
      {line && <div className="cxp-line">{line}</div>}
    </>,
    actions,
  })
}
