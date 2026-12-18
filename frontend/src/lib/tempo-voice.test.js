import { describe, it, expect } from 'vitest'
import { spokenCues, tempoVolumeOf, TEMPO_VOL_MAX } from './tempo-voice.js'
import { tempoSteps } from './tempo.js'
import { repHoldSteps } from './rep-hold.ts'

describe('spoken tempo cues', () => {
  it('counts in, then says each phase of 3-1-1-0', () => {
    const cues = spokenCues(tempoSteps('3-1-1-0', 2), 3)
    expect(cues.map(c => c.word)).toEqual(['3', '2', '1', 'Down', 'Hold', 'Up', 'Down', 'Hold', 'Up'])
    expect(cues.map(c => c.at)).toEqual([-3, -2, -1, 0, 3, 4, 5, 8, 9])
  })

  it('keeps an explosive lift but drops a pause too short to say', () => {
    const steps = [{ rep: 1, phase: 'down', at: 0, sec: 2 }, { rep: 1, phase: 'bottom', at: 2, sec: 0.5 }, { rep: 1, phase: 'up', at: 2.5, sec: 0.5 }]
    expect(spokenCues(steps).map(c => c.word)).toEqual(['Down', 'Up'])
  })

  it('speaks held reps as hold and get set', () => {
    const words = spokenCues(repHoldSteps(5, 2)).map(c => c.word)
    expect(words[0]).toBe('Hold')
    expect(words).toContain('Get set')
  })

  it('reads the tone volume, clamped, 1 by default', () => {
    expect(tempoVolumeOf({})).toBe(1)
    expect(tempoVolumeOf({ tempoVolume: 9 })).toBe(TEMPO_VOL_MAX)
    expect(tempoVolumeOf({ tempoVolume: 1.5 })).toBe(1.5)
  })
})
