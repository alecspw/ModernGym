// The stopwatch and the countdown timer: device-only (gym_clock_v1, never synced), and a store of
// their own, so neither useCircuit nor the rest and hold timers stop them. Plain data in
// localStorage: a reload or a killed app comes back to the same clock.
import { create } from 'zustand'
import { useStore } from './useStore.js'
import { swNew, swStart, swPause, swLap, tmSet, tmStart, tmPause, tmAdd, tmReset, tmLeft } from '../lib/stopwatch.ts'
import { cueCrossed } from '../lib/countdown-cues.ts'
import { cueTone, sayCount } from '../lib/cue-tone.js'
import { vibrate } from '../lib/sound.js'
import { scheduleClockEnd, cancelClockEnd } from '../lib/clock-alert.js'
import { t } from '../lib/i18n.js'

export const CLOCK_KEY = 'gym_clock_v1'

const load = () => {
  try {
    const d = JSON.parse(localStorage.getItem(CLOCK_KEY) || 'null')
    if (d && d.sw && d.tm) return d
  } catch { /* fresh */ }
  return { tab: 'sw', sw: swNew(), tm: tmSet(60) }
}
const save = s => { try { localStorage.setItem(CLOCK_KEY, JSON.stringify({ tab: s.tab, sw: s.sw, tm: s.tm })) } catch { /* device storage full: the clock still runs */ } }

let lastLeft = null
export const useClock = create((set, get) => ({
  ...load(),
  done: false, // the countdown reached zero and has not been reset yet
  _set(p) { set(p); save(get()) },
  setTab(tab) { get()._set({ tab }) },
  swStart() { get()._set({ sw: swStart(get().sw, Date.now()) }) },
  swPause() { get()._set({ sw: swPause(get().sw, Date.now()) }) },
  swLap() { get()._set({ sw: swLap(get().sw, Date.now()) }) },
  swReset() { get()._set({ sw: swNew() }) },
  tmSet(sec) { lastLeft = null; cancelClockEnd(); get()._set({ tm: tmSet(sec), done: false }) },
  tmStart() {
    const now = Date.now(), tm = tmStart(get().done ? tmReset(get().tm) : get().tm, now)
    lastLeft = null
    get()._set({ tm, done: false })
    if (tm.at != null) scheduleClockEnd(tm.at, now)
  },
  tmPause() { cancelClockEnd(); get()._set({ tm: tmPause(get().tm, Date.now()) }) },
  tmAdd(ms = 30000) {
    const now = Date.now(), tm = tmAdd(get().tm, ms, now)
    get()._set({ tm, done: false })
    if (tm.at != null) scheduleClockEnd(tm.at, now)
  },
  tmReset() { lastLeft = null; cancelClockEnd(); get()._set({ tm: tmReset(get().tm), done: false }) },
  /** The tick loop's call (ClockCapsule): fires the cues passed since the last one. */
  tick(now = Date.now()) {
    const { tm } = get()
    if (tm.at == null) return
    const left = tmLeft(tm, now) / 1000
    const prev = lastLeft ?? tm.total + 1
    lastLeft = left
    const S = useStore.getState().S
    for (const c of cueCrossed(prev, left, tm.total)) {
      cueTone(S)
      sayCount(c === 'end' ? t('Time') : c === 'ten' ? '10' : c === 'five' ? '5' : c, S)
      if (c === 'end') vibrate([200, 100, 200])
    }
    if (left <= 0) get()._set({ tm: { ...tm, at: null, left: 0 }, done: true })
  },
}))
