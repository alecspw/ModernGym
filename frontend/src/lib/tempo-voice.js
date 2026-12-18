// Spoken tempo cues (upstream openGym #1829): the guide says "Down", "Hold", "Up" at each phase
// instead of, or with, its tones, so they carry over music in earphones. Which words, and when.
//
// A phase too short to say a word in would run into the next word: under MIN_SEC only the two
// that move the weight are said (a 1 s lift is "Up"), and a pause that short stays silent.
export const SPOKEN = { down: 'Down', bottom: 'Hold', up: 'Up', top: 'Squeeze', hold: 'Hold', back: 'Get set' }
const MIN_SEC = 1
const MOVES = new Set(['down', 'up', 'hold'])

/**
 * [{ at (seconds from the start of the first rep), word }] for the guide's steps (lib/tempo.js
 * tempoSteps, lib/rep-hold.ts). `countIn` seconds before the first rep are counted down too.
 */
export function spokenCues(steps, countIn = 0) {
  const out = []
  for (let i = countIn; i >= 1; i--) out.push({ at: -i, word: String(i) })
  for (const s of steps || []) {
    const word = SPOKEN[s.phase]
    if (!word) continue
    if (s.sec < MIN_SEC && !MOVES.has(s.phase)) continue
    out.push({ at: s.at, word })
  }
  return out
}

// Tone volume, for the tempo guide: 1 is how loud it always was; up to 2.5 times that, for a phone
// in a pocket under music. Kept in S.tempoVolume.
export const TEMPO_VOL_MIN = 0.4
export const TEMPO_VOL_MAX = 2.5
export const tempoVolumeOf = S => {
  const v = Number(S?.tempoVolume)
  return Number.isFinite(v) ? Math.min(TEMPO_VOL_MAX, Math.max(TEMPO_VOL_MIN, v)) : 1
}
