import { describe, expect, it, vi } from 'vitest'
vi.mock('./mobile.js', () => ({ MOBILE: true }))
const toneNative = vi.fn(() => Promise.resolve(true))
vi.mock('./rest-alert.js', () => ({ toneNative }))
vi.mock('./sound.js', () => ({ beep: vi.fn() }))
const speak = vi.fn(() => Promise.resolve(true))
vi.mock('./speech.js', () => ({ speak, voiceOpts: () => ({ rate: 1 }) }))
const { cueTone, sayCount } = await import('./cue-tone.js')

describe('cue tone', () => {
  it('plays the native pip, honouring play-on-silent', () => {
    cueTone({ soundOnSilent: true })
    expect(toneNative).toHaveBeenCalledWith('pip', { onSilent: true })
  })
  it('says a count without a workout, and nothing when sound is off', async () => {
    await sayCount(3, {})
    expect(speak).toHaveBeenCalledWith('3', { rate: 1, queue: false })
    speak.mockClear()
    expect(await sayCount(3, { sound: false })).toBe(false)
    expect(speak).not.toHaveBeenCalled()
  })
})
