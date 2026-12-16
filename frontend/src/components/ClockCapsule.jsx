// A small floating glass capsule above the rest bar while the stopwatch or the countdown runs.
// It is also the clock's tick loop for the countdown cues, so it is always mounted (App.jsx).
import { useEffect } from 'react'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'
import { useClock } from '../store/useClock.js'
import { swElapsed, tmLeft, fmtClock } from '../lib/stopwatch.ts'
import { openClockSheet, useNow } from './ClockSheet.jsx'
import '../clock.css'

export default function ClockCapsule() {
  const sw = useClock(s => s.sw), tm = useClock(s => s.tm)
  const swOn = sw.at != null, tmOn = tm.at != null
  const now = useNow(swOn || tmOn)
  useEffect(() => {
    if (!tmOn) return undefined
    const id = setInterval(() => useClock.getState().tick(), 250)
    return () => clearInterval(id)
  }, [tmOn])
  if (!swOn && !tmOn) return null
  const text = tmOn ? fmtClock(Math.ceil(tmLeft(tm, now) / 1000) * 1000) : fmtClock(swElapsed(sw, now))
  return <button type="button" className="clk-cap" onClick={openClockSheet} aria-label={t('Stopwatch and timer') + ' ' + text}>
    <Icon name="stopwatch" /><span role="timer" aria-live="off">{text}</span>
  </button>
}
