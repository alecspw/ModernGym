// The Exercises screen's extra filters: the target muscle, and quick picks (favourites, your own
// exercises, ones you have done). Same shape as byCategories / byEquipment in exercises.ts: the
// options present in the list, the picks that still apply, and the narrowed list. A pick the list
// no longer offers is ignored for now, so a filter is never a dead end.
import type { Exercise } from '../types/library.ts'

export interface Narrowed<E> { opts: string[]; on: string[]; list: E[] }

/** How many exercises of a list carry each value of a key: value -> count. */
export function countBy<E extends Exercise> (list: E[], key: (e: E) => string | null | undefined): Record<string, number> {
  const c: Record<string, number> = {}
  for (const e of list) { const k = key(e); if (k) c[k] = (c[k] || 0) + 1 }
  return c
}

/** Target muscles present in a list, most exercises first, then by name. */
export function byMuscles<E extends Exercise> (list: E[], picks: string[] | null | undefined): Narrowed<E> {
  const c = countBy(list, e => e.tg)
  const opts = Object.keys(c).sort((a, b) => c[b]! - c[a]! || (a < b ? -1 : 1))
  const on = (picks || []).filter(x => opts.includes(x))
  return { opts, on, list: on.length ? list.filter(e => on.includes(e.tg!)) : list }
}

export const SHOW_PICKS = ['favourites', 'mine', 'done'] as const
export type ShowPick = typeof SHOW_PICKS[number]

export interface ShowContext { fav: Set<string>; mine: Set<string>; done: Set<string> }

/** What each quick pick keeps. */
const keeps = (ctx: ShowContext, p: ShowPick, id: string): boolean =>
  p === 'favourites' ? ctx.fav.has(id) : p === 'mine' ? ctx.mine.has(id) : ctx.done.has(id)

/** The quick picks: an exercise stays when it matches any picked one. Only picks with at least
 *  one exercise in the list are offered. */
export function byShow<E extends Exercise> (list: E[], picks: string[] | null | undefined, ctx: ShowContext): Narrowed<E> {
  const opts = SHOW_PICKS.filter(p => list.some(e => keeps(ctx, p, String(e.id))))
  const on = (picks || []).filter((x): x is ShowPick => (opts as string[]).includes(x))
  return { opts: [...opts], on, list: on.length ? list.filter(e => on.some(p => keeps(ctx, p, String(e.id)))) : list }
}

/** The quick picks' context from the app state: favourites, custom exercises and every exercise
 *  in a logged workout. */
export function showContext (S: { favEx?: unknown; customEx?: unknown; workouts?: unknown }): ShowContext {
  const ids = (xs: unknown, f: (x: any) => unknown) => new Set((Array.isArray(xs) ? xs : []).map(f).filter(x => x != null).map(String))
  const done = new Set<string>()
  for (const w of Array.isArray(S.workouts) ? S.workouts : []) for (const e of w?.entries || []) if (e?.id != null) done.add(String(e.id))
  return { fav: ids(S.favEx, x => x), mine: ids(S.customEx, x => x?.id), done }
}
