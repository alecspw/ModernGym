// How a whole session felt, picked on the finish summary (components/SessionFeel.jsx): 1 Easy to
// 5 All out, kept on the workout as `feel`. One field, written only when picked; older apps and
// the server carry it along untouched. Tapping the chosen one again takes it back.
export const FEELS = [
  { v: 1, label: 'Easy', color: '#34c759' },
  { v: 2, label: 'Moderate', color: '#a3d930' },
  { v: 3, label: 'Hard', color: '#ffcc00' },
  { v: 4, label: 'Very hard', color: '#ff9500' },
  { v: 5, label: 'All out', color: '#ff3b30' },
]

/** The workout's feel, 1 to 5, or null. */
export const feelOf = w => (Number.isInteger(w?.feel) && w.feel >= 1 && w.feel <= 5 ? w.feel : null)

/** Pick `v` on the workout `w` (a draft): the same one again clears it. */
export function pickFeel(w, v) {
  if (!w) return
  if (feelOf(w) === v || !FEELS.some(f => f.v === v)) delete w.feel
  else w.feel = v
}
