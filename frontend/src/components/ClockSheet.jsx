// Stopwatch | Timer (store/useClock.js). The clock itself ticks in ClockCapsule, which is always
// mounted; this sheet only reads it, at 100 ms while it is open.
import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import { useClock } from '../store/useClock.js'
import { swElapsed, tmLeft, tmRunning, lapRows, fmtClock } from '../lib/stopwatch.ts'
import { Segmented, Button } from './ui.jsx'
import DurationWheel from './DurationWheel.jsx'
import { REST_MAX } from '../lib/duration.js'
import '../clock.css'

const PRESETS = [30, 60, 120, 180, 300, 600]
const presetText = s => (s < 60 ? t('{0} s', s) : t('{0} min', s / 60))

export function useNow(on) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return undefined
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [on])
  return on ? Date.now() : now
}

export default function ClockSheet() {
  const c = useClock()
  const running = c.sw.at != null || tmRunning(c.tm)
  const now = useNow(running)
  const [custom, setCustom] = useState(false)
  const wheel = useRef(null)
  const { sw, tm } = c
  const swOn = sw.at != null, tmOn = tmRunning(tm)
  const cueRef = useRef(null) // aria-live: only the cue points, never every tick
  const left = Math.ceil(tmLeft(tm, now) / 1000)
  const say = [10, 5, 3, 2, 1, 0].includes(left) && tmOn ? (left ? String(left) : t('Time')) : ''
  return <div className="clk">
    <h3>{t('Stopwatch and timer')}</h3>
    <Segmented value={c.tab} onChange={c.setTab} options={[{ value: 'sw', label: t('Stopwatch') }, { value: 'tm', label: t('Timer') }]} />
    {c.tab === 'sw' ? <>
      <div className="clk-time" role="timer" aria-live="off">{fmtClock(swElapsed(sw, now), true)}</div>
      <div className="clk-row">
        <Button variant="plain" disabled={!swOn} onClick={c.swLap}>{t('Lap')}</Button>
        <Button variant="primary" onClick={swOn ? c.swPause : c.swStart}>{swOn ? t('Pause') : sw.acc ? t('Resume') : t('Start')}</Button>
        <Button variant="plain" disabled={!sw.acc && !swOn} onClick={c.swReset}>{t('Reset')}</Button>
      </div>
      {sw.laps.length > 0 && <ol className="clk-laps">{lapRows(sw).map(r => <li key={r.n}><span>{t('Lap {0}', r.n)}</span><b>{fmtClock(r.split, true)}</b><span>{fmtClock(r.total, true)}</span></li>)}</ol>}
    </> : <>
      <div className="clk-time" role="timer" aria-live="off">{c.done ? t('Time') : fmtClock(Math.ceil(tmLeft(tm, now) / 1000) * 1000)}</div>
      <span className="sr-only" role="status" aria-live="polite" ref={cueRef}>{say}</span>
      {custom
        ? <DurationWheel value={tm.total} min={1} max={REST_MAX} onChange={c.tmSet} readRef={wheel} />
        : <div className="clk-presets">{PRESETS.map(s => <button key={s} className={'chip' + (tm.total === s && !tmOn ? ' on' : '')} onClick={() => c.tmSet(s)}>{presetText(s)}</button>)}
          <button className="chip" onClick={() => setCustom(true)}>{t('Custom')}</button></div>}
      <div className="clk-row">
        <Button variant="plain" onClick={() => c.tmAdd(30000)}>{t('+30 s')}</Button>
        <Button variant="primary" onClick={tmOn ? c.tmPause : c.tmStart}>{tmOn ? t('Pause') : t('Start')}</Button>
        <Button variant="plain" onClick={c.tmReset}>{t('Reset')}</Button>
      </div>
    </>}
  </div>
}

export const openClockSheet = () => useUI.getState().openSheet(() => <ClockSheet />)
