// The shared countdown of holds, runs and timers: a cue at 10 and 5 s left (a hold of 20 s or more
// for the 10), then 3, 2, 1 and the end. cueAt names the cue due at a whole number of seconds left;
// cueCrossed is what a tick loop calls, so a cue fires once even when a tick skips seconds.
export type Cue = 'ten' | 'five' | 3 | 2 | 1 | 'end'

export function cueAt(left: number, total: number): Cue | null {
  if (left === 10) return total >= 20 ? 'ten' : null
  if (left === 5) return 'five'
  if (left === 3 || left === 2 || left === 1) return left
  return left === 0 ? 'end' : null
}

/** The cues passed going from `prevLeft` to `left` (seconds, falling), oldest first. */
export function cueCrossed(prevLeft: number, left: number, total: number): Cue[] {
  const out: Cue[] = []
  for (let s = Math.ceil(prevLeft) - 1; s >= Math.max(0, Math.ceil(left)); s--) {
    const c = cueAt(s, total)
    if (c !== null) out.push(c)
  }
  return out
}
