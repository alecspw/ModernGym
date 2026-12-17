// Rest presets (#1895, Settings → Workout → Rest timer): a training focus sets the default rest,
// and an optional longer one for compound lifts rides on top. Precedence for a set's rest, high to
// low (lib/supersetFlow.js restSecFor applies it): the set's own, a pyramid step's, the exercise's
// own (restSec / "No timer"), the compound default, the profile's default (S.restSec).
// A profile with the rest timer off (0) stays off: the compound default is a refinement of it.
import { isCompoundEx } from './warmup-ramp.js'

// Strength: heavy sets near failure need most of the nervous system back. Hypertrophy: enough to
// keep the next set's reps up without a long wait. Conditioning: short, the heart rate stays up.
export const REST_PRESETS = { strength: 180, hypertrophy: 90, conditioning: 45 }
export const REST_PRESET_KEYS = Object.keys(REST_PRESETS)
// A compound default a preset suggests: half again as long (the tick on "Longer for compounds").
export const compoundSuggestion = sec => Math.round((sec * 1.5) / 15) * 15

/** The preset whose time the default rest is, or null (a custom time). */
export const restPresetOf = restSec => REST_PRESET_KEYS.find(k => REST_PRESETS[k] === Number(restSec)) || null

export const REST_WARN_CHOICES = [0, 10, 30]
/** Seconds before the end the heads-up fires: 10 or 30, else 0 (off). */
export const restWarnOf = S => (S?.restWarnSec === 10 || S?.restWarnSec === 30 ? S.restWarnSec : 0)

/**
 * The default rest for `entry` (a live entry or a slot, with an `id`), in seconds: the compound
 * default for a compound lift when one is set, else the profile's. Ignores the exercise's own
 * rest, which the caller layers on (ownExerciseRest).
 */
export function defaultRestFor(restSec, compoundSec, entry) {
  const base = Number(restSec) > 0 ? Number(restSec) : 0
  const comp = Math.round(Number(compoundSec)) || 0
  return base > 0 && comp > 0 && entry && isCompoundEx(entry) ? comp : base
}
