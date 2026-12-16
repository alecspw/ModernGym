// The screen of a treadmill or indoor run (lib/circuit.js mode 'segments', no GPS): the time you
// have been going as large as the phone allows, the distance (speed × time), the pace, and the
// speed and incline of the block you are in with a − and + each, which close the part done so far
// and go on at the new numbers (store/useCircuit.js adjustSeg). Heart-rate zone from the live
// reading. CircuitPlayer shows it in place of the station screen and gives it its top bar.
import { useEffect, useState } from 'react'
import { useCircuit } from '../store/useCircuit.js'
import { t } from '../lib/i18n.js'
import { runStep, leftOf, runStats, nextWorkAfter } from '../lib/circuit.js'
import { fmtClock, segName, segLine } from '../lib/circuit-copy.js'
import { speedUnitOf, speedLabel, toSpeed, fromSpeed } from '../lib/speed.js'
import { distUnitOf, fmtDist, fmtPace } from '../lib/distance.js'
import { INCLINE_MAX, INCLINE_STEP } from '../lib/incline.js'
import { fmtNum } from '../lib/format.ts'
import { hrZone, heartNow } from '../lib/live-tiles.js'
import { zoneSecondsOf } from '../lib/hr-zones.ts'
import { liveHeartRate, onLiveHeartRate } from '../lib/phone-workout.js'
import Icon from './Icon.jsx'
import './TreadmillLive.css'

const SPEED_STEP = 0.5

function useNow(running) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [running])
  return running ? now : Date.now()
}

// The phone's own live reading, else the last one a watch measured (lib/live-tiles.js heartNow).
function useHeart(A) {
  const [live, setLive] = useState(() => liveHeartRate())
  useEffect(() => {
    const off = onLiveHeartRate(() => setLive(liveHeartRate()))
    const iv = setInterval(() => { if (!document.hidden) setLive(liveHeartRate()) }, 15000)
    return () => { off(); clearInterval(iv) }
  }, [])
  return heartNow(A, live)
}

function Adjuster({ label, value, onLess, onMore, lessLabel, moreLabel, lessOff, moreOff, disabled }) {
  return <div className="tl-adj" role="group" aria-label={label}>
    <button type="button" className="tl-btn" aria-label={lessLabel} disabled={disabled || lessOff} onClick={onLess}><Icon name="minus" /></button>
    <span className="tl-adj-m"><span className="tl-adj-l">{label}</span><span className="tl-adj-v cp-num">{value}</span></span>
    <button type="button" className="tl-btn" aria-label={moreLabel} disabled={disabled || moreOff} onClick={onMore}><Icon name="plus" /></button>
  </div>
}

export default function TreadmillLive({ S, run, top }) {
  const now = useNow(run.paused == null && !run.ended)
  const heart = useHeart(S?.active)
  const c = useCircuit.getState()
  const step = runStep(run)
  if (!step) return null
  const unit = speedUnitOf(S)
  const prep = step.k === 'prep'
  const paused = run.paused != null
  const st = runStats(run, now)
  const left = step.sec != null ? leftOf(run, now) : null
  const next = nextWorkAfter(run.cfg, run.stations, run.i)
  const zone = heart ? hrZone(heart.bpm, S, now) : null
  const pace = fmtPace({ speed: step.speed, min: 60 }, distUnitOf(S))
  const avg = st.km > 0 && st.sec > 0 ? fmtPace({ km: st.km, min: st.sec / 60 }, distUnitOf(S)) : ''
  const zs = zoneSecondsOf(run.hr), zTotal = zs.reduce((a, v) => a + v, 0)
  const word = paused ? t('Paused') : prep ? t('Get ready') : segName(step.segK)
  const speedShown = toSpeed(step.speed, unit)
  const bumpSpeed = dir => c.adjustSeg({ speed: fromSpeed(Math.round((speedShown + dir * SPEED_STEP) * 100) / 100, unit) })
  const bumpIncline = dir => c.adjustSeg({ incline: step.incline + dir * INCLINE_STEP })
  return <div className={'cp-body cp-run tl is-' + (prep ? 'prep' : 'work')}>
    {top}
    <span className="vh" aria-live="polite">{prep ? t('Get ready') : segLine(step, unit)}</span>
    <div className="tl-chip"><span className="tl-chip-w">{word}</span>
      <span className="cp-num">{prep || step.sec != null ? fmtClock(left ?? 0) : t('Just run')}</span></div>
    <div className="tl-time cp-num" role="timer" aria-live="off">{fmtClock(st.sec)}</div>
    <dl className="tl-stats">
      <div><dt>{t('Distance')}</dt><dd className="cp-num">{fmtDist(st.km, distUnitOf(S))}</dd></div>
      <div><dt>{t('Pace')}</dt><dd className="cp-num">{pace || '-'}{avg && <span className="tl-avg">{t('{0} average', avg)}</span>}</dd></div>
      <div><dt>{t('Heart rate')}</dt><dd className="cp-num">{heart ? <>{heart.bpm}{zone && <span className="tl-zone">{t('Zone {0}', zone)}</span>}</> : '-'}</dd></div>
    </dl>
    {zTotal > 0 && <div className="tl-zones" role="img" aria-label={t('Time in heart rate zones') + ': ' + zs.map((v, i) => t('Zone {0}', i + 1) + ' ' + fmtClock(v)).join(', ')}>
      {zs.map((v, i) => v > 0 && <span key={i} style={{ flexGrow: v, opacity: 0.25 + 0.15 * i }} />)}</div>}
    {!prep && <>
      <Adjuster label={t('Speed')} value={`${fmtNum(speedShown)} ${speedLabel(unit)}`} lessLabel={t('Slower')} moreLabel={t('Faster')}
        disabled={paused} lessOff={speedShown <= toSpeed(0.5, unit)} moreOff={speedShown >= toSpeed(30, unit)}
        onLess={() => bumpSpeed(-1)} onMore={() => bumpSpeed(1)} />
      <Adjuster label={t('Incline')} value={`${fmtNum(step.incline)}%`} lessLabel={t('Less incline')} moreLabel={t('More incline')}
        disabled={paused} lessOff={step.incline <= 0} moreOff={step.incline >= INCLINE_MAX}
        onLess={() => bumpIncline(-1)} onMore={() => bumpIncline(1)} />
    </>}
    {next && <div className="cp-after"><span className="cp-kicker">{t('Then')}</span><span>{segLine(next, unit)}</span></div>}
    <div className="cp-ctrl tl-ctrl">
      {paused
        ? <button type="button" className="cp-side" onClick={() => c.resume()}><Icon name="play" /><span>{t('Resume')}</span></button>
        : <button type="button" className="cp-side" onClick={() => c.pause()}><Icon name="pause" /><span>{t('Pause')}</span></button>}
      <button type="button" className="cp-main" disabled={paused} onClick={() => c.done()}>
        <Icon name="skipForward" /><span>{prep ? t('Go now') : t('Next segment')}</span></button>
      <button type="button" className="cp-side" onClick={() => c.stop()}><Icon name="xmark" /><span>{t('Stop')}</span></button>
    </div>
  </div>
}
