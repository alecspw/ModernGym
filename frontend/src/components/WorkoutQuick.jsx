// The live workout's quick bits (views/Workout.jsx only, so this rides in its lazy chunk):
// the rest as a row under the set that started it, the "Last time" chips with Fill, the small
// menu a held set number opens, the two-tab notes sheet and the three stat tiles at the top.
// Each piece that ticks subscribes to just what it shows, so the set list does not re-render
// once a second while a rest runs.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { fmtNum, fmtVol } from '../lib/format.ts'
import { fmtRest } from '../lib/duration.js'
import { haptic } from '../lib/haptics.js'
import { exOr } from '../lib/exercises.ts'
import { exerciseNameText } from '../lib/format.ts'
import { lastTimeChips, canFill, workRestSplit, REST_PRESETS } from '../lib/workout-glance.js'
import Icon from './Icon.jsx'
import NoteField from './NoteField.jsx'
import Elapsed from './Elapsed.jsx'
import CountUp from './CountUp.jsx'
import { Button } from './ui.jsx'
import './WorkoutQuick.css'

const clock = sec => Math.floor(Math.max(0, sec) / 60) + ':' + String(Math.max(0, sec) % 60).padStart(2, '0')
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- 2. the rest, inline under its set ---------- */

/** Whether the running rest belongs to this set: drawn here, not as the card above the sets. */
export const restRowFor = (tm, entryIdx, setIdx) => !!tm && tm.forIdx === entryIdx && tm.forSet === setIdx && !tm.ready && !tm.paused && tm.kind !== 'switch'

export function InlineRest({ entryIdx, setIdx }) {
  // Only the seconds left, and only for this row: every other row's selector stays null.
  const left = useUI(s => (restRowFor(s.timer, entryIdx, setIdx) && !(s.work || s.countIn) ? s.timer.left : null))
  const ref = useRef(null)
  const on = left != null
  // While it is on screen the floating rest bar steps aside, as it does for the rest card.
  useEffect(() => {
    const el = ref.current
    if (!on || !el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([e]) => document.body.classList.toggle('rest-card-on', !!e?.isIntersecting), { threshold: 0.6 })
    io.observe(el)
    return () => { io.disconnect(); document.body.classList.remove('rest-card-on') }
  }, [on])
  if (!on) return null
  const total = useUI.getState().timer?.total || 0
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  const { addRest, skipRest } = useUI.getState()
  return <div className="wq-rest" ref={ref} role="group" aria-label={t('Rest')}>
    <span className="wq-rest-bar" aria-hidden="true"><i style={{ transform: `scaleX(${frac})` }} /></span>
    <Icon name="timer" />
    <span className="wq-rest-t" role="timer" aria-live="off">{clock(left)}</span>
    <button type="button" className="wq-rest-b" aria-label={t('More time') + ', ' + t('{0} seconds', 30)} onClick={() => { haptic('light'); addRest(30) }}>+30s</button>
    <button type="button" className="wq-rest-b skip" onClick={() => { haptic('light'); skipRest() }}>{t('Skip rest')}</button>
  </div>
}

/* ---------- 3. "Last time" chips ---------- */

export function LastTimeChips({ last, sets, unit, onFill, say = x => x }) {
  const chips = lastTimeChips(last)
  if (!chips.length) return null
  const fillable = !!onFill && canFill(sets, last)
  return <div className="wq-last" role="group" aria-label={say(t('Last time'))}>
    <span className="wq-last-h">{t('Last time')}</span>
    <div className="wq-last-chips">
      {chips.map(c => <span key={c.key} className={'wq-chip' + (c.drop ? ' drop' : '')}>
        <b>{c.label}</b>{c.w > 0 ? fmtNum(c.w) + ' × ' + fmtNum(c.r) : fmtNum(c.r)}
      </span>)}
    </div>
    {fillable && <button type="button" className="wq-fill" aria-label={say(t('Fill in last time'))} title={t('Fill in last time') + ' (' + unit + ')'} onClick={() => { haptic('light'); onFill() }}>
      <Icon name="arrowDown" />{t('Fill')}</button>}
  </div>
}

/* ---------- 1. the held set number's small menu ---------- */

/** Press-and-hold on a control: `onHold` after 450 ms of a still finger, and the click that
 *  follows is swallowed. A plain tap stays a tap. Keyboard users have the tap's full menu. */
export function useHoldEl(onHold, ms = 450) {
  const st = useRef(null)
  const fired = useRef(false)
  const clear = () => { if (st.current) clearTimeout(st.current.id); st.current = null }
  useEffect(() => clear, [])
  return {
    onPointerDown: e => {
      if (e.button != null && e.button !== 0) return
      fired.current = false
      const el = e.currentTarget
      clear()
      st.current = { x: e.clientX, y: e.clientY, id: setTimeout(() => { st.current = null; fired.current = true; haptic('medium'); onHold(el) }, ms) }
    },
    onPointerMove: e => { if (st.current && Math.hypot(e.clientX - st.current.x, e.clientY - st.current.y) > 8) clear() },
    onPointerUp: clear,
    onPointerCancel: clear,
    onContextMenu: e => { if (fired.current || st.current) e.preventDefault() },
    onClickCapture: e => { if (fired.current) { fired.current = false; e.preventDefault(); e.stopPropagation() } },
  }
}

/** A small menu by an element: `items` [{ icon, label, onClick, danger, disabled }]. */
export function openAnchorMenu(anchor, items, label) {
  const list = items.filter(Boolean)
  if (!list.length || !anchor) return
  useUI.setState({ wqMenu: { rect: anchor.getBoundingClientRect(), items: list, label, back: anchor } })
}

export function AnchorMenu() {
  const m = useUI(s => s.wqMenu)
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  const close = (refocus = true) => { const back = useUI.getState().wqMenu?.back; useUI.setState({ wqMenu: null }); if (refocus) back?.focus?.({ preventScroll: true }) }
  useLayoutEffect(() => {
    if (!m || !ref.current) { setPos(null); return }
    const r = m.rect, h = ref.current.offsetHeight, w = ref.current.offsetWidth
    const vh = window.innerHeight, vw = window.innerWidth
    const below = r.bottom + 6 + h < vh - 8
    const left = Math.max(8, Math.min(vw - w - 8, document.documentElement.dir === 'rtl' ? r.right - w : r.left))
    setPos({ left, top: below ? r.bottom + 6 : Math.max(8, r.top - h - 6), up: !below })
    ref.current.querySelector('button:not([disabled])')?.focus({ preventScroll: true })
  }, [m])
  useEffect(() => {
    if (!m) return undefined
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const bs = [...(ref.current?.querySelectorAll('button:not([disabled])') || [])]
        const i = bs.indexOf(document.activeElement)
        bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus()
        e.preventDefault()
      }
    }
    const scroll = () => close(false)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll, { passive: true, capture: true })
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('scroll', scroll, { capture: true }) }
  }, [m])
  if (!m) return null
  return <>
    <div className="wq-scrim" onPointerDown={e => { e.preventDefault(); close() }} />
    <div ref={ref} role="menu" aria-label={m.label} className={'wq-menu' + (pos ? ' in' : '') + (pos?.up ? ' up' : '') + (reduced() ? ' still' : '')}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
      {m.items.map((it, k) => <button key={k} type="button" role="menuitem" disabled={it.disabled} className={it.danger ? 'danger' : undefined}
        onClick={() => { close(false); it.onClick?.() }}><Icon name={it.icon} /><span>{it.label}</span></button>)}
    </div>
  </>
}

/* ---------- 4. notes: Pinned and This workout ---------- */

const NOTE_MAX = 500
function NotesSheet({ entryIdx, close, initial }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const entry = S.active?.entries?.[entryIdx]
  const editing = !!S.active?.editingWorkoutId
  const [tab, setTab] = useState(initial || (entry && !entry.note && S.exNotes?.[entry.id] ? 'pin' : 'today'))
  const [today, setToday] = useState(entry?.note || '')
  const [pinned, setPinned] = useState(entry ? S.exNotes?.[entry.id] || '' : '')
  const id = useRef(entry?.id)
  useEffect(() => { if (!entry || entry.id !== id.current) close() }, [entry?.id])
  if (!entry) return null
  const save = () => {
    update(s => {
      const e = s.active?.entries?.[entryIdx]
      if (!e || e.id !== id.current) return
      const a = today.trim().slice(0, NOTE_MAX)
      if (a) e.note = a; else { delete e.note; delete e.notePin }
      if (!editing) {
        const b = pinned.trim().slice(0, NOTE_MAX)
        s.exNotes = { ...(s.exNotes || {}) }
        if (b) s.exNotes[e.id] = b; else delete s.exNotes[e.id]
      }
    })
    close()
  }
  const pinTab = tab === 'pin' && !editing
  const value = pinTab ? pinned : today
  const setValue = pinTab ? setPinned : setToday
  // A fragment, not a wrapper: on a phone NoteField's formatting foot has to be a direct child of the sheet.
  return <>
    <h3>{exerciseNameText(exOr(entry.id))}</h3>
    {!editing && <div className="wq-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'pin'} onClick={() => setTab('pin')}><Icon name="pin" />{t('Pinned')}</button>
      <button type="button" role="tab" aria-selected={tab !== 'pin'} onClick={() => setTab('today')}><Icon name="note" />{t('This workout')}</button>
    </div>}
    <p className="small muted">{pinTab ? t('Shown every time you do this exercise.') : t('Saved with today’s workout.')}</p>
    <NoteField rows={4} maxLength={NOTE_MAX} value={value} aria-label={pinTab ? t('Pinned') : t('This workout')}
      placeholder={pinTab ? t('Seat height, pin position, a form cue. Shown every session.') : t('How it went, what to change. Saved with today’s workout.')}
      onChange={e => setValue(e.target.value)} onSave={save} />
    <div className="wq-notes-acts">
      <Button size="sm" icon="trash" disabled={!value} onClick={() => setValue('')}>{t('Delete')}</Button>
      <Button size="sm" variant="primary" className="note-sheet-save" onClick={save}>{t('Save')}</Button>
    </div>
  </>
}
export const notesSheet = (entryIdx, initial) => useUI.getState().openSheet(close => <NotesSheet entryIdx={entryIdx} close={close} initial={initial} />)

/* ---------- 6. the three stat tiles ---------- */

function RestPanel({ close, onExerciseRest }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const sec = Number(S.restSec) || 90
  const setRest = v => update(s => { s.restSec = Math.max(15, Math.min(600, v)) })
  const A = S.active
  return <div className="wq-panel">
    <h3>{t('Rest timer')}</h3>
    <div className="wq-rest-now" aria-live="polite">{fmtRest(sec)}</div>
    <div className="wq-presets">
      <button type="button" className="chip" aria-label={t('Less time') + ', ' + t('{0} seconds', 15)} onClick={() => setRest(sec - 15)}>−15s</button>
      {REST_PRESETS.map(p => <button key={p} type="button" className={'chip' + (p === sec ? ' on' : '')} aria-pressed={p === sec} onClick={() => setRest(p)}>{fmtRest(p)}</button>)}
      <button type="button" className="chip" aria-label={t('More time') + ', ' + t('{0} seconds', 15)} onClick={() => setRest(sec + 15)}>+15s</button>
    </div>
    {A?.entries?.length > 0 && <>
      <div className="small muted wq-sub">{t('Per exercise')}</div>
      <div className="wq-list">
        {A.entries.map((e, i) => {
          const own = e.target?.restOff ? t('No timer') : e.target?.restSec > 0 ? fmtRest(e.target.restSec) : t('Default ({0})', fmtRest(sec))
          return <button key={i} type="button" className="wq-li" onClick={() => { close(); onExerciseRest(i) }}>
            <span>{exerciseNameText(exOr(e.id))}</span><span className="muted">{own}</span><Icon name="chevronRight" />
          </button>
        })}
      </div>
    </>}
  </div>
}

function DurationPanel({ onPause }) {
  const A = useStore(s => s.S.active)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  if (!A) return null
  const sp = workRestSplit(A, now)
  const pct = sp.total > 0 ? Math.round(sp.work / sp.total * 100) : 0
  const mm = ms => clock(Math.round(ms / 1000))
  return <div className="wq-panel">
    <h3>{t('Duration')}</h3>
    <div className="wq-rest-now">{A.start ? <Elapsed start={A.start} pausedAt={A.pausedAt} /> : '–'}</div>
    <div className="wq-split" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>
    <div className="wq-split-l">
      <span><b>{mm(sp.work)}</b> {t('Working')}</span>
      <span><b>{mm(sp.rest)}</b> {t('Resting')}</span>
    </div>
    {onPause && <Button icon={A.pausedAt ? 'play' : 'pause'} onClick={onPause}>{A.pausedAt ? t('Resume') : t('Pause workout')}</Button>}
  </div>
}

/** Tonnage, Rest and Duration across the top of the workout, each a tap from its own panel. */
export function StatTiles({ vol, weighable, unit, done, start, pausedAt, still, onExerciseRest, onPause }) {
  const restSec = useStore(s => Number(s.S.restSec) || 0)
  const restWord = restSec > 0 ? fmtRest(restSec) : t('Off')
  const open = which => useUI.getState().openSheet(close => which === 'rest'
    ? <RestPanel close={close} onExerciseRest={onExerciseRest} />
    : which === 'dur' ? <DurationPanel onPause={onPause ? () => { close(); onPause() } : null} />
      : <div className="wq-panel"><h3>{t('Tonnage')}</h3><div className="wq-rest-now">{fmtVol(vol, unit)}</div>
        <p className="muted">{t('{0} sets done', done)}</p></div>)
  return <div className="wq-tiles">
    <button type="button" className="wq-tile" onClick={() => open('vol')} aria-label={t('Tonnage') + ': ' + (weighable ? fmtVol(vol, unit) : '–')}>
      <span className="wq-tl">{t('Tonnage')}</span>
      <b {...(weighable ? { 'data-session-volume': '' } : {})}>{weighable ? <CountUp value={vol} fmt={v => fmtVol(v, unit)} /> : '–'}</b>
    </button>
    {!still && <button type="button" className="wq-tile wk-rest" onClick={() => open('rest')} aria-label={t('Rest') + ': ' + restWord}>
      <span className="wq-tl">{t('Rest')}</span><b>{restWord}</b>
    </button>}
    <button type="button" className="wq-tile wk-dur" onClick={() => !still && open('dur')} disabled={still} aria-label={t('Duration')}>
      <span className="wq-tl">{t('Duration')}</span><b>{still ? '–' : <Elapsed start={start} pausedAt={pausedAt} />}</b>
    </button>
  </div>
}
