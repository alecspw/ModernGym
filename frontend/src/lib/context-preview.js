// The long-press preview (components/ContextPreview.jsx): the pressed exercise or routine lifted
// over a dimmed screen, with its actions under it. Loaded on the first long press only, so none
// of it counts against the startup budget (scripts/check-startup-budget.mjs).
let mod = null
let kit = null // sheets.jsx hands over what the preview reads (previewKit there)
export const setPreviewKit = k => { kit = k }
const load = () => (mod ||= import('../components/ContextPreview.jsx').then(m => { m.takeKit(kit()); return m }))

/** Preview an exercise. `onAdd`, when given, is the picker's own Add, shown first. */
export function previewExercise(ex, onAdd) {
  return load().then(m => m.openExercisePreview(ex, onAdd)).catch(() => {})
}

/** Preview a routine. `actions` carries the screen's own { edit, duplicate } when it has them. */
export function previewRoutine(routine, actions = {}) {
  return load().then(m => m.openRoutinePreview(routine, actions)).catch(() => {})
}


/** Preview an exercise of the workout in progress, with the workout's own `actions`. */
export function previewWorkoutExercise(ex, opts) {
  return load().then(m => m.openWorkoutExercisePreview(ex, opts)).catch(() => {})
}
