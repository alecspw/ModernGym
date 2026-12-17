// An accidentally started workout (#2070): while nothing is checked off, it can be cancelled from
// the header menu and the Finish sheet, and a tap that started it offers an Undo for 10 s.
// Starting only sets S.active (and the weigh-in or check-in asked before it, which stay: they are
// real readings), so cancelling leaves the log, streaks, queue and plan as they were before the start.
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from './i18n.js'
import { nav } from './nav.js'
import { setsDoneActive } from './history.ts'
import { markDiscarded } from './watch-sync.ts'

export const START_UNDO_MS = 10000

/** A running (not edited, not backfilled) workout with no set checked off. */
export const canCancelEmpty = A => !!A && !A.editingWorkoutId && !A.backfill && setsDoneActive(A) === 0

/** Ends the running workout without saving it. Named for the watch first: gone from its snapshot
 *  it would look finished and be saved to Apple Health (#776). */
export function discardActiveWorkout() {
  const ui = useUI.getState()
  markDiscarded(useStore.getState().S.active?.id)
  ui.stopWork()
  ui.stopRest()
  useStore.getState().update(s => { s.active = null })
}

/** "Workout started · Undo": for the tap that started it. Undo is only taken while nothing is logged. */
export function offerStartUndo(id) {
  useUI.getState().toast(t('Workout started'), {
    action: t('Undo'), ms: START_UNDO_MS,
    onAction: () => {
      const A = useStore.getState().S.active
      if (!A || A.id !== id) return
      if (!canCancelEmpty(A)) { useUI.getState().toast(t('You’ve logged sets, so use Finish or Discard.')); return }
      discardActiveWorkout()
      nav('/home')
    },
  })
  // A sheet opening over it (its Save button sits where the toast floats) sends the toast away.
  const mine = useUI.getState().toastAction
  // So does the first checked set: from then on Undo would only refuse.
  const gone = () => { off(); offS(); useUI.getState().dismissToast() }
  const off = useUI.subscribe((s, prev) => {
    if (s.toastAction !== mine) { off(); offS(); return }
    if (s.sheets.length > prev.sheets.length) gone()
  })
  const offS = useStore.subscribe(st => { if (useUI.getState().toastAction === mine && !canCancelEmpty(st.S.active)) gone() })
}
