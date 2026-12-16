// One way to take a removal back. `apply` does it now (through the store, so sync sees an ordinary
// change: a removed entry is recorded by stampDeletions, and the `revert` that puts it back is
// stamped as added back, which wins on the other devices too, lib/sync-merge.ts). A toast offers
// Undo for `ms`; `revert` runs once, with what `apply` returned. `commit` runs once when the
// toast goes without Undo (expired, dismissed or replaced): the place for anything final, such as
// letting a photo's file go. Media files are never touched by `apply`: they are swept only when
// no record refers to them any more (media-refs.js), so a reverted removal finds its file.
import { useUI } from '../store/useUI.js'
import { t } from './i18n.js'

export const UNDO_MS = 6000

/** @returns {boolean} whether it applied (`apply` returning false means there was nothing to do). */
export function withUndo(label, apply, revert, { ms = UNDO_MS, commit } = {}) {
  const token = apply()
  if (token === false) return false
  let done = false
  const once = f => () => { if (done) return; done = true; f() }
  useUI.getState().toast(label, {
    action: t('Undo'), ms,
    onAction: once(() => { if (revert(token) === false) useUI.getState().toast(t('It’s already back.')) }),
    onEnd: once(() => { if (commit) commit(token) }),
  })
  return true
}

/** Takes the items matching `pred` out of `list` in place; returns [[index, copy], ...] for restoreKept. */
export function takeOut(list, pred) {
  const kept = []
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i], i)) kept.unshift([i, structuredClone(list[i])])
  for (let k = kept.length - 1; k >= 0; k--) list.splice(kept[k][0], 1)
  return kept
}

/** The Undo of takeOut: each copy back at its old index (clamped), unless `same` finds it already there. */
export function restoreKept(list, kept, same) {
  let n = 0
  for (const [i, item] of kept) {
    if (list.some(x => same(x, item))) continue
    list.splice(Math.min(i, list.length), 0, item); n++
  }
  return n > 0
}
