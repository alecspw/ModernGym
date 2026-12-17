// Section names are t() keys; 'back' is the catalogue body part (lowercase), since 'Back' means go back.
import { muscleGroupsOf } from './muscles.ts'

// The Library's "Group by body part" sections, head to toe. Each exercise lands in exactly one,
// from its catalogue body part first and its first canonical muscle (lib/muscles.ts) otherwise,
// so custom exercises without a body part still find a home.
export const BODY_GROUPS = ['Chest', 'back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Cardio and other']

const BY_BP = {
  chest: 'Chest', back: 'back', shoulders: 'Shoulders', neck: 'Shoulders',
  'upper arms': 'Arms', 'lower arms': 'Arms', 'upper legs': 'Legs', 'lower legs': 'Legs',
  waist: 'Core', cardio: 'Cardio and other',
}
const BY_MUSCLE = {
  chest: 'Chest', serratus: 'Chest', lats: 'back', 'upper-back': 'back', 'lower-back': 'back',
  trapezius: 'Shoulders', 'front-delts': 'Shoulders', 'side-delts': 'Shoulders', 'rear-delts': 'Shoulders',
  biceps: 'Arms', triceps: 'Arms', forearm: 'Arms', abs: 'Core', obliques: 'Core',
  gluteal: 'Legs', quadriceps: 'Legs', hamstring: 'Legs', adductors: 'Legs', 'hip-flexors': 'Legs',
  calves: 'Legs', tibialis: 'Legs',
}

export function bodyGroupOf(ex) {
  const bp = BY_BP[String(ex?.bp || '').toLowerCase()]
  if (bp) return bp
  for (const m of muscleGroupsOf(ex)) if (BY_MUSCLE[m]) return BY_MUSCLE[m]
  return 'Cardio and other'
}

// The list split into non-empty sections in BODY_GROUPS order, each keeping the list's own order
// (favourites first, search rank) inside it.
export function groupByBodyPart(list) {
  const by = new Map(BODY_GROUPS.map(g => [g, []]))
  for (const e of list || []) by.get(bodyGroupOf(e)).push(e)
  return BODY_GROUPS.filter(g => by.get(g).length).map(g => ({ group: g, items: by.get(g) }))
}
