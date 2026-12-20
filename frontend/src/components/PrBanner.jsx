import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { t, tn } from '../lib/i18n.js'
import { fmtNum, fmtWeight } from '../lib/format.ts'
import { recordDeltaText, entryRecordDetails, kindLabel } from '../lib/pr-timeline.js'
import { openPrTimeline } from '../lib/pr-medals-open.js'
import './PrBanner.css'

// The new-record banner: a glass strip at the top when a ticked set beats a record, naming the
// lift, the set and how much it beat the old best by. Gone after about 4 s; a tap opens the PR
// timeline. It mounts its own small root on first use (lib/pr-medals-open.js loads it), so the
// app shell carries none of it. The words also go to a polite live region for screen readers.

export const BANNER_MS = 4000
let cur = null
let seq = 0
let tm = null
const subs = new Set()
const emit = v => { cur = v; subs.forEach(f => f()) }
const subscribe = f => { subs.add(f); return () => subs.delete(f) }
const dismiss = () => { clearTimeout(tm); emit(null) }

/** The banner's words: a title line and a detail line. */
export function bannerText({ name, details = [], unit = 'kg', assisted = false }) {
  const first = details[0]
  const set = first ? (first.w > 0 ? fmtWeight(first.w, unit) + ' × ' + fmtNum(first.r) : tn('{0} rep', '{0} reps', first.r)) : ''
  const deltas = details.map(d => recordDeltaText(d, { unit, assisted }) || kindLabel(d.kind, assisted)).filter(Boolean)
  return { title: t('New record: {0}', name), detail: [set, ...deltas].filter(Boolean).join(' · ') }
}

function Banner() {
  const b = useSyncExternalStore(subscribe, () => cur)
  const words = b ? bannerText(b) : null
  return <>
    <div className="vh" role="status" aria-live="polite">{words ? words.title + '. ' + words.detail + (b.cheer ? ' ' + b.cheer : '') : ''}</div>
    {words && <button key={b.id} type="button" className="pr-banner" aria-hidden="true" tabIndex={-1}
      onClick={() => { dismiss(); openPrTimeline() }}>
      <span className="pr-banner-ic"><svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {/* the trophy of the icon set, inline so this chunk does not split Icon.jsx off the startup one */}
        <path d="M7.6 4h8.8v4.6a4.4 4.4 0 0 1-8.8 0Z" /><path d="M7.6 5.6H4.9v1.5a3 3 0 0 0 2.9 3M16.4 5.6h2.7v1.5a3 3 0 0 1-2.9 3M12 13v3.4M8.6 20.4h6.8l-.7-4H9.3Z" />
      </svg></span>
      <span className="pr-banner-tx"><span className="pr-banner-t">{words.title}</span><span className="pr-banner-d">{words.detail}</span>{b.cheer && <span className="pr-banner-c">{b.cheer}</span>}</span>
    </button>}
  </>
}

let root = null
export function showPrBanner(info) {
  if (typeof document === 'undefined' || !info) return
  const details = info.details || (info.entry ? entryRecordDetails(info.entry, info.base, info.formula)[info.row] || [] : [])
  if (!details.length) return
  if (!root) {
    const el = document.createElement('div')
    el.id = 'pr-banner-host'
    document.body.appendChild(el)
    root = createRoot(el)
    root.render(<Banner />)
  }
  clearTimeout(tm)
  emit({ name: info.name, unit: info.unit, assisted: info.assisted, details, cheer: info.cheer || null, id: ++seq })
  tm = setTimeout(dismiss, BANNER_MS)
}
