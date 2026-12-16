// The AGPL notice of modification, in the app and offline: a short static summary of
// docs/MODERNGYM.md. Fork-specific text, so it is English only (not run through t()).
import { useUI } from '../store/useUI.js'
import { BRAND, UPSTREAM, UPSTREAM_URL, SOURCE_URL } from '../lib/brand.js'

export const DIFFERENCES = [
  '3D movement figure for every catalogue exercise, with a Movement and Muscles switch',
  'Liquid Glass navigation layer and refined light and dark themes',
  'Lyfta CSV import: workouts, sets, set types, timed sets and cardio',
  'Rep-range breakdown, Muscle Balance radar and estimated-1RM goals',
  'Heart rate on the workout summary, adaptive rest and a fatigue warning',
  '"Why this weight?" sheet, monthly report cards and form checks',
  'Siri shortcut: "Log my last set again" (iOS 17+)',
  'Removed: seasonal and holiday themes'
]

function Body() {
  return <div>
    <h3>What's different from {UPSTREAM}</h3>
    <p className="muted" style={{ lineHeight: 1.5 }}>
      {BRAND} is a modified version of <a href={UPSTREAM_URL} target="_blank" rel="noopener">{UPSTREAM}</a> by
      Duarte Santos, licensed under AGPL-3.0-or-later. Source: <a href={SOURCE_URL} target="_blank" rel="noopener">{SOURCE_URL.replace('https://', '')}</a>.
    </p>
    <ul style={{ lineHeight: 1.5, paddingLeft: 18 }}>{DIFFERENCES.map(d => <li key={d}>{d}</li>)}</ul>
  </div>
}

export const openWhatsDifferent = () => useUI.getState().openSheet(() => <Body />)
