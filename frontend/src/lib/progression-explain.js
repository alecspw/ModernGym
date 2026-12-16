// "Why this weight?" (the progression line's sheet): the plan's reason, last time's sets against
// the target, the rule and its numbers, and what the next session does on a clean or a missed
// one. Pure data: `why`, `ifHit` and `ifMiss` are t() argument lists (template, ...args), the
// templates being existing progression.ts reasons where there is one. The engine stays the
// source of truth for the plan itself (progressionGuidance); ifHit / ifMiss only restate the
// rules of POLICY_DESC for the four weight-climbing rules and are null for the others.
import { progressionGuidance } from './progression-copy.js'
import { DELOAD_AFTER, weightIncrement } from './progression.ts'
import { isWarmupRow } from './workout-model.ts'
import { repStep } from './history.ts'
import { isAssisted } from './exercises.ts'

const CLIMBING = ['linear', 'greyskull', 'double', 'steady']

/**
 * `plan` is the entry's progression result, `cfg` its exercise config, `lastEntry` the session
 * the plan read (or null). Returns null when the plan has nothing to explain.
 */
export function explainPlan(plan, cfg, lastEntry, unit = 'kg') {
  const guidance = progressionGuidance(plan)
  if (!guidance) return null
  cfg = cfg || {}
  const goal = Number(lastEntry?.target?.reps ?? cfg.reps) || 0
  const last = (lastEntry?.sets || [])
    .filter(s => s && s.done !== false && !isWarmupRow(s) && Number(s.r) > 0)
    .map(s => ({ w: Number(s.w) || 0, r: Number(s.r), hit: goal > 0 ? Number(s.r) >= goal : true }))
  const inc = weightIncrement(cfg, unit)
  const top = Number(cfg.reps) || 0
  const bottom = Number(cfg.repsMin) > 0 ? Number(cfg.repsMin) : top
  const range = top > bottom ? [bottom, top] : null
  const rule = { label: guidance.policyLabel, inc, range }
  let ifHit = null
  let ifMiss = null
  if (CLIMBING.includes(plan.policy) && !isAssisted(cfg)) {
    const aim = Number(plan.reps) || top
    if (plan.kind === 'deload') {
      ifHit = ['Then add {0} {1} again', inc, unit]
      ifMiss = ['Stay at {0} {1} and try again', plan.weight, unit]
    } else {
      const raises = plan.policy === 'linear' || plan.policy === 'greyskull' || (top > 0 && aim >= top)
      ifHit = raises ? (range ? ['Add {0} {1}, back to {2} reps', inc, unit, bottom] : ['Add {0} {1}', inc, unit])
        : ['Same weight, aim for {0} reps this time.', Math.min(top, aim + repStep(cfg))]
      ifMiss = plan.policy === 'greyskull' ? ['Deload after a missed session']
        : ['Same weight again. Deload after {0} missed sessions in a row.', DELOAD_AFTER[plan.policy] || 3]
    }
  }
  return { why: guidance.why, last, goal, aim: Number(plan.reps) || top, rule, ifHit, ifMiss }
}
