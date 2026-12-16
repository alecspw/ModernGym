// What a countdown cue sounds like (lib/countdown-cues.js): a short pip the phone plays itself, so
// music is turned down for it and not stopped (lib/rest-alert.js toneNative), else a Web Audio beep.
import { MOBILE } from './mobile.js'
import { toneNative } from './rest-alert.js'
import { beep } from './sound.js'
import { speak, voiceOpts } from './speech.js'

export function cueTone(S) {
  if (MOBILE) return toneNative('pip', { onSilent: S?.soundOnSilent === true })
  beep(S?.sound !== false, 880, 0.08)
  return Promise.resolve(true)
}

// A number or a word through the voice, with no workout needed; nothing when sound is off.
export function sayCount(text, S) {
  if (!text || S?.sound === false) return Promise.resolve(false)
  return speak(String(text), { ...voiceOpts(S), queue: false })
}
