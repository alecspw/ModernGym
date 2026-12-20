// @vitest-environment happy-dom
// The record and finish sounds (lib/sound.js celebrationSound): what is scheduled, when, how loud.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const param = () => ({ value: 0, events: [], setValueAtTime(v, at) { this.events.push(['set', v, at]) }, exponentialRampToValueAtTime(v, at) { this.events.push(['ramp', v, at]) } })
class FakeCtx {
  constructor() { this.state = 'suspended'; this.currentTime = 2; this.destination = {}; this.starts = []; this.gains = []; this.delays = 0; FakeCtx.last = this }
  resume() { this.state = 'running'; return Promise.resolve() }
  suspend() { this.state = 'suspended'; return Promise.resolve() }
  createGain() { const g = { gain: param(), connect() {} }; this.gains.push(g); return g }
  createDelay() { this.delays++; return { delayTime: param(), connect() {} } }
  createBiquadFilter() { return { type: '', frequency: param(), connect() {} } }
  createOscillator() {
    const ctx = this
    const o = { type: '', frequency: param(), connect() {}, start(at) { ctx.starts.push({ f: o.frequency.value, at }) }, stop(at) { o.until = at } }
    return o
  }
}

let sound
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  window.AudioContext = FakeCtx
  FakeCtx.last = null
  sound = await import('./sound.js')
})

describe('celebrationSound', () => {
  it('plays nothing when sounds are off, or for an unknown id', () => {
    sound.celebrationSound(false, 'record')
    sound.celebrationSound(true, 'nope')
    expect(FakeCtx.last).toBe(null)
  })

  it('the record is a rising arpeggio under a second, its notes on the haptic taps', () => {
    sound.celebrationSound(true, 'record')
    const c = FakeCtx.last
    expect(c.state).toBe('running')
    const notes = sound.CELEBRATIONS.record
    const fs = notes.map(n => n.f)
    expect([...fs].sort((a, b) => a - b)).toEqual(fs)
    const len = sound.celebrationLength('record')
    expect(len).toBeGreaterThanOrEqual(0.6); expect(len).toBeLessThanOrEqual(0.95)
    // celebrate() taps at 0, 180 and 330 ms
    for (const ms of [0, 180, 330]) expect(notes.some(n => Math.abs(n.at * 1000 - ms) < 1)).toBe(true)
    // every note starts on the audio clock from now, fundamental first
    for (const n of notes) expect(c.starts.some(s => s.f === n.f && Math.abs(s.at - (2.01 + n.at)) < 1e-9)).toBe(true)
    expect(c.delays).toBe(2)
  })

  it('the finish swells, then sparkles, and lasts 1.2 to 1.6 s', () => {
    const len = sound.celebrationLength('finish')
    expect(len).toBeGreaterThanOrEqual(1.2); expect(len).toBeLessThanOrEqual(1.6)
    const pads = sound.CELEBRATIONS.finish.filter(n => n.kind === 'pad')
    const bells = sound.CELEBRATIONS.finish.filter(n => n.kind === 'bell')
    expect(pads.length).toBeGreaterThanOrEqual(3)
    expect(Math.min(...bells.map(b => b.at))).toBeGreaterThan(Math.max(...pads.map(p => p.at)))
    expect(Math.min(...bells.map(b => b.f))).toBeGreaterThan(Math.max(...pads.map(p => p.f)))
  })

  it('never adds up past full scale, even with every note at its peak', () => {
    for (const id of ['record', 'finish']) {
      const sum = sound.CELEBRATIONS[id].reduce((n, x) => n + x.peak * 1.12, 0)
      expect(sum).toBeLessThan(1)
    }
  })

  it('goes back to sleep after the echo', () => {
    sound.celebrationSound(true, 'finish')
    const c = FakeCtx.last
    vi.advanceTimersByTime(1000)
    expect(c.state).toBe('running')
    vi.advanceTimersByTime(5000)
    expect(c.state).toBe('suspended')
  })
})
