// Hand-verified spot checks against index.json. Run build.mjs first. Usage: node check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const index = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.json'), 'utf8'));
const by = Object.fromEntries(index.map((e) => [e.id, e]));
const PATTERNS = new Set('squat lunge split_squat step_up deadlift romanian_deadlift good_morning hip_thrust glute_bridge leg_press leg_extension leg_curl calf_raise bench_press chest_fly push_up dip overhead_press lateral_raise front_raise rear_delt_fly upright_row shrug bent_over_row seated_row pulldown pull_up pullover biceps_curl wrist_curl triceps_extension triceps_pushdown triceps_kickback crunch sit_up leg_raise plank side_plank russian_twist woodchop mountain_climber jumping_jack jump burpee cardio_machine run carry stretch_static mobility_circle neck'.split(' '));

// [id, name, pattern, params subset]
// 5516 lever hack squat -> squat: the lifter stands on a platform and drives knees+hips under a back pad
// (a squat pattern); leg_press is a seated/reclined push of a platform, which is a different body pose.
const CASES = [
  ['0025', 'barbell bench press', 'bench_press', { incline: 'flat', position: 'lying' }],
  ['5516', 'lever hack squat', 'squat'],
  ['0292', 'dumbbell one arm bent-over row', 'bent_over_row', { unilateral: true }],
  ['0294', 'dumbbell biceps curl', 'biceps_curl'],
  ['0770', 'smith squat', 'squat', { equipment: 'smith machine' }],
  ['0085', 'barbell romanian deadlift', 'romanian_deadlift'],
  ['0032', 'barbell deadlift', 'deadlift'],
  ['0336', 'dumbbell lunge', 'lunge'],
  ['0781', 'split squat', 'split_squat'],
  ['0431', 'dumbbell step-up', 'step_up'],
  ['1060', 'barbell hip thrust', 'hip_thrust'],
  ['2471', 'glute bridge two legs on floor', 'glute_bridge', { position: 'lying' }],
  ['2224', 'sled 45 degrees leg press', 'leg_press'],
  ['0585', 'lever leg extension', 'leg_extension'],
  ['0586', 'lever lying leg curl', 'leg_curl', { position: 'lying' }],
  ['1372', 'barbell standing calf raise', 'calf_raise'],
  ['0308', 'dumbbell fly', 'chest_fly'],
  ['0653', 'push-up (bosu ball)', 'push_up', { equipment: 'bosu ball' }],
  ['0251', 'chest dip', 'dip'],
  ['0091', 'barbell seated overhead press', 'overhead_press', { position: 'seated' }],
  ['0334', 'dumbbell lateral raise', 'lateral_raise'],
  ['0310', 'dumbbell front raise', 'front_raise'],
  ['0378', 'dumbbell rear fly', 'rear_delt_fly'],
  ['0120', 'barbell upright row', 'upright_row'],
  ['0095', 'barbell shrug', 'shrug'],
  ['0861', 'cable seated row', 'seated_row'],
  ['0579', 'lever front pulldown', 'pulldown'],
  ['0652', 'pull-up', 'pull_up', { position: 'hanging' }],
  ['0375', 'dumbbell pullover', 'pullover'],
  ['0313', 'dumbbell hammer curl', 'biceps_curl', { grip: 'neutral' }],
  ['0126', 'barbell wrist curl', 'wrist_curl'],
  ['0061', 'barbell lying triceps extension', 'triceps_extension', { position: 'lying' }],
  ['0200', 'cable pushdown (with rope attachment)', 'triceps_pushdown'],
  ['0333', 'dumbbell kickback', 'triceps_kickback'],
  ['0266', 'crunch (arms straight)', 'crunch'],
  ['0735', 'sit-up v. 2', 'sit_up'],
  ['1854', 'leg raise slightly bent knee', 'leg_raise'],
  ['0715', 'side plank', 'side_plank'],
  ['0687', 'russian twist', 'russian_twist'],
  ['11251', 'cable kneeling woodchop v. 3', 'woodchop', { position: 'kneeling' }],
  ['0630', 'mountain climber', 'mountain_climber'],
  ['0516', 'jumping jack', 'jumping_jack'],
  ['10160', 'box jump drop 2 foot land', 'jump'],
  ['1160', 'burpee', 'burpee'],
  ['2259', 'walking on treadmill', 'cardio_machine'],
  ['0685', 'run', 'run'],
  ['2133', 'farmers walk', 'carry'],
  ['0044', 'barbell good morning', 'good_morning'],
  ['1403', 'neck side stretch', 'stretch_static', { stretchRegion: 'neck' }],
  ['1368', 'ankle circles', 'mobility_circle'],
  ['0633', 'neck bridge prone', 'neck'],
  ['1430', 'chest dip (on dip-pull-up cage)', 'dip'],
  ['0004', 'air twisting crunch', 'crunch'], // alias of 5266, resolved to the parent's data
];

for (const [id, name, pattern, params = {}] of CASES) {
  const e = by[id];
  assert.ok(e, `missing ${id}`);
  assert.equal(e.name, name, `${id} name`);
  assert.equal(e.pattern, pattern, `${id} ${name}: got ${e.pattern}`);
  for (const [k, v] of Object.entries(params)) assert.equal(e.params[k], v, `${id} ${name} params.${k}`);
}
assert.ok(CASES.length >= 25);
assert.equal(by['0004'].variantOf, '5266');
assert.equal(by['0004'].pattern, by['5266'].pattern);
for (const e of index) {
  assert.ok(PATTERNS.has(e.pattern), `${e.id} bad pattern ${e.pattern}`);
  assert.ok(['name', 'text', 'fallback'].includes(e.confidence), `${e.id} confidence`);
}
assert.deepEqual(index.map((e) => e.id), index.map((e) => e.id).sort(), 'sorted by id');
console.log(`ok: ${CASES.length} cases, ${index.length} entries`);
