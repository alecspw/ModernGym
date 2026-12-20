// Classifies every catalogue exercise into a 3D figure movement pattern and writes
// frontend/src/lib/figure3d/exercise-patterns.json (GENERATED, never edit by hand).
// Usage: node scripts/figure3d/build.mjs [--check]   (--check fails when the file is stale)
// Tiers: 'pinned' (pinned.mjs, by id) > 'name' (rule on exercise name) > 'text' (target + instruction keywords) > 'fallback' (category/target default).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PINNED } from './pinned.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dir = path.join(root, 'catalogue', 'exercises'); // exercises only; media/ is never touched
const outFile = path.join(root, 'frontend', 'src', 'lib', 'figure3d', 'exercise-patterns.json');

// ---- load + resolve aliases ------------------------------------------------
const raw = {};
for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) raw[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const problems = { cycles: [], missingParents: [] };
function resolve(id) {
  const seen = new Set();
  let cur = raw[id];
  let cid = id;
  while (cur && cur.variantOf) {
    if (seen.has(cid)) { problems.cycles.push(id); return null; }
    seen.add(cid);
    cid = cur.variantOf;
    cur = raw[cid];
    if (!cur) { problems.missingParents.push(`${id}->${cid}`); return null; }
  }
  return cur;
}

// ---- name rules (ordered, most specific first) -----------------------------
// [regex, pattern, extraParams?]
const R = (re, pattern, params, guard) => ({ re, pattern, params, guard });
export const NAME_RULES = [
  // stretches / mobility that must not be hijacked by exercise words
  R(/\bchin tuck/, 'neck'),
  R(/\bneck\b.*\b(stretch)\b/, 'stretch_static'),
  // face pulls: a rope pulled to the face (the 'rotation' and 'bent over' words below would send them elsewhere)
  R(/\bbent over face pull/, 'rear_delt_fly', { variant: 'rear_row' }),
  R(/\bface pulls?\b/, 'rear_delt_fly', { variant: 'face_pull' }, (n) => !/stretch/.test(n)),
  // on the glute-ham developer / roman chair: sit-ups lower the trunk off the pad, hip extensions hinge face down over it
  R(/\b(glute ham( developer)?|ghd|roman chair) (full |straight arms )?sit ?ups?\b|\bglute ham twist|\broman chair sit/, 'sit_up', { variant: 'ghd' }),
  R(/\b(glute ham developer|ghd) (hip|back) extension/, 'deadlift', { variant: 'hyper' }),
  // face down on the floor, the straight arms lift into a Y, T, W or A: a superman with the arms moving
  R(/\b(lying )?prone [ytwa]s?\b( (to|raise))?|\bprone (y|t|w) raise|\blying prone [ytwa]\b/, 'deadlift', { variant: 'superman_row' }, (n) => !/trap raise|bench|incline|dumbbell|band/.test(n)),
  R(/\bthread (the )?needle|\bthread through/, 'stretch_static'),
  R(/\blying (lat )?pull ?down/, 'pullover'),
  R(/\bstretch(es)?\b|\bbreathing|\bmeditation|\brelaxation/, 'stretch_static'),
  R(/\bneck\b/, 'neck', null, (n) => !/behind (the )?neck|pulldown|press|row|snatch|curl/.test(n)),
  // rotator cuff work: the forearm swings about the upper arm, not an arm circle
  R(/\b(internal|medial) (shoulder )?rotation|\bshoulder (internal|medial) rotation/, 'shoulder_rotation', { variant: 'internal' }, (n) => !/stretch|hip|foot|leg/.test(n)),
  R(/\b(external|lateral) (shoulder )?rotation|\bshoulder (external|lateral) rotation|\bcuban rotation/, 'shoulder_rotation', { variant: 'external' }, (n) => !/stretch|hip|foot|leg|bridge|face pull/.test(n)),
  R(/\b(circles?|circumduction|windmill|cars|rotations?)\b|\barm swings?\b|\bleg swings?\b|\bshoulder dislocate|\bfigure 8|\baround the world|\bhalo\b|\bswirls?\b|\bwring/, 'mobility_circle', null, (n) => !/kettlebell|dumbbell|russian|twist|woodchop|deadlift|anti rotation|dead bug|chop|pallof|press|row\b|curl|raise|crunch|kickback|plank|bridge|chest lift|trunk|torso|(upper|lower) body/.test(n)),
  // whole-trunk rotations the circle rule above lets through: a twist, not an arm circle
  R(/\b(trunk|torso|upper body|lower body|spine lumbar) rotations?\b/, 'russian_twist', null, (n) => !/stretch|prone/.test(n)),
  // 'air bike' in the catalogue is the bicycle crunch, not the cardio machine: patterns.js draws it lying (bicycle())
  R(/\bair (bike|cycling)\b|\bbicycle\b/, 'cardio_machine', { position: 'lying' }, (n, e) => (e.target === 'abs' || e.target === 'obliques') && !/standing|recline/.test(n)),
  // whole-body lifts and holds the generic words below would send to the wrong movement (checked against the catalogue clips)
  R(/\bhandstand|\bwall walks?\b/, 'handstand'),
  // the Olympic lifts and their kettlebell cousins, each with its own movement (patterns.js)
  R(/\bthrusters?\b/, 'thruster'),
  R(/\bsnatch balance/, 'squat', { variant: 'overhead' }),
  // pulls: the floor pull and the jump with no catch, timed like the lift they train
  R(/\bsnatch (high )?pull|\bsnatch deadlift/, 'snatch', { variant: 'pull' }),
  R(/\b(hang )?clean (high )?pull|\bclean deadlift/, 'clean', { variant: 'pull' }),
  R(/\bsnatch\b/, 'snatch', null, (n) => !/balance|pull|grip|deadlift|high pull/.test(n)),
  R(/\bclean\b/, 'clean', null, (n) => !/jerk|press|pull|grip|deadlift|swing/.test(n)),
  R(/\btire flip|\batlas stones?|\bstrongman loading|\bsandbag shouldering/, 'deadlift'),
  R(/\bkettlebell (one arm |single arm |two arm |double )?swing/, 'romanian_deadlift'),
  R(/\bplate pinch|\bhercules hold|\bfarmer.?s? hold/, 'carry', { variant: 'static' }),
  R(/\bski ?erg|\bski ergometer/, 'pulldown', { position: 'standing' }),
  R(/\bbattl(e|ing) ropes?|\bslams?\b/, 'woodchop'),
  R(/\bjump rope|\bskip rope|\bjumping rope|\bskipping\b/, 'jump'),
  R(/\bjack ?knife/, 'leg_raise'),
  // machines / cardio equipment
  R(/\b(treadmill|elliptical|stationary bike|bike|cycle|cycling|stepmill|stepper|stair (climber|master|machine)|skierg|ergometer|rowing machine|rower|air walker)\b|\browing\b(?! (row|machine))/, 'cardio_machine', null, (n) => !/lying|resistance band|jack knife|bicycle|crunch|rowing row|yoga|pose|boat/.test(n)),
  R(/\b(run|running|jog|jogging|sprint|sprints|high knees?|butt kicks?|a skip|shuffle|carioca|fast feet|drill|speed step|ladder)\b/, 'run', null, (n) => !/lunge|squat|press|row\b|curl|jump|release/.test(n)),
  R(/\bjumping jacks?|\bstar jump|\bseal jack|\b(cross|split|low|squat|push up|plank|power|burpee|jumping) jacks?\b|\bplank jack|\bjacks?\b/, 'jumping_jack', null, (n) => !/knife|step|plank/.test(n)),
  R(/\bmountain climbers?\b|\bspider climb|\bcrawl(ing)?\b|\bbear crawl/, 'mountain_climber'),
  R(/\bburpee|\bsquat thrust|\bsprawl/, 'burpee'),
  R(/\bkicks?\b/, 'leg_raise', null, (n, e) => e.category === 'combat'),
  R(/\blying hip flexion/, 'leg_raise'),
  R(/\bleg hip\b|\bhanging (straight |bent )?(legs?|knees?)|\bleg pull in|\bknee (up|in)\b/, 'leg_raise'),
  R(/\bpush ?ups? to side plank/, 'push_up', { variant: 'rotate' }),
  R(/\bside plank|\bplank\b.*\bside\b|\bside bridge|\bvasisthasana|\bcopenhagen/, 'side_plank'),
  R(/\bplanks?\b|\bhollow|\bab (wheel|roller|rollout)|\broller ?outs?\b|\brollouts?\b|\bbird dog|\bbear hold|\bhover|\bboat\b|\bnavasana|\bdolphin|\bchaturanga|\bdownward|\bupward dog|\bcobra|\b(back|front) lever|\bplanche|\bhuman flag/, 'plank', null, (n) => !/(push ?ups?|pushups?)\b(?! position)/.test(n)),
  R(/\bpunch|\bjab\b|\buppercut|\b(left|right) hook|\bboxing|\bshadow box/, 'woodchop'),
  R(/\bwarrior|\bcrescent|\blow lunge|\bside (walk|step)|\blateral walk|\bmonster walk|\bcrab walk/, 'lunge'),
  R(/\bhip (abduction|adduction)|\bleg abduction|\bleg adduction|\bhip raise lateral/, 'leg_raise'),
  R(/\bfarmer|\bcarry|\bcarries|\bsuitcase (carry|walk)|\byoke\b|\bsled\b.*\b(push|drag|pull)\b(?! (up|down))|\bwalk with/, 'carry'),
  // lower body, most specific first
  R(/\b(romanian|rdl|stiff leg|stiff legged|straight leg deadlift)\b/, 'romanian_deadlift'),
  R(/\bgood morning/, 'good_morning'),
  R(/\bhip thrusts?\b|\bglute (bridge|raise) .*(barbell|machine)|\bbarbell .*(bridge|glute)|\bglute drive|\bfrog pump/, 'hip_thrust'),
  // an abs 'hip raise' lifts the hips off the floor with the legs up: a reverse crunch, not a bridge
  R(/\bhip (raise|lift)/, 'leg_raise', null, (n, e) => e.target === 'abs' && !/bridge|bent knee|crunch|smith/.test(n)),
  R(/\bbridge\b|\bpelvic tilt|\bhip raise|\bglute raise|\bhip lift/, 'glute_bridge', null, (n) => !/hanging|incline leg|press|mountain|leg raise|side (lying|raise)/.test(n)),
  R(/\bcalf|\bheel raise|\btoe raise|\bdonkey calf|\btoe press/, 'calf_raise'),
  R(/\bleg (\w+ )?press|\bhorizontal leg|\bvertical leg press/, 'leg_press'),
  R(/\bleg extension|\bknee extension/, 'leg_extension'),
  R(/\b(legs?|hamstring|nordic|heel) curls?\b|\bnordic\b/, 'leg_curl'),
  R(/\bstep ups?\b|\bstep over|\bbox step/, 'step_up'),
  R(/\bbulgarian|\bsplit squat|\bsplit lunge|\brear foot elevated/, 'split_squat'),
  R(/\blunges?\b|\bcurtsy|\bsingle leg split/, 'lunge'),
  R(/\b(jump|jumps|jumping|hop|hops|hopping|bound|bounds|skip|skips|skipping|leap|tuck jump|box jump|broad jump|plyo|plyometric|depth jump|rope jump)\b|\bjump rope|\bskip rope/, 'jump', null, (n) => !/push ?ups?\b|pushups?\b|pull ?ups?\b/.test(n)),
  // a squat that drives straight into a press is a thruster
  R(/\bsquat (to|and|with) (an )?(overhead |shoulder )?press|\bfull squat with overhead press|\bsquat to shoulder press/, 'thruster'),
  R(/\bwall sit|\bsquats?\b|\bhack squat|\bthruster|\bpistol|\bsissy|\bchair (pose|sit)|\bwide stance|\bsit squat|\bgoblet|\bfrog (squat|pose)|\bgarland|\bmalasana/, 'squat', null, (n) => !/\bsquat (cage|rack)\b|\broman chair/.test(n)),
  R(/\bchest (pass|push|throw)/, 'bench_press'),
  R(/\b(throws?|toss)\b/, 'overhead_press', null, (n) => !/leg raise/.test(n)),
  R(/\bjerk\b|\bclean and press|\bpush press/, 'overhead_press'),
  R(/\bkettlebell (swing|snatch)|\bswing\b|\bpull through/, 'romanian_deadlift', null, (n) => !/arm swing|leg swing/.test(n)),
  R(/\bdeadlift|\bdead lift|\brack pull|\bclean\b|\bsnatch|\bpull from|\bhip hinge|\bhyperextension|\breverse extension|\bback extension|\bsuperman|\breverse hyper/, 'deadlift'),
  // chest
  R(/\bdips?\b|\bbench dip/, 'dip', null, (n) => !/pull up on dip|wide grip pull up|chin|row/.test(n)),
  R(/\bpush ?ups?\b|\bpress ups?\b|\bpushups?\b|\bplyo push|\bhindu|\bdive bomber/, 'push_up'),
  R(/\breverse (fly|flye|flies)|\brear (delt|lateral|fly|flye|raise)|\bface pull|\bbent over (lateral|fly|flye|raise)|\breverse pec|\bw raise|\bposterior delt|\bband pull apart|\bpull apart/, 'rear_delt_fly'),
  R(/\bpec (deck|dec)|\bflys?\b|\bflyes\b|\bflies\b|\bcrossover|\bpec fly|\bbutterfly\b(?! pose)|\bsvend|\bchest squeeze|\bhex press/, 'chest_fly', null, (n) => !/yoga|pose/.test(n)),
  R(/\bpullovers?\b/, 'pullover'),
  R(/\b(bench|chest|floor|incline|decline|hammer strength) press\b|\bchest press|\bpress\b.*\bchest|\bguillotine|\bspoto/, 'bench_press', null, (n) => !/overhead|shoulder|leg press|triceps|tricep|skull|shrug/.test(n)),
  // a dumbbell 'hammer press' is a neutral-grip bench press, not a hammer curl
  R(/\bhammer press\b/, 'bench_press', { grip: 'neutral' }, (n, e) => e.target === 'pectorals' || e.target === 'triceps'),
  // shoulders
  R(/\blateral raise|\bside raise|\bside lateral|\bwall slide|\bscaption|\blateral (delt|deltoid)/, 'lateral_raise', null, (n) => !/leg|hip/.test(n)),
  R(/\bfront raise|\bfront lateral|\bplate raise|\bfront delt raise|\bplate front/, 'front_raise'),
  R(/\bupright row|\bhigh pull\b/, 'upright_row'),
  R(/\bshrugs?\b/, 'shrug'),
  R(/\b(overhead|shoulder|military|arnold|push|seated|standing|behind (the )?(neck|head)|landmine|z|viking|bradford|javelin|jerk|split jerk|cuban) press\b|\bjerk\b|\boverhead (press|extension)|\bshoulder press|\bhandstand|\bpike press|\bpress behind|\bpress overhead/, 'overhead_press', null, (n) => !/triceps|tricep|skull|french|leg press|bench|chest/.test(n)),
  // back
  R(/\bpull ?downs?\b|\bpull down|\blat pull|\blat\b.*(pull|raise)|\bstraight arm (pull|push)|\blat push ?downs?\b|\bpush ?downs? straight arm/, 'pulldown'),
  R(/\bpush ?downs?\b|\bpress ?downs?\b|\bpress down|\btriceps (push|press) ?down|\btricep pushdown/, 'triceps_pushdown'),
  R(/\bpull ups?\b|\bpullups?\b|\bchin ups?\b|\bchinups?\b|\bmuscle ups?\b|\bchin\b|\bpull up|\bclimb(ing)? rope|\brope climb|\bnegative pull/, 'pull_up'),
  R(/\binverted row|\bbody row|\bsuspended row|\bring row|\bsuspension row/, 'bent_over_row'),
  R(/\b(seated|low|cable|machine|lever|leverage|horizontal|iso|isometric|sitting|straight back|wide grip|close grip|t bar) row\b|\brow\b.*\b(machine|cable|seated|band)\b/, 'seated_row', null, (n) => !/standing|bent over|inverted/.test(n)),
  R(/\brows?\b|\browing\b|\brenegade|\bbent over|\bbentover|\bpendlay|\byates|\bgorilla/, 'bent_over_row', null, (n) => !/curl|extension|raise|fly|kickback|press/.test(n)),
  // arms
  R(/\b(wrist|finger|forearm) (curl|extension|roll|flexion)|\bwrist\b.*\b(curl|roll|flexion|extension)|\bwrist roller|\bgrip (strength|crush)|\bplate pinch|\bfarmer.?s? (hold|walk)|\breverse wrist|\bwrist/, 'wrist_curl'),
  R(/\bskull ?crusher|\bfrench press|\btate press|\btriceps?\b.*\bextension|\bextension\b.*\btriceps?|\btricep.*\bextension|\bnose ?breaker|\bjm press|\btriceps? press|\blying (triceps?|tricep) /, 'triceps_extension'),
  R(/\bkick ?backs?\b|\brear drive/, 'triceps_kickback', null, (n, e) => (e.target === 'triceps' || /triceps?|tricep/.test(n)) && !/glute|donkey|leg|hip|butt|fire/.test(n)),
  R(/\b(glute|donkey|hip|leg|butt|rear|reverse leg|fire hydrant|hydrant|bent knee) (kick|kickback|extension|raise)|\bdonkey|\bhydrant|\bkick ?backs?\b/, 'leg_raise'),
  R(/\bjefferson curl/, 'romanian_deadlift'), // a slow roll down the spine, not an arm curl
  R(/\bcurls?\b/, 'biceps_curl', null, (n) => !/curl up|curl ups|leg curl|hamstring curl|wrist curl|crunch|situp|sit up|nordic|ab curl|roll up/.test(n)),
  R(/\bbiceps?\b|\bhammer\b|\bpreacher|\bconcentration|\bzottman|\bspider\b/, 'biceps_curl'),
  // core
  R(/\bside plank|\bplank\b.*\bside\b|\bside bridge|\bvasisthasana|\bcopenhagen/, 'side_plank'),
  R(/\bplanks?\b|\bhollow|\bab (wheel|roller|rollout)|\brollouts?\b|\bbird dog|\bbear hold|\bhover|\bboat pose|\bnavasana|\bdolphin|\bchaturanga|\bplank pose|\bdownward|\bupward dog|\bcobra/, 'plank'),
  R(/\brussian twist|\btwists?\b|\bbicycle|\bspinal twist|\bwindshield|\btorso rotation|\btrunk rotation|\bseated twist|\bside bend|\bbend\b.*\b(side|lateral)|\bsuitcase crunch|\boblique/, 'russian_twist'),
  R(/\bthor lift|\bwood ?chop|\bchop\b|\bpallof|\bpress out|\banti rotation|\bcable (standing |low |high |kneeling )?lift/, 'woodchop'),
  R(/\bleg raises?\b|\bknee raises?\b|\bknee tucks?\b|\bleg lifts?\b|\bflutter|\bscissor|\bdead bug|\bhanging (leg|knee)|\bleg drop|\btoe touch|\bleg lower|\bhip flexor|\bknee (up|in)|\bl sit|\bv up\b(?! sit)|\bjackknife|\bpike\b|\btoes to bar|\bflutter kicks?/, 'leg_raise'),
  R(/\bsit ?ups?\b|\bsitups?\b|\bv ups?\b|\bturkish/, 'sit_up'),
  R(/\bcrunch(es)?\b|\bcurl ?ups?\b|\bab (curl|crunch)|\bcrunches\b|\btorso (flexion|crunch)|\bab machine|\babdominal/, 'crunch'),
  R(/\bpress\b/, null), // placeholder: handled by target below
];

// press with an unknown flavour: resolve by target in the text tier
const rulesPlain = NAME_RULES.filter((r) => r.pattern);

// ---- param inference -------------------------------------------------------
function inferParams(n, e, textLow, pattern) {
  const p = { equipment: e.equipment };
  const t = `${n} ${textLow}`;
  if (/\b(lying|supine(?! grip)|floor|flat on (the )?(floor|bench|back)|on your back|decline|reverse crunch|skull)/.test(n) || /\blie (flat|on|down|face)/.test(textLow) && /bench|floor|back/.test(textLow)) p.position = 'lying';
  if (pattern === 'calf_raise' && p.position === 'lying' && !/\b(lying|supine)\b/.test(n)) delete p.position; // a 'floor' calf raise is stood on the floor
  // 'lever'/'machine' only mean seated for seat-based patterns: a lever hack/belt squat or deadlift is stood
  const STOOD = ['squat', 'split_squat', 'lunge', 'deadlift', 'romanian_deadlift', 'good_morning', 'calf_raise'].includes(pattern);
  if (/\b(seated|sitting)\b/.test(n) || /\b(preacher|concentration)\b/.test(n) && !/\bstanding\b/.test(n) || !STOOD && /\b(machine|lever|leverage)\b/.test(n) && !/\bstanding\b/.test(n)) { if (p.position !== 'lying') p.position = 'seated'; }
  // movement variants patterns.js draws on their own (classifier contract: params.variant)
  const variant = pattern === 'biceps_curl' && /\bconcentration/.test(n) ? 'concentration'
    : pattern === 'biceps_curl' && /\bpreacher|\bscott curl/.test(n) ? 'preacher'
    : pattern === 'biceps_curl' ? curlVariant(n)
    : pattern === 'push_up' ? pushVariant(n)
    : pattern === 'mobility_circle' ? mobilityVariant(n)
    : pattern === 'lunge' ? lungeVariant(n)
    : pattern === 'crunch' ? crunchVariant(n, e)
    : pattern === 'bent_over_row' ? rowVariant(n, e)
    : pattern === 'split_squat' && /\bbulgarian|\brear foot elevated/.test(n) ? 'bulgarian'
    : pattern === 'squat' ? squatVariant(n, e)
    : pattern === 'plank' ? plankVariant(n)
    : pattern === 'russian_twist' ? twistVariant(n)
    : pattern === 'woodchop' ? chopVariant(n)
    : pattern === 'overhead_press' ? pressVariant(n)
    : pattern === 'lateral_raise' ? pickBy(n, LATERAL_V)
    : pattern === 'front_raise' ? pickBy(n, FRONT_V)
    : pattern === 'rear_delt_fly' ? pickBy(n, REAR_V)
    : pattern === 'chest_fly' && !/\blow\b/.test(n) ? pickBy(n, FLY_V)
    : pattern === 'pulldown' ? pickBy(n, PULLDOWN_V)
    : pattern === 'leg_curl' ? pickBy(n, LEG_CURL_V)
    : pattern === 'chest_fly' && /\blow\b/.test(n) && !/\bhigh\b/.test(n) ? 'low'
    : pattern === 'handstand' && /\bpush|\bpress/.test(n) ? 'press' : null;
  if (variant) p.variant = variant;
  else if (FAMILY_V[pattern]) { const v = pickBy(n, FAMILY_V[pattern]); if (v) p.variant = v; }
  if (pattern === 'lunge') { // where the load rides (patterns.js lungeLoad)
    const a = /\boverhead|\bhands overhead|\boverhead reach/.test(n) ? 'overhead' : /\bfront rack/.test(n) ? 'rack' : /\bgoblet/.test(n) ? 'goblet' : null;
    if (a) p.arms = a;
    if (/\blow lunge|\banjaneyasana|\blong distance lunge/.test(n)) p.knee = 'down';
  }
  if (pattern === 'leg_raise') { const lv = legVariant(n, e, textLow); if (lv) p.variant = lv; }
  if (pattern === 'squat' && /machine/.test(e.equipment)) { // hack squat sled vs pendulum / belt squat (patterns.js squat)
    const mk = e.machineKind || '';
    const m = /pendulum/.test(n) || mk === 'squat-machine' ? 'pendulum' : /\bbelt\b/.test(n) || mk === 'belt-squat' ? 'belt' : /hack|v-?squat/.test(n) || mk === 'hack-squat' ? 'hack' : null;
    if (m) p.machine = m;
  }
  if (/\bkneeling|\bhalf kneeling|\bon (your )?knees|\ball fours|\bquadruped/.test(n)) p.position = 'kneeling';
  if (/\b(hanging|hang|pull ?up|chin ?up|toes to bar|muscle up)\b/.test(n) && !/hanging band|\bhang (position|squat|clean|snatch|power)|from the hang/.test(n) && !(['stretch_static', 'mobility_circle'].includes(pattern) && /\b(lying|supine|seated|sitting|kneeling)\b/.test(n))) p.position = 'hanging';
  if (/\b(front|back) lever/.test(n) && pattern === 'plank') p.position = 'hanging'; // a lever hangs from a bar
  if (/\b(prone|face down|superman|incline (dumbbell )?(row|curl)|chest supported)\b/.test(n) || /\blie (face down|prone)|\bon your (stomach|belly)/.test(textLow) && /prone|stomach|belly|face down/.test(n + textLow.slice(0, 200))) p.position = p.position || 'prone';
  if (!p.position && /\bstanding|\bstand\b/.test(n + ' ' + textLow.slice(0, 160))) p.position = 'standing';
  if (!p.position) {
    if (['bench_press', 'chest_fly', 'pullover', 'triceps_extension', 'crunch', 'sit_up', 'glute_bridge', 'hip_thrust', 'leg_raise'].includes(pattern) && /\bbench|lie |lying|floor|back\b/.test(textLow.slice(0, 220))) p.position = 'lying';
    else if (['leg_press', 'leg_extension', 'leg_curl', 'seated_row', 'pulldown'].includes(pattern)) p.position = 'seated';
    else if (['pull_up', 'dip'].includes(pattern)) p.position = 'hanging';
    else if (pattern === 'russian_twist') p.position = 'seated';
    else if (['push_up', 'plank', 'side_plank', 'mountain_climber', 'burpee'].includes(pattern)) p.position = 'prone';
    else if (!['stretch_static', 'mobility_circle', 'cardio_machine', 'neck'].includes(pattern)) p.position = 'standing';
  }
  // a named stretch held sitting, lying, face down or kneeling gets a floor pose of its own (patterns.js STRETCH_KINDS);
  // an arm or neck stretch keeps its own kind and is set down on that base (patterns.js settle)
  const DOWN = ['seated', 'lying', 'kneeling', 'prone'].includes(p.position);
  if (pattern === 'stretch_static') {
    const sk = stretchKind(n), k = DOWN ? floorKind(n, regionOf(n, e), p.position, sk) : sk;
    if (k) p.kind = k;
  }
  if (DOWN && /\bchair\b/.test(n)) p.base = 'chair';
  else if (DOWN && /\b(on (the )?floor|floor|mat)\b/.test(n)) p.base = 'floor';
  // what the body rests on that the movement itself does not draw (patterns: supports.js fitSupports)
  if (/\b(stability|swiss|exercise|physio|gym) ball\b/.test(n) && /\bwall\b/.test(n) && ['squat', 'calf_raise'].includes(pattern)) p.support = 'wallball'; // the ball between the lower back and a wall
  else if (/\b(stability|swiss|exercise|physio|gym) ball\b|\bon (a |the )?ball\b/.test(n) && !/\bbosu|\bmedicine|\bwall ball\b/.test(n)) p.support = 'ball';
  else if (/\bwall (sit|squat)|\bback (on|against) (the )?wall|\bagainst (a |the )?wall\b/.test(n) && ['squat', 'jump'].includes(pattern)) p.support = 'wall';
  else if (/\bparallel bars?\b|\bdip (bars?|station|stand)\b|\bcaptain'?s chair|\bvertical knee raise|\bvertical leg raise/.test(n)) p.support = 'bars';
  if (p.support === 'ball' && p.position === 'standing' && /\bsit|seated|on (a |the )?(exercise|stability|swiss) ball|on exercise ball/.test(n)) {
    if (['biceps_curl', 'overhead_press', 'lateral_raise', 'front_raise', 'triceps_extension', 'shrug', 'rear_delt_fly'].includes(pattern)) p.position = 'seated';
    else if (['bench_press', 'chest_fly', 'pullover'].includes(pattern)) p.position = 'lying';
  }
  if (/\bincline\b|\bpike\b|\bfeet elevated/.test(n) && !/decline/.test(n)) p.incline = pattern === 'push_up' && /feet|decline/.test(n) ? 'decline' : 'incline';
  else if (/\bdecline\b|\bfeet elevated|\bfeet on/.test(n)) p.incline = 'decline';
  else if (['bench_press', 'push_up', 'chest_fly', 'crunch', 'sit_up', 'bent_over_row', 'biceps_curl', 'lateral_raise'].includes(pattern)) p.incline = 'flat';
  if (/\b(one|single|alternating|alternate|unilateral|1)[ ]?(arm|leg|hand|side|knee|foot)\b|\bsingle\b|\bone[ -]legged|\bone leg|\bone arm|\balternate|\balternating|\bpistol|\bbulgarian|\bsplit|\blunge|\bstep up|\bkickback|\bconcentration/.test(n)) p.unilateral = true;
  if (/\bunderhand|\bsupinated|\breverse grip|\bchin\b|\bchin ?up/.test(n) || (/\bunderhand|\bsupinated|\bpalms (facing|up)/.test(textLow.slice(0, 200)) && /curl|row|pull/.test(pattern))) p.grip = 'underhand';
  if (/\bhammer|\bneutral|\bparallel grip|\bv bar|\bv handle|\brope\b|\bhammer curl/.test(n) || /\bneutral grip|\bpalms facing each other|\bpalms facing (in|inward)/.test(textLow)) p.grip = 'neutral';
  if (!p.grip && /\bpull ?up\b/.test(n) && !/\bchin/.test(n)) p.grip = 'overhand';
  if (!p.grip && /\bpull ?up\b|\bbench press|\bupright row|\bpulldown|\bbent over row|\bwrist/.test(n) || /\boverhand|\bpronated|\bpalms (facing )?down/.test(textLow.slice(0, 200)) && /row|pull|press|curl/.test(pattern)) p.grip = 'overhand';
  if (/\breverse curl/.test(n)) p.grip = 'overhand';
  if (['stretch_static', 'mobility_circle'].includes(pattern)) p.stretchRegion = e.target !== 'cardiovascular system' ? e.target : e.bodyPart;
  if (pattern === 'stretch_static' || pattern === 'mobility_circle') p.stretchRegion = regionOf(n, e);
  if (pattern === 'neck') p.stretchRegion = 'neck';
  return p;
}
// leg_raise is a family (patterns.js LEG_VARIANTS): which leg lift, from the name first, then the set-up.
function legVariant(n, e, text) {
  const kneel = /\bkneeling|\ball fours|\bquadruped|\bon (your )?knees/.test(n) && !/half kneeling/.test(n);
  const seated = /\bseated|\bsitting/.test(n);
  const machine = seated || /lever|machine/.test(n + ' ' + (e.equipment || ''));
  const standing = !kneel && !seated && /\bstanding|\bstand\b|cable|band/.test(n) && !/lying|on (your )?side/.test(n);
  if (/\bflutter/.test(n)) return 'flutter';
  if (/\bscissors?\b/.test(n)) return 'scissor';
  if (/\bdead ?bug/.test(n)) return 'dead_bug';
  if (/\bv[ -]?ups?\b|\bjack ?knife|\bv sit/.test(n)) return 'v_up';
  if (/\btoes? touch|\btoe reach|\breach(es)? (to|for) (the )?toes/.test(n) && !standing) return 'toe_touch';
  if (/\bclam ?shells?|\bclam\b/.test(n)) return 'clamshell';
  if (/\b(fire )?hydrants?\b/.test(n)) return 'fire_hydrant';
  if (/\bdonkey|\bbent knee (kick|kickback|hip extension)/.test(n)) return 'donkey_kick';
  if (e.category === 'combat' || /\bkickboxing|\b(front|snap|push|martial) kick|\bboxing/.test(n)) {
    if (/\bknee kick|\bknee strike/.test(n)) return 'knee_strike';
    if (/\broundhouse|\bhook kick/.test(n)) return 'roundhouse';
    if (/\baxe kick/.test(n)) return 'axe';
    if (/\bback kick|\bspin back|\bheel push/.test(n)) return 'back_kick';
    if (/\bside kick/.test(n)) return 'side_kick';
    return 'front_kick';
  }
  if (kneel && /\babduct|\bside kick|\bside (leg )?(raise|lift)/.test(n)) return 'fire_hydrant';
  if (/\badduct/.test(n)) return machine && !standing ? 'seated_adduction' : standing ? 'standing_adduction' : /\blying|\bside|\bfloor/.test(n) ? 'side_adduction' : 'standing_adduction';
  if (/\babduct|\bside (leg )?(raise|lift)|\blateral (leg )?(raise|lift)|\bhip raise lateral/.test(n)) return machine && !standing ? 'seated_abduction' : standing ? 'standing_abduction' : 'side_abduction';
  if (/\bkick ?backs?|\b(glute|hip|rear|reverse|back) (leg )?(kick|extension)|\b(rear|reverse|glute) leg (raise|lift)|\bkicks?\b/.test(n)) {
    if (kneel) return /\bbent/.test(n) ? 'donkey_kick' : 'straight_kickback';
    if (/\blying/.test(n)) return /\bside/.test(n) ? 'side_abduction' : 'straight_kickback';
    if (standing || /\bcable|\bband/.test(e.equipment || '')) return 'standing_kickback';
    return /\bbent/.test(n) ? 'donkey_kick' : 'straight_kickback';
  }
  if (/\bthrust|\bbridge/.test(n)) return null;
  if (/\bdragon flag/.test(n)) return 'dragon_flag';
  if (/\bl[ -]sit|\bseated in out|\bsitting floor leg raise|\bseated leg raise on floor/.test(n)) return 'l_sit';
  if (/\bcaptain'?s? chair|\bparallel bars? leg raise|\bvertical (knee|leg) raise|\bon parallel bars/.test(n)) return /\bknee|\bbent/.test(n) ? 'hang_knee' : 'captain';
  if (/\bhundred/.test(n)) return 'hundred';
  if (/\bheel touch|\bheel tap|\btoe tap leg/.test(n)) return 'heel_tap';
  if (/\brollover|\broll over|\brocker/.test(n)) return 'rollover';
  if (/\bair cycles?|\bair bike|\bcycling/.test(n)) return 'cycle';
  if (/\bcriss cross|\blying leg cross|\bfigure (8|eight)/.test(n)) return 'scissor';
  if (/\bside lying .*leg raise|\bleg (lift|raise) (to )?side|\blying leg lift side/.test(n)) return 'side_abduction';
  if (/\bpulse up/.test(n)) return 'hip_lift';
  const hang = /\bhanging|\bcaptain|\bchair|\bdip station|\bon bar|\bto bar|\bpull ?up bar/.test(n);
  if (hang) {
    if (/\btoes? to (the )?bar|\bknees to elbow|\bwindshield/.test(n)) return 'toes_to_bar';
    if (/\boblique|\btwist|\bside|\bwiper/.test(n)) return 'hang_oblique';
    if (/\bknee|\btuck|\bbent/.test(n)) return 'hang_knee';
    return null;
  }
  if (standing || kneel || seated || /\bstand/.test(text.slice(0, 200)) && !/\blie\b|\blying/.test(text.slice(0, 200))) return null;
  if (/\bcorkscrew|\btwist(ed)?\b|\bcircles?\b|\bwindmill/.test(n)) return 'corkscrew';
  if (/\bhip (lift|raise|up)|\bhips? up|\bpush ?up to the ceiling|\breach the ceiling/.test(n)) return 'hip_lift';
  if (/\bhold\b|\bcontrol balance|\bhollow|\bisometric/.test(n)) return 'hold';
  if (/\bbent knee|\bknees? bent|\bbent leg|\bslightly bent|\bknee raise|\btuck|\bknee up/.test(n)) return 'bent_knee';
  if (/\balternat|\bsingle leg|\bone leg|\bhip flexor|\bmarch/.test(n)) return 'alternate';
  return null;
}
// biceps_curl by name (patterns.js CURL_VARIANTS): where the upper arm sits.
function curlVariant(n) {
  for (const [re, v, not] of [
    [/\bspider|\bprone|\bchest support|\bover incline bench/, 'spider'],
    [/\bincline/, 'incline'],
    [/\bbent over curl|\bbent over .*curl/, 'bent'],
    [/\bdrag/, 'drag'],
    [/\boverhead (biceps? )?curl|\bhigh curl/, 'overhead'],
    [/\blying\b(?!.*towel)|\bsupine/, 'lying', /\bside lying|\broll\b/],
    [/\bcross (body|chest)/, 'cross'],
  ]) if (re.test(n) && !(not && not.test(n))) return v;
  return null;
}
// bent_over_row by name (patterns.js ROW_VARIANTS): what holds the body up.
function rowVariant(n, e) {
  if (/\bstanding\b/.test(n) && /cable|band/.test(e.equipment || '') && !/bent over/.test(n)) return 'standing';
  for (const [re, v] of [
    [/\brenegade/, 'renegade'],
    [/\binverted|\bunder (a )?table|\bbetween (3 )?chairs|\bbed sheet|\bdoorway|\bbody row|\bring row|\bsuspended row|\bsuspension row|\b(standing|squatting) (close grip |one arm |close-grip one arm |close-grip )?row|\bwith towel/, 'inverted'],
    [/\bseal|\blying .*row on rack|\blying row|\bcambered bar lying/, 'seal'],
    [/\bchest support|\bincline (bench )?(\w+ )?row|\bhead supported|\bincline .*row|\bprone row/, 'chest'],
    [/\bpendlay|\bdeadstop/, 'pendlay'],
    [/\blandmine|\bt ?bar/, 'tbar'],
  ]) if (re.test(n)) return v === 'inverted' && /\bbent knees?/.test(n) ? 'inverted_bent' : v;
  return null;
}
// crunch by name (patterns.js CRUNCH_VARIANTS): the set-up and what moves.
function crunchVariant(n, e) {
  const eq = e.equipment || '';
  for (const [re, v] of [
    [/\broll ?up|\broll overs?|\broll down/, 'roll_up'],
    [/\brolling|\bseal\b|\bboomerang/, 'rolling'],
    [/\bteaser/, 'teaser'],
    [/\bcrunch hold|\bhold crunch|\bisometric crunch/, 'hold'],
    [/\breverse crunch|\bhip crunch|\bbottoms ?up|\bpull in|\bcable tuck reverse/, 'reverse'],
    [/\bkneeling .*crunch|\bkneeling ab crunch/, 'kneeling'],
    [/\b(lever|machine) .*seated .*crunch|\bseated crunch \(|\blever seated|\bcable seated crunch/, 'seated'],
    [/\bstanding .*crunch|\bstanding ab crunch/, 'standing'],
    [/\bside crunch|\boblique crunch/, 'side'],
    [/\btwist|\bcross body|\belbow to knee|\bopposite|\bhand opposite|\bknee touch|\bheel touch/, 'twist'],
    [/\bstability ball|\bexercise ball|\bon bosu/, 'ball'],
    [/\btuck|\bfrog|\bv crunch|\bcocoon|\bgroin|\b8 leg/, 'tuck'],
    [/\bhands overhead|\boverhead crunch|\barms overhead/, 'overhead'],
    [/\barms straight|\bstraight arms?|\blong arm|\bcurl ?up/, 'reach'],
    [/\bfeet on bench|\blegs on|\bstraight leg up|\blegs up/, 'feet_up'],
  ]) if (re.test(n)) return v === 'seated' && !/lever|machine|cable/.test(n + eq) ? null : v;
  return null;
}
// lunge by name (patterns.js LUNGE_VARIANTS): which way the step goes.
function lungeVariant(n) {
  for (const [re, v] of [
    [/\bside (walk|step)|\blateral walk|\bmonster walk|\btoe side walk/, 'side_walk'],
    [/\bwarrior|\bcrescent|\blow lunge|\bhigh lunge|\banjaneyasana|\bhumble|\blunge pose|\blong distance lunge|\bwarming up in lunge/, 'hold'],
    [/\bcurts(e)?y|\bcrossover reverse|\blunge back crossover|\bside cross lunge/, 'curtsy'],
    [/\blateral lunge|\bside lunge|\bdiagonal lunge/, 'lateral'],
    [/\b(rear|reverse|backward|step back) lunge|\brear lunge|\breverse lunge/, 'reverse'],
    [/\bwalking/, 'walking'],
    [/\bstatic lunge/, 'static'],
  ]) if (re.test(n)) return v;
  return null;
}
// mobility_circle by name (patterns.js MOB_VARIANTS); null keeps the body area's own circle.
function mobilityVariant(n) {
  if (/^roll\b|\broll(er)? ball|\bfoam roll/.test(n)) {
    if (/forearm|wall/.test(n)) return null;
    if (/quad|rectus femoris|vastus|tibialis anterior|iliopsoas|psoas|iliacus|pec|chest|abdom|diaphragm|adductor|front shoulder/.test(n)) return 'roll_front';
    if (/glute|hamstring|piriformis|calf|calves|peroneus|peroneal|popliteal|tibialis posterior|foot|tensor|gluteus/.test(n)) return 'roll_seat';
    return 'roll_back';
  }
  for (const [re, v] of [
    [/\bhalo\b|\baround head|\baround the head/, 'halo'],
    [/\bpass through|\bdislocate/, 'pass_through'],
    [/\bside to side leg swing|\blateral leg swing/, 'leg_swing_side'],
    [/\bshoulder circle|\bscapula elevation|\bshoulder rolls?\b/, 'shoulder_roll'],
    [/^shoulder flexion|\bshoulder flexion back to wall|\balternate shoulder flexion/, 'shoulder_flex'],
    [/^shoulder abduction/, 'shoulder_abd'],
    [/\blying single leg circle|\bside lying leg circle|\blying leg circle/, 'leg_circle'],
  ]) if (re.test(n)) return v;
  return null;
}
// push_up by name (patterns.js PUSH_VARIANTS): hands, pivot and feet.
function pushVariant(n) {
  for (const [re, v] of [
    [/\bwall\b(?! supported)|\bpush with chair/, 'wall'],
    [/\bclap|\bplyo|\bdrop push|\bexplosive|\bjump(ing)? push|\bsuperman push/, 'plyo'],
    [/\bplanche/, 'planche'],
    [/\brotat|\btwist push|\bt push|\bpush ups? to t\b/, 'rotate'],
    [/\bcorkscrew/, 'corkscrew'],
    [/\bbird dog push/, 'bird_dog'],
    [/\bpush ups? in child|\bpush ups? to child/, 'child'],
    [/\bchest tap push/, 'shoulder_tap'],
    [/\bclock|\baround the (world|clock) push/, 'clock'],
    [/\bcross arms?|\bcrossed (arms?|hands?)/, 'crossed'],
    [/\bcross ?body|\bcross ?over push/, 'cross'],
    [/\bhand by hand|\bin and out push/, 'hand_walk'],
    [/\bspider ?(man)? push/, 'spider'],
    [/\bstagger/, 'staggered'],
    [/\bside push ups? with towel|\bslid(e|ing) push/, 'slide'],
    [/\bknee (drive|tuck|tap|chest)|\bknee to|\bgrasshopper|\bkick through|\bleg kick|\bknee\) push|\b\(knee chest\)/, 'knee_drive'],
    [/\bisometric|\bhold push|\bchaturanga|\bpush up hold/, 'hold_low'],
    [/\bhands? release|\brelease push|\bpush up w\b/, 'release'],
    [/\bhindu|\bdive ?bomber|\bcobra push/, 'hindu'],
    [/\blower arms|\belbow push|\bforearm push|\bplank to push|\bplank up/, 'forearm'],
    [/\bpike/, 'pike'],
    [/\barcher/, 'archer'],
    [/\bshoulder tap/, 'shoulder_tap'],
    [/\bscapula|\bpush ?up plus/, 'scapula'],
    [/\bdecline|\bfeet elevated|\belevated push/, 'decline'],
    [/\bkneeling|\bon knees|\bknee push|\bmodified push/, 'knee'],
    [/\bdiamond|\bclose[ -]grip|\bnarrow|\btriangle/, 'close'],
    [/\bwide/, 'wide'],
  ]) if (re.test(n)) return v;
  return null;
}
// squat by name (patterns.js SQUAT_VARIANTS); null keeps the plain back / goblet / dumbbell squat.
function squatVariant(n, e) {
  const sled = /\b(lever|sled|hack|pendulum|belt|machine|pilates)\b/.test(n);
  for (const [re, v] of [
    [/\bpistol|\b(one|single) leg(ged)? (bench |low box |wall |quarter )?squat|\bone leg squat/, 'pistol'],
    [/\bskater|\bshrimp/, 'skater'],
    [/\bsissy/, 'sissy'],
    [/\bcossack|\bside squat|\blateral squat|\bside to side squat/, 'cossack'],
    [/\bwall sit|\bsit \(?wall|\bwall .*hold|\bmarch sit/, 'wall_sit'],
    [/\bwall (squat|slide)|\bball wall squat|\bsquat .*wall\)/, 'wall_slide'],
    [/\bzercher/, 'zercher'],
    [/\bcurts(e)?y/, 'curtsy'],
    [/\b(elevated|raised) heels?|\bheels? (elevated|raised|squat)/, 'heel_elevated'],
    [/\bchair pose|\butkatasana/, 'chair_pose'],
    [/\btwist squat|\bsquat (with )?twist|\bwood ?chop squat/, 'twist'],
    [/\bstep ?down|\bpatrick step|\bpoliquin step|\bpeterson step/, 'step_down'],
    [/\btip ?toe|\bon toes|\bcalf raise/, 'tiptoe'],
    [/\blow bar/, 'low_bar'],
    [/\bhigh bar|\bolympic squat|\bfull squat|\bass to grass|\batg/, 'high_bar'],
    [/\bpause|\bpaused|\btempo squat/, 'pause'],
    [/\bsit squat|\bsquat sit/, 'box'],
    [/\bduck walk/, 'deep'],
    [/\boverhead squat|\bsquat \(arms overhead\)|\bsquat arms overhead|\bsnatch grip squat/, 'overhead'],
    [/\bsquat to overhead reach/, 'reach'],
    [/\bfront (chest )?squat|\bclean grip (front )?squat|\bfront bench squat|\bbench front squat/, 'front'],
    [/\bsumo|\bwide (stance )?squat|\bplie|\bside to wide/, 'sumo'],
    [/\bbox squat|\bbench (full )?squat|\bsquat to bench|\bchair squat|\bbench one leg/, 'box'],
    [/\bgarland|\bmalasana|\bprayer squat|\bpotty squat|\bsquat mobility|\bfull squat mobility|\bholding squat|\bfrog squat/, 'deep'],
    [/\bprisoner/, 'prisoner'],
    [/\bnarrow (stance )?squat/, 'narrow'],
    [/\bquarter squat|\bhalf squat|\bjerk dip|\bpulse/, 'partial'],
  ]) if (re.test(n) && (!sled || /pistol/.test(n))) return v;
  return null;
}

// the families patterns.js gives their own members since 1.5 (FAMILIES there): [regex on the name, variant, not?]
const FAMILY_V = {
  deadlift: [
    [/\bsumo\b(?!.*high pull)/, 'sumo'], [/\brack pull|\bfrom blocks|\bpin pull/, 'rack_pull'], [/\b(single|one) leg|\bone legged|\bkickstand|\bsingle leg/, 'single_leg'],
    [/\bsuitcase|\bone arm side deadlift/, 'suitcase'], [/\breverse hyper|\breverse (back )?extension|\breverse hyperextension/, 'reverse_hyper'],
    [/\bsuperman row|\bw to y|\bsuperman .*towel/, 'superman_row'], [/\bswan\b|\bextension with press/, 'swan'], [/\btwist superman|\bsuperman twist/, 'superman_twist'],
    [/\b(floor|lying) (floor )?(hyperextension|back extension)|\blying back extension|\bfloor hyperextension/, 'floor_ext'],
    [/\bhyperextension|\bback extension|\bglute ham hyper/, 'hyper', /\blying|\bfloor|\bsuperman|\breverse/],
  ],
  romanian_deadlift: [
    [/\bswing\b/, 'swing', /\barms?\b|\bcurl|\brear delt|\bpull up|\bchair|\bbatwing/], [/\bpull through/, 'pull_through'], [/\bglute ham raise|\bglute-ham/, 'glute_ham'],
    [/\bjefferson/, 'jefferson'], [/\b(single|one) (stiff )?leg|\bsingle leg|\bone leg/, 'single_leg'],
  ],
  calf_raise: [
    [/\btibialis|\btoe raise|\bdorsi ?flexion|\bsitting toe/, 'tibialis'], [/\bdonkey/, 'donkey'], [/\bcalf (forward |side to side )?jump|\bsingle leg calf jump/, 'jump'],
    [/\b(sled|lever) .*calf press|\bcalf press on leg press|\bleg press/, 'press', /\bseated/], [/\b(single|one) leg/, 'single_leg'],
  ],
  jump: [
    [/\bjump rope|\bskip rope|\bdouble under|\bskipping/, 'rope'], [/\bpogo|\btoe jump|\brepeated small jumps|\belastic bed|\bsquare hop/, 'pogo'], [/\btuck jump/, 'tuck'],
    [/\bdepth jump to broad|\bdepth jump to long/, 'depth_broad'],
    [/\bbox jump down with one leg|\bjump down .*one leg|\bdepth (jump|drop) .*(single|one) leg/, 'depth_stick'],
    [/\bdepth jump|\bbox drop jump|\bbox jump down|\bdepth drop|\bdrop jump\b(?! squat)/, 'depth'],
    [/\bbox jump|\bjump box|\bjump on fit box|\bjump step box|\bstair jump|\bsplit jump to box/, 'box'], [/\bskater/, 'skater'], [/\bsplit jump|\bjump split|\bscissor jumps/, 'split'],
    [/\bbroad jump|\blong jump|\bforward jump/, 'broad'], [/\blateral (box |hurdle )?(jump|hop|bound)|\bside to side (hop|jump)|\bside jump|\bzigzag/, 'lateral'],
    [/\bsingle leg (hop|hopping|pogo|vertical)|\bsingle leg lateral hop|\b4 way single leg hop/, 'single_leg'], [/\bjump(ing)? squat|\bsquat jump|\bplyo squat|\bjumping pistol/, 'squat'],
  ],
  bench_press: [
    [/\bfloor (chest )?press|\bon floor|\bfloor press/, 'floor'], [/\balternat/, 'alternate'], [/\bwide/, 'wide'], [/\bclose|\bnarrow|\bsqueeze|\bdiamond/, 'close'],
  ],
  overhead_press: [
    [/\bclean and (press|jerk)|\bclean press|\bcurl to (shoulder )?press/, 'clean_press'], [/\b(throw|toss)\b/, 'throw'], [/\bcuban/, 'cuban'],
    [/\balternat|\bseesaw/, 'alternate'],
  ],
  triceps_extension: [
    [/\btate/, 'tate'], [/\bincline/, 'incline'], [/\bbent over/, 'bent_over'], [/\bhigh pulley|\bhigh cross|\bcable high/, 'cable_high'], [/\blever|\bmachine/, 'machine', /\bsmith/],
  ],
  pull_up: [
    [/\bmuscle ?up/, 'muscle_up'], [/\bscapular/, 'scapular'], [/\barcher/, 'archer'], [/\brope (climb|pull)|\bclimb/, 'rope_climb'], [/\bhold\b|\bisometric|\btop pull up/, 'hold'],
    [/\bseated|\blow bar|\bbetween chairs|\bin squatting/, 'low_bar'],
  ],
  glute_bridge: [
    [/\bwide .*pulse|\bpulse|\bwide glute/, 'wide_pulse'], [/\bsliding|\bslider|\btowel|\bbridge curl/, 'slide'], [/\bleg over knee|\bfigure (4|four)|\bcrossed/, 'figure4'],
    [/\bshoulder bridge|\bsetu|\bbridge pose|\bbridge hold/, 'pose'],
    [/\bmarch|\bwalk\b/, 'march'], [/\bfrog/, 'frog'], [/\bpelvic tilt\b(?! into)/, 'tilt'], [/\bon bench|\belevated|\bon stability ball|\bball\b|\blegs on bench/, 'feet_up'],
    [/\bstraight leg glute|\bhamstring bridge|\bheel glute/, 'straight'],
  ],
  hip_thrust: [[/\bfrog/, 'frog'], [/\bkneeling|\bon knees|\bkneeling glute/, 'kneeling'], [/\bstanding/, 'standing'], [/\bsingle leg|\bstaggered/, 'single_leg']],
  wrist_curl: [
    [/\bbehind (the )?back|\bback wrist/, 'behind'], [/\bwrist roller|\bwrist roll\b/, 'roller'], [/\bhang\b|\bhandboard/, 'hang'],
    [/\bsqueeze|\bgripper|\btorsion|\bmas wrestling|\bfingal|\bapollon|\bhalf crimp|\bopen hand grip/, 'squeeze'], [/\bstanding/, 'standing'],
  ],
  run: [
    [/\bhigh knee/, 'high_knees'], [/\bbutt kick/, 'butt_kicks'], [/\bshuffle|\bside shuttle|\blateral speed step/, 'shuffle'], [/\bsprint/, 'sprint'],
    [/\bwalk|\bmarching|\bwalking/, 'walk'],
    [/\bquick feet|\bquick step|\bfast feet|\btrot/, 'quick_feet'], [/\bpranc|\bskips?\b|\bskipping/, 'prance'], [/\bstair|\bstep up run/, 'stair'], [/\bknee bends?/, 'knee_bends'],
    [/\bladder|\bdot drill|\bagility|\bquick step drill|\b1 2 stick|\b(t|x|l|cone|123 back|balloon) drill/, 'ladder'], [/\bbackwards? run|\brun backwards?|\bretro run/, 'backward'],
  ],
  cardio_machine: [
    [/\browing|\brower/, 'rower'], [/\belliptical|\bcross trainer|\bwave machine/, 'elliptical'], [/\bstepmill|\bstepper|\bstair/, 'stair'],
    [/\btreadmill/, 'walk', /\brun\b/], [/\bhands bike|\barm (bike|ergometer)|\bupper body ergometer/, 'arm_bike'],
  ],
  dip: [[/\bbench dip .*legs on bench|\bfeet (on|up)/, 'bench_feet_up'], [/\bbench|\bbetween (chairs|benches)|\bchair dip|\bdips between/, 'bench'], [/\bchest dip|\bwide[ -]grip chest dip/, 'chest'], [/\bscapula|\bdip hold|\bshrug/, 'scapula'],[/\blever|\bmachine/, 'machine'], [/\bstraight bar/, 'straight_bar'], [/\bon floor|\bfloor/, 'floor']],
  sit_up: [[/\barms? overhead|\boverhead (full )?sit|\barms? (extended )?above/, 'overhead'], [/\bprisoner|\bhands behind (the )?head/, 'prisoner'], [/\bstraight leg|\blegs? straight|\bv\. ?sit/, 'straight_leg'],
    [/\bturkish/, 'get_up'], [/\bglute ham/, 'ghd'], [/\bdecline/, 'decline'], [/\bbutterfly|\bfrog sit/, 'butterfly'], [/\btwist|\belbow to knee|\bcross/, 'twist']],
  side_plank: [[/\belbow to knee|\boblique crunch|\bside plank crunch|\bknee tuck/, 'crunch'], [/\brotation|\btwist|\bthread/, 'rotate'],[/\bstar\b|\bwith raised leg|\bhip abduction \(star/, 'star'], [/\bleg (lift|raise)|\bhip abduction/, 'leg_lift'], [/\bbent knee|\bbent leg|\bkneeling|\bbeginner/, 'knee'], [/\bdip|\bhip drop/, 'dip']],
  step_up: [[/\blateral|\bcrossover|\bside/, 'lateral'], [/\bknee (raise|drive)/, 'knee_drive']],
  leg_press: [[/\bhorizontal|\bseated leg press/, 'horizontal'], [/\bvertical/, 'vertical']],
  leg_extension: [[/\bstanding|^knee extension/, 'standing'], [/\bone leg|\bsingle|\balternate/, 'single']],
  seated_row: [[/\bone arm|\bsingle arm|\balternating/, 'one_arm'], [/\bwide/, 'wide']],
  carry: [[/\boverhead/, 'overhead'], [/\bsuitcase|\bunilateral/, 'suitcase'], [/\bgoblet|\bbear hug|\bzercher|\bshield|\btimber/, 'front'], [/\byoke|\bshoulders\)/, 'yoke'],
    [/\bsled (backward )?push|\btorque tank/, 'sled_push'], [/\bsled .*(drag|pull)/, 'sled_drag']],
  shrug: [[/\bbehind (the )?back|\bback (wide )?shrug/, 'behind'], [/\boverhead/, 'overhead'], [/\bparallel bars|\binverted shrug/, 'dip_bars'], [/\bhanging/, 'hang']],
  triceps_kickback: [[/\bseated/, 'seated'], [/\bone arm|\bsingle arm/, 'bench', /\bcable|\bband/]],
  good_morning: [[/\bseated|\bsitting/, 'seated'], [/\bsingle leg/, 'single_leg']],
  upright_row: [[/\bsumo high pull/, 'sumo_high_pull'], [/\bhigh pull/, 'high_pull']],
  jumping_jack: [[/\bcriss cross|\bcross (jump )?jacks?/, 'cross'], [/\bsquat jack|\blow jacks|\bplyo jacks/, 'squat'], [/\bsplit jacks/, 'split'], [/\bpush up jack/, 'plank']],
  mountain_climber: [[/\bbear crawl/, 'bear'], [/\bcross (body|kick)|\bcross body/, 'cross'], [/\bspider/, 'spider']],
  burpee: [[/\bpush up/, 'push_up'], [/\bsquat thrust/, 'no_jump']],
  neck: [[/\bside lying/, 'side_lying'], [/\bside|\bbend/, 'side'], [/\btwist|\brotation/, 'turn'], [/\blying neck flexion|\blying chin|\bweighted lying neck flexion/, 'lying_flex'], [/\blying neck extension|\bprone/, 'prone_ext']],
  pullover: [[/\blever|\bmachine/, 'machine'], [/\bbent arm/, 'bent_arm'], [/\bon floor/, 'floor'], [/\bexercise ball|\bstability ball/, 'ball']],
  split_squat: [[/\bfront (foot|leg) elevated/, 'front_elevated']],
  clean: [[/\bpull\b/, 'pull'], [/\bhang/, 'hang'], [/\bmuscle/, 'muscle'], [/\bfull clean|\bsplit clean/, 'full']],
  snatch: [[/\bhang/, 'hang'], [/\bpower/, 'power'], [/\bmuscle/, 'muscle']],
};
// first [regex, variant, not?] whose regex matches the name (and its `not` does not)
function pickBy(n, table) {
  for (const [re, v, not] of table) if (re.test(n) && !(not && not.test(n))) return v;
  return null;
}
// plank by name (patterns.js PLANK_VARIANTS): the hold or drill and what the body rests on.
function plankVariant(n) {
  return pickBy(n, [
    [/\bfront lever (raise|reps)|\bnegative front lever/, 'lever_raise'],
    [/\badvanced tuck(ed)? front lever/, 'lever_adv_tuck'],
    [/\btuck(ed)? front lever/, 'lever_tuck'],
    [/\bfront lever/, 'front_lever'],
    [/\bback lever/, 'back_lever'],
    [/\bfrog (planche|stand)|\bcrow\b|\bbakasana/, 'frog'],
    [/\bstraddle (planche|maltese)|\bfull planche|\bmaltese/, 'straddle'],
    [/\blean planche|\bplanche lean|\btuck planche|\bpseudo planche/, 'planche_lean'],
    [/\bplank walk ?up|\bup and down|\bup downs?\b|\bwalk ?ups?\b/, 'forearm'],
    [/\bplank jump\b/, 'jack'],
    [/\bbear plank|\bbear hold/, 'bear'], [/\bhip (roll|dip|twist)|\bplank with twist|\bplank twist/, 'hip_roll'], [/\btoe tap|\bside step|\bstep out/, 'step_out'],
    [/\bchaturanga/, 'chaturanga'],
    [/\bleg pull\b(?! side)/, 'leg_lift'],
    [/\brollout|\brollerout|\broller ?out|\bab roller|\bwheel/, 'rollout'],
    [/\bbody saw|\bsaw\b/, 'saw'],
    [/\bbird dog/, 'bird_dog'],
    [/\bhollow hold|\bhollow rock|\bdish hold|\b6 inch hold/, 'hollow', /\bhanging/],
    [/\bboat|\bnavasana|\bv.?sit/, 'boat'],
    [/\bcobra|\bupward dog/, 'cobra'],
    [/\bdownward|\bdown dog|\bdolphin pose/, 'down_dog'],
    [/\breverse plank|\bsupine plank/, 'reverse'],
    [/\bjack\b/, 'jack'],
    [/\bshoulder tap/, 'shoulder_tap'],
    [/\barm and leg|\barm leg/, 'arm_leg'],
    [/\bleg (lift|raise)|\bkicked leg|\bleg extension plank|\bsingle leg plank/, 'leg_lift', /\bto chest/],
    [/\barm (lift|raise)|\barm lifts/, 'arm_lift'],
    [/\bkneeling plank\b(?! tap)/, 'kneeling'],
    [/\bplank on hands|\bstraight arm|\bpush up position|\bhigh plank/, 'high'],
  ]);
}
// russian_twist by name (patterns.js TWIST_VARIANTS): side bends, windmills and lying twists.
function twistVariant(n) {
  return pickBy(n, [
    [/\bside bend|\bside bent|\bside lean/, 'side_bend', /crunch|hanging/],
    [/\bwindmill/, 'windmill'],
    [/\bwipers?\b|\bwindshield|\bfloor wiper/, 'wipers'],
    [/\blying twist .*(stability|exercise|swiss) ball/, 'ball_knee_drop'],
    [/\b(bent knee )?lying twist|\bweighted lying twist/, 'knee_drop'],
    [/\bprone twist .*ball/, 'ball_prone'],
    [/\brussian twists? .*(stability|exercise|swiss) ball|\b(stability|exercise|swiss) ball russian twist/, 'ball_bridge'],
    [/\b(seated|sitting) twist .*(stability|exercise|swiss) ball/, 'ball_seat'],
  ]);
}
// woodchop by name (patterns.js WOODCHOP_VARIANTS): presses, punches, slams and ropes.
function chopVariant(n) {
  return pickBy(n, [
    [/\bslam/, 'slam', /sit up/],
    [/\bbattl(e|ing) ropes?/, 'ropes'],
    [/\bvertical pallof/, 'pallof_v'],
    [/\bpallof|\bpress out/, 'pallof', /glute bridge/], // lying: the standing press laid on the bench (patterns.js settle)
    [/\bright uppercut/, 'uppercut_rear', /sitting|seated/],
    [/\buppercut/, 'uppercut', /sitting|seated/],
    [/\bright hook/, 'hook_rear'],
    [/\bhook\b/, 'hook'],
    [/\bright cross|\bboxing .*cross\b/, 'cross'],
    [/\bjab\b|\bpunch/, 'jab', /\bv sit|squat|balance|hamstring|seated|sitting|cross body/],
    [/\breverse (wood)?chop|\bthor lift|\bcable standing lift/, 'lift'],
  ]);
}
// overhead_press by name (patterns.js OHP_VARIANTS): the path the weight takes up.
function pressVariant(n) {
  return pickBy(n, [
    [/\barnold/, 'arnold'],
    [/\blandmine/, 'landmine'],
    [/\bbehind (the )?(neck|head)/, 'behind_neck'],
    [/\bz press/, 'z_press'],
    [/\bpush press|\bpush jerk|\bpower jerk|\bsplit jerk|\bdouble jerk|\bone arm jerk/, 'push_press'],
  ]);
}
const LATERAL_V = [
  [/\bside lying/, 'side_lying'],
  [/\bleaning/, 'leaning'],
  [/\bbent arm/, 'bent_arm'],
  [/\bwall slide/, 'wall_slide'],
  [/\blu raise/, 'lu'],
];
const FRONT_V = [
  [/\babove head|\bover ?head|\bfull front raise|\bvertical front/, 'overhead'],
  [/\bchest support/, 'incline'],
  [/\blying/, 'lying'],
];
const REAR_V = [
  [/\bface pull/, 'face_pull', /bent over/],
  [/\brear delt (horizontal )?row/, 'rear_row'],
  [/\by[ -]raise|\by elevation/, 'y_raise'],
  [/\bcable supine reverse fly/, 'flat'], // the catalogue has it face down on a flat bench
  [/\bincline|\bchest support|\blying (rear|one arm rear)|\bprone|\bsupport head|\bt[ -]raise|\blying on floor/, 'incline', /\bcable|\bsupine/],
];
const FLY_V = [
  [/\bsvend|\bchest squeeze|\bprayer chest|\bhex press/, 'svend'],
  [/\bmiddle fly/, 'middle'],
  [/\bfloor fly/, 'floor'],
];
const PULLDOWN_V = [
  [/\bbehind neck|\brear pulldown/, 'behind_neck'],
  [/\bkneeling/, 'kneeling', /\bone arm|\bsingle/],
  [/\b(one|single) arm|\bkneeling single/, 'one_arm', /\bstraight arm|wall/],
  [/\bclose|\bnarrow|\bv.?bar|\bunderhand|\breverse grip|\bneutral grip lat|\bparallel grip lat|\btwin handle/, 'close', /\bwide/],
];
const LEG_CURL_V = [
  [/\bnordic|\binverse leg curl|\bprone hamstring/, 'nordic'],
  [/\bstanding/, 'standing'],
  [/\bkneeling|\bquadruped/, 'kneeling'],
];
// stretch_static by name (patterns.js STRETCH_KINDS); null keeps the region's own pose.
function stretchKind(n) {
  for (const [re, k] of [
    [/\bthread (the )?needle|\bthread through/, 'thread_needle'],
    [/\bcat\b|\bcow\b|\btiger/, 'cat_cow'],
    [/\bdown(ward)?[ -]?(facing )?dog|\bpike stretch/, 'down_dog'],
    [/\bbutterfly|\bbound angle|\bcobbler/, 'butterfly'],
    [/\blotus|\bmeditation|\bbreathing|\bcross[ -]legged|\beasy pose/, 'cross_legged'],
    [/\bmalasana|\bgarland|\b(deep )?squat(ting)? (hold|stretch)|\bhip and knee flexion squatting/, 'deep_squat'],
    [/\bknee roll|\blying .*(twist|rotation)|\bsupine twist|\brecumbent .*rotation/, 'lying_twist'],
    [/\bhug|\bknees? to (the )?chest|\bleg tuck|\bwind relieving/, 'knee_hug'],
    [/\b(lying|supine|recumbent).*hamstring|\bhamstring.*(lying|supine|strap)/, 'lying_hamstring'],
    [/\b(seated|sitting).*(twist|rotation)|\bmatsyendrasana/, 'seated_twist'],
    [/\b(seated|sitting).*(hamstring|forward|toe|reach|back stretch|fold)|\bsit and reach|\bhead to knee|\bpaschimottanasana|\bspine stretch forward/, 'seated_fold'],
    [/\bneck\b.*\b(flexion|forward|chin)|\bchin to chest/, 'neck_flex'],
    [/\bneck\b.*\bextension/, 'neck_extend'],
    [/\bneck\b.*\b(rotation|rotating|rotational|turn)/, 'neck_turn'],
    [/\bbehind (the )?back|\bclasp|\binterlock/, 'behind_back'],
    [/\bchild|\bpuppy|\banimal resting/, 'child'],
    [/\bstanding forward (bend|fold)|\buttanasana|\bhands to feet|\bpyramid|\bwide legged forward|\bstanding toe touch/, 'forward_fold'],
    [/\btriangle|\bside angle|\bhalf moon/, 'triangle'], [/\bpigeon|\blizard/, 'pigeon'], [/\btree pose|\beagle|\bmountain pose|\bdancer/, 'tree'],
    [/\bcamel|\bwheel pose|\bbow (yoga )?pose|\bfish pose|\bupward bow|\bustrasana/, 'backbend'], [/\bcorpse|\bsavasana|\bcrocodile|\blegs up the wall/, 'rest'],
    [/\bshoulder stand|\bplow/, 'shoulder_stand'], [/\bhappy baby/, 'happy_baby'], [/\bhero pose|\bvajrasana|\bthunderbolt|\bvirasana/, 'kneel_sit'],
    [/\bwide angle|\bupavista|\bstraddle/, 'wide_fold'],
    [/\bkneeling lat stretch on (a )?bench|\bbench lat stretch/, 'kneel_lat'],
    [/\bkneeling bend knee chair/, 'kneel_chair'],
    [/\bside lat|\blat stretch|\bside (bend|bending) stretch|\bstanding (side|lateral) stretch|\bside stretch/, 'side_bend'],
    [/\bstanding .*(rotation|twist)|\bbig turn|\bback rotation/, 'stand_twist'],
    [/\blean back|\bbackbend|\bback bend|\bstanding .*extension stretch/, 'stand_backbend'],
    [/\breach forward|\bupper back stretch|\bmiddle back stretch|\brhomboid/, 'reach_forward'],
    [/\bacross (the )?chest|\bcross ?over shoulder|\bcross body shoulder|\bwrap around|\bposterior (deltoid|shoulder)/, 'cross_arm'],
    [/\boverhead tri|\btriceps? stretch|\bbent arm shoulder|\bbehind (the )?head/, 'overhead_tricep'],
    [/\bhigh leg bent knee|\bleg up bent knee/, 'leg_up_bent'],
    [/\bleg up hamstring|\bhigh leg|\bleg on (a )?(chair|bench|box|table)|\bfoot on (a )?(chair|bench|box)/, 'leg_up_ham'],
    [/\btoe (up|down) hamstring|\brunners? stretch|\bhalf bend|\bstaggered hamstring|\bheel (on|to) (the )?floor/, 'heel_ham'],
    [/\b(standing|reach down|forward).*\bcrossed (legs?|ankles?)|\bcrossed (legs?|ankles?) .*(forward|reach down|toe touch)/, 'crossed_fold'],
    [/\breach(ing)? up|\babove head|\boverhead|\bupright .*stretch|\bstanding .*reach up/, 'overhead_reach'],
  ]) if (re.test(n)) return k;
  return null;
}
// standing-only kinds: a stretch named sitting, lying or kneeling never keeps these (floorKind picks a floor pose)
const STANDING_KINDS = new Set(['leg_up_ham', 'leg_up_bent', 'heel_ham', 'crossed_fold', 'forward_fold', 'tree', 'triangle']);
// The floor pose for a stretch whose name says seated, lying, prone or kneeling: by name, then the body region.
// null: an arm, shoulder or neck stretch, drawn as the standing one set down on that base (patterns.js settle).
function floorKind(n, r, pos, k) {
  if (/\bthread (the )?needle|\bthread through/.test(n)) return 'thread_needle';
  if (/\b90 ?90\b/.test(n)) return 'ninety';
  if (k && !STANDING_KINDS.has(k)) return k;
  const twist = /\btwist|\brotat|\bcross ?over|\bpretzel/.test(n), side = /\blateral|\bside\b/.test(n);
  if (pos === 'lying' && /\bprone|\bface down/.test(n)) pos = 'prone';
  if (pos === 'seated') {
    if (twist && !/hip|piriformis|rotator|glute/.test(n)) return 'seated_twist';
    if (/hamstring|calf|calves|ankle|achilles|shin|knee flexor/.test(n) || /^(hamstrings|lower legs|calves|shins)$/.test(r)) return 'seated_fold';
    if (/adductor|groin|inner thigh|sumo|wide|straddle/.test(n) || r === 'adductors') return /wide|straddle|sumo|v sit/.test(n) ? 'wide_fold' : 'butterfly';
    if (/^(hips|glutes|abductors)$/.test(r)) return 'seated_figure4';
    if (r === 'quads') return 'kneel_sit';
    if (side || /^(waist|abs|obliques)$/.test(r)) return 'side_bend';
    if (/^(back|spine)$/.test(r)) return 'seated_fold';
    return null;
  }
  if (pos === 'prone') return r === 'quads' ? 'prone_quad' : 'cobra';
  if (pos === 'lying') {
    if (r === 'quads') return 'prone_quad';
    if (/^(hamstrings|lower legs|calves)$/.test(r)) return 'lying_hamstring';
    if (r === 'adductors') return 'supine_butterfly';
    if (/hip flexor|psoas/.test(n) || r === 'hip flexors') return 'knee_hug';
    if (/^(hips|glutes|abductors)$/.test(r)) return twist ? 'lying_twist' : 'figure4';
    if (/^(back|spine)$/.test(r)) return twist ? 'lying_twist' : 'knee_hug';
    if (/^(waist|abs|obliques)$/.test(r)) return side ? 'lying_twist' : 'cobra';
    if (r === 'chest' || /whole body/.test(n)) return 'lying_twist';
    return null;
  }
  if (pos === 'kneeling') {
    if (/hamstring/.test(n) || r === 'hamstrings') return 'kneel_ham';
    if (/hip|quad|sartorius|psoas/.test(n) || /^(hips|quads|hip flexors)$/.test(r)) return 'kneel_lunge';
    if (/^(lower legs|calves|shins)$/.test(r)) return 'kneel_sit';
    if (r === 'adductors') return 'kneel_adductor';
    if (r === 'lower arms') return 'kneel_wrist';
    if (/^(back|lats|upper back|chest)$/.test(r) && !side && !twist) return 'child';
    if (/^(waist|abs)$/.test(r) && !side) return 'backbend';
    if (side || r === 'obliques') return 'side_bend';
    return null;
  }
  return null;
}
function regionOf(n, e) {
  for (const [re, r] of [[/neck/, 'neck'], [/shoulder|deltoid/, 'shoulders'], [/wrist|forearm|finger/, 'lower arms'], [/hip|groin|glute|piriformis/, 'hips'], [/hamstring/, 'hamstrings'], [/quad/, 'quads'], [/calf|ankle|achilles/, 'lower legs'], [/chest|pec/, 'chest'], [/tricep|bicep|\barm\b|elbow/, 'upper arms'], [/back|lat\b|spine|spinal/, 'back'], [/abdom|\bab\b|waist|oblique/, 'waist']]) if (re.test(n)) return r;
  return e.target === 'cardiovascular system' || !e.target ? e.bodyPart : e.target;
}

// ---- text tier: target + instruction keywords ------------------------------
const TEXT_RULES = [
  ['biceps', /\bcurl/, 'biceps_curl'],
  ['triceps', /\bkick ?back/, 'triceps_kickback'],
  ['triceps', /\b(pushdown|push down|press down)/, 'triceps_pushdown'],
  ['triceps', /\b(extend|extension|overhead|behind (your )?head|skull)/, 'triceps_extension'],
  ['triceps', /\bdip/, 'dip'],
  ['triceps', /\bpush[- ]?up/, 'push_up'],
  ['triceps', /\bpress/, 'bench_press'],
  ['pectorals', /\bfly|flye|\bopen (your )?arms|crossover|squeeze (your )?chest/, 'chest_fly'],
  ['pectorals', /\bpush[- ]?up|\bplank/, 'push_up'],
  ['pectorals', /\bpress|\bpush/, 'bench_press'],
  ['pectorals', /\bpullover/, 'pullover'],
  ['lats', /\bpull ?up|\bchin|\bhang/, 'pull_up'],
  ['lats', /\bpull ?down|\bpull the (bar|handle|cable)s? down|\bpull down/, 'pulldown'],
  ['lats', /\brow|\bpull/, 'seated_row'],
  ['upper back', /\bshrug/, 'shrug'],
  ['upper back', /\brow|\bpull/, 'bent_over_row'],
  ['upper back', /\bpull ?up|\bchin/, 'pull_up'],
  ['rear delts', /\braise|\bfly|\bflye|\bpull|\brow|\breverse/, 'rear_delt_fly'],
  ['side delts', /\braise|\blift/, 'lateral_raise'],
  ['side delts', /\bpress/, 'overhead_press'],
  ['side delts', /\brow/, 'upright_row'],
  ['front delts', /\bfront raise|\braise/, 'front_raise'],
  ['front delts', /\bpress|\bpush/, 'overhead_press'],
  ['traps', /\bshrug/, 'shrug'],
  ['traps', /\brow|\bpull/, 'upright_row'],
  ['quads', /\bleg press/, 'leg_press'],
  ['quads', /\bextend (your )?(legs?|knees?)|\bleg extension|\bkick/, 'leg_extension'],
  ['quads', /\blunge|\bstep forward|\bstep back/, 'lunge'],
  ['quads', /\bstep up|\bstep onto/, 'step_up'],
  ['quads', /\bjump|\bhop|\bleap/, 'jump'],
  ['quads', /\bsquat|\bsit back|\bbend (your )?knees|\blower (your )?(body|hips)/, 'squat'],
  ['glutes', /\bbridge|\bthrust|\blift (your )?hips|\braise (your )?hips/, 'hip_thrust'],
  ['glutes', /\bjump|\bhop|\bleap/, 'jump'],
  ['glutes', /\bsquat|\bsit back|\bbend (your )?knees/, 'squat'],
  ['glutes', /\blunge|\bstep/, 'lunge'],
  ['glutes', /\bkick|\braise (your )?(leg|knee)|\blift (your )?(leg|knee)|\bextend (your )?leg/, 'leg_raise'],
  ['glutes', /\bhinge|\bbend (forward|at the hips)|\blean forward/, 'romanian_deadlift'],
  ['hamstrings', /\bcurl/, 'leg_curl'],
  ['hamstrings', /\bhinge|\bbend (forward|at the hips)|\bdeadlift|\blean forward|\bhips back/, 'romanian_deadlift'],
  ['hamstrings', /\bbridge|\bthrust|\blift (your )?hips/, 'glute_bridge'],
  ['hamstrings', /\bsquat|\blunge/, 'lunge'],
  ['adductors', /\blunge|\bsquat/, 'squat'],
  ['abductors', /\braise|\blift|\bkick/, 'leg_raise'],
  ['abductors', /\bsquat|\bstep/, 'squat'],
  ['calves', /\braise|\bpress|\bheel|\btoe|\bjump|\bhop/, 'calf_raise'],
  ['abs', /\bcrunch|\bcurl (your )?(torso|upper)|\blift (your )?(shoulder|head)/, 'crunch'],
  ['abs', /\bsit[- ]?up/, 'sit_up'],
  ['abs', /\bplank|\bprone/, 'plank'],
  ['abs', /\btwist|\brotate/, 'russian_twist'],
  ['abs', /\braise|\blift|\bkick|\bknees?|\blegs?/, 'leg_raise'],
  ['obliques', /\btwist|\brotate|\bbend|\bcrunch/, 'russian_twist'],
  ['obliques', /\bplank|\bside bridge|\bhold/, 'side_plank'],
  ['obliques', /\bchop/, 'woodchop'],
  ['serratus anterior', /\bpush|\bplank|\bprotract/, 'push_up'],
  ['forearms', /\bcurl|\bflex|\bextend|\broll/, 'wrist_curl'],
  ['spine', /\bextension|\blift (your )?(chest|torso)|\bsuperman/, 'deadlift'],
  ['levator scapulae', /\bshrug|\bshoulder/, 'shrug'],
];
const EQUIP_FALLBACK_CARDIO = /bike|elliptical|ergometer|skierg|stepmill|machine/;
const TARGET_DEFAULT = {
  abs: 'crunch', obliques: 'russian_twist', biceps: 'biceps_curl', lats: 'pulldown', pectorals: 'bench_press', hamstrings: 'romanian_deadlift',
  triceps: 'triceps_extension', quads: 'squat', 'upper back': 'bent_over_row', glutes: 'hip_thrust', 'front delts': 'overhead_press',
  'serratus anterior': 'push_up', 'rear delts': 'rear_delt_fly', forearms: 'wrist_curl', calves: 'calf_raise', traps: 'shrug',
  'side delts': 'lateral_raise', adductors: 'squat', 'levator scapulae': 'stretch_static', 'cardiovascular system': 'run', spine: 'stretch_static',
  'hip flexors': 'stretch_static', abductors: 'leg_raise', shins: 'calf_raise',
};

const FLAT = new Set(['stretching', 'yoga', 'mobility']);
function fallback(e, n) {
  const c = e.category;
  if (c === 'stretching' || c === 'yoga') return 'stretch_static';
  if (c === 'mobility') return 'mobility_circle';
  if (c === 'cardio' || e.target === 'cardiovascular system') return EQUIP_FALLBACK_CARDIO.test(e.equipment) ? 'cardio_machine' : 'run';
  if (c === 'plyometrics') return 'jump';
  if (c === 'olympic') return 'deadlift';
  if (c === 'combat') return 'woodchop';
  if (c === 'isometric' && /abs|obliques|serratus/.test(e.target)) return 'plank';
  return TARGET_DEFAULT[e.target] || 'stretch_static';
}

export function classify(e) {
  const n = e.name.toLowerCase().replace(/[-–_/]/g, ' ').replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const text = [e.description || '', ...(e.instructions || [])].join(' ').toLowerCase().replace(/[-–]/g, ' ');
  const out = (pattern, confidence) => ({ pattern, confidence, params: inferParams(n, e, text, pattern) });
  if (PINNED[e.id]) { const o = out(PINNED[e.id][0], 'pinned'); const r = rulesPlain.find((x) => x.pattern === o.pattern && x.params && x.re.test(n)); if (r) Object.assign(o.params, r.params); return o; }
  for (const r of rulesPlain) if (r.re.test(n) && (!r.guard || r.guard(n, e))) { const o = out(r.pattern, 'name'); Object.assign(o.params, r.params); return o; }
  if (!FLAT.has(e.category) && !['cardio', 'isometric'].includes(e.category)) {
    const head = `${n} ${(e.description || '').toLowerCase().split(/(?<=\.)\s/)[0]}`; // name + first description sentence; instructions are too noisy
    const PRESS = { pectorals: 'bench_press', triceps: 'bench_press', 'front delts': 'overhead_press', 'side delts': 'overhead_press', 'rear delts': 'overhead_press', traps: 'overhead_press' };
    if (/\bpress\b/.test(n) && PRESS[e.target]) return out(PRESS[e.target], 'text');
    for (const [t, re, p] of TEXT_RULES) if (e.target === t && re.test(head)) return out(p, 'text');
  }
  return out(fallback(e, n), 'fallback');
}


// ---- per-exercise motion tuning ----------------------------------------------
// Many exercises share a movement and a variant (a dozen dumbbell curls, every lat pulldown machine). Each one
// still gets its own motion: patterns.js tuneSpec() reads params.tune and changes the range, the speed and rhythm
// of the rep, the head, the stance and grip width and the turn of the feet. The numbers come from the
// exercise's own catalogue entry first (range and tempo words, equipment, target, secondary muscles, position,
// one side or both, grip, stance, incline), and only where two entries would still come out the same does a
// small, stable nudge (from the name) tell them apart. The numbers stay inside what the movement allows.
// tune = [range %, period per mille, rhythm, head deg, stance cm, grip cm, turnout deg]
export const TUNE_LIMITS = [[80, 100], [800, 1400], [-10, 10], [-7, 7], [-3, 5], [-3, 3], [-4, 9]];
// Fast, ballistic movements are already as quick as they look right: they only ever slow down. A step-up or a
// jump lands on something, so its range stays whole (the foot would land short of the box).
const FAST = new Set(['jump', 'run', 'cardio_machine', 'clean', 'snatch', 'burpee', 'jumping_jack', 'thruster', 'upright_row', 'romanian_deadlift', 'overhead_press', 'mountain_climber', 'woodchop']);
const WHOLE = new Set(['step_up', 'jump', 'burpee']);
// (A kneeling deadlift cut short leaves the hands short of the floor weight: deadlifts keep most of their range.)
const limitsFor = (pattern) => TUNE_LIMITS.map(([lo, hi], i) => (i === 2 && FAST.has(pattern) ? [0, 0]
  : [i === 1 && FAST.has(pattern) ? 1000 : i === 0 && WHOLE.has(pattern) ? 100 : i === 0 && pattern === 'deadlift' ? 90 : lo, hi]));
const clampT = (t, pattern) => { const L = limitsFor(pattern); return t.map((v, i) => Math.max(L[i][0], Math.min(L[i][1], Math.round(v)))); };
const BIG = new Set(['glutes', 'quads', 'hamstrings', 'lats', 'pectorals', 'upper back', 'spine']);
const SMALL = new Set(['biceps', 'triceps', 'forearms', 'calves', 'side delts', 'rear delts', 'front delts', 'shins', 'levator scapulae']);
const EQ_TEMPO = { barbell: 6, 'trap bar': 6, 'smith machine': 4, 'leverage machine': 3, 'sled machine': 4, cable: 2, 'ez barbell': 3, 'olympic barbell': 6, dumbbell: 0, kettlebell: -4, band: -2, 'resistance band': -2, 'medicine ball': -5, 'stability ball': 2, 'body weight': -1, 'bosu ball': 3, rope: -6, assisted: 2, weighted: 3 };
export function tuneOf(n, e, params, pattern) {
  const has = (re) => re.test(n);
  let rom = 95, per = 100, rh = 0, head = 0, stance = 0, grip = 0, turn = 0;
  // range: partials and rack work stop short, deficits and deep work go all the way
  if (has(/\b(partial|half|quarter|top|lockout|rack pull|pin|board|short|pulses?|mini|bottom)\b/)) rom = 84;
  else if (has(/\b(deficit|deep|full|stretch|extended|long|ass to grass|atg)\b/)) rom = 100;
  if (/^(strength|olympic)$/.test(e.category)) rom += 2;
  if (/^(stretching|yoga|mobility|rehab)$/.test(e.category)) rom -= 3;
  // tempo: slow, paused and held work takes longer, explosive work less
  if (has(/\b(slow|tempo|eccentric|negative|controlled|isometric|static|hold|holds)\b/)) per += 24;
  if (has(/\b(paused?|stop)\b/)) { per += 14; rh -= 7; }
  if (has(/\b(explosive|jump|jumping|power|speed|plyo|plyometric|dynamic|ballistic|quick|fast|clap|throw|toss|swing|push press|kipping|hop)\b/)) per -= 14;
  per += EQ_TEMPO[e.equipment] ?? 0;
  if (BIG.has(e.target)) per += 4; else if (SMALL.has(e.target)) per -= 3;
  per += Math.min(4, (e.secondaryMuscles || []).length) * 1.5;
  if (/^(stretching|yoga|pilates|rehab)$/.test(e.category)) per += 10;
  if (e.category === 'plyometrics' || e.category === 'combat') per -= 6;
  // rhythm: how the rep's time splits between moving and pausing
  if (params.unilateral || has(/\balternat/)) rh += 5;
  rh += { lying: 3, seated: 2, kneeling: -2, prone: 1, hanging: -3 }[params.position] || 0;
  rh += { underhand: 2, neutral: -2, overhand: 1 }[params.grip] || 0;
  if (params.incline === 'incline') rh += 2; else if (params.incline === 'decline') rh -= 2;
  // the head: chin tucked over ab work, eyes up for traps and upper-back work, following an incline
  if (e.target === 'abs' || e.target === 'obliques') head -= 4;
  else if (e.target === 'traps' || e.target === 'upper back' || e.target === 'levator scapulae') head += 3;
  else if (e.target === 'lats' || e.target === 'rear delts') head += 1;
  if (params.incline === 'incline') head += 2; else if (params.incline === 'decline') head -= 2;
  if (has(/\blook(ing)? up\b|\bchest up\b/)) head += 3;
  // stance and grip width, the turn of the feet
  if (has(/\b(wide|sumo|plie|straddle)\b/) && !has(/\bwide grip\b/)) { stance += 4; turn += 7; }
  if (has(/\b(narrow|close stance|feet together|close feet)\b/)) { stance -= 3; turn -= 2; }
  if (has(/\bstaggered|\bkickstand|\bb stance/)) stance += 1;
  if (has(/\bwide grip\b|\bwide\b(?!.*stance)/) && !has(/\bsumo|\bstance/)) grip += 3;
  if (has(/\b(close grip|narrow grip|close|diamond)\b/)) grip -= 3;
  if (e.target === 'adductors') turn += 4; else if (e.target === 'abductors') turn -= 2;
  if (e.target === 'calves') turn += 3;
  return clampT([rom, per * 10, rh, head, stance, grip, turn], pattern);
}
// Two exercises of one movement must differ in what every movement shows: its period (to the thousandth) and
// the carriage of the head. Stance, grip and turnout do nothing for a movement lying down, range nothing for a
// hold, and equipment alone may not change the motion, so those do not count toward telling two apart. An
// exercise whose derived tune is taken moves to the nearest free one: a few thousandths of the period first,
// a degree of head carriage only when a whole stretch of periods is used.
export function uniqueTunes(list) { // list: [{ key, pattern, name, tune }] in a stable order; tunes made unique per key
  const used = new Map(), out = []; // key|head -> periods taken
  const free = (key, p, h, gap) => !(used.get(key + '|' + h) || []).some((q) => Math.abs(q - p) < gap);
  for (const x of list) {
    let t = x.tune;
    // keep two of a movement at least 2 % of the period apart where there is room (about 60 ms a rep: you can
    // see it side by side), closer only in the most crowded movements
    for (const gap of [20, 10, 5, 1]) {
      if (free(x.key, t[1], t[3], gap)) break;
      const L = limitsFor(x.pattern);
      let best = null, bd = Infinity;
      for (let p = L[1][0]; p <= L[1][1]; p++) for (let h = L[3][0]; h <= L[3][1]; h++) {
        const d = Math.abs(p - x.tune[1]) + 25 * Math.abs(h - x.tune[3]) + (p < x.tune[1] ? 0.5 : 0); // ties: slower first
        if (d < bd && free(x.key, p, h, gap)) { bd = d; best = [t[0], p, t[2], h, ...t.slice(4)]; }
      }
      if (best) { t = best; break; }
    }
    if (!free(x.key, t[1], t[3], 1)) throw new Error(`no unique motion left for ${x.name}`);
    const k = x.key + '|' + t[3];
    if (!used.has(k)) used.set(k, []);
    used.get(k).push(t[1]); out.push(t);
  }
  return out;
}

// ---- main ------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = [];
  for (const id of Object.keys(raw).sort()) {
    const e = resolve(id);
    if (!e) continue;
    const { pattern, params, confidence } = classify(e);
    index.push({ id, n: e.name.toLowerCase().replace(/[-–_/]/g, ' ').replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim(), e, name: e.name, equipment: e.equipment, target: e.target, secondaryMuscles: e.secondaryMuscles || [], pattern, params, confidence, ...(raw[id].variantOf ? { variantOf: raw[id].variantOf } : {}) });
  }
  // Each exercise gets its own tune (see tuneOf); a variant (variantOf) is the same exercise listed again and
  // shows its parent's motion.
  const own = index.filter((x) => !x.variantOf);
  const tunes = uniqueTunes(own.map((x) => ({ key: x.pattern + ' ' + (x.params.variant || ''), pattern: x.pattern, name: x.name + ' ' + x.id, tune: tuneOf(x.n, x.e, x.params, x.pattern) })));
  const tuneById = {};
  own.forEach((x, i) => { tuneById[x.id] = tunes[i]; });
  const rootOf = (id) => { let c = id; for (let i = 0; i < 20 && raw[c]?.variantOf; i++) c = raw[c].variantOf; return c; };
  // { specs: [[pattern, params], ...], ids: { id: [index into specs, ...tune] } }: the base movement is shared,
  // the tune is the exercise's own.
  const specs = [], at = new Map(), ids = {};
  for (const x of index) {
    const spec = JSON.stringify([x.pattern, x.params]);
    if (!at.has(spec)) { at.set(spec, specs.length); specs.push([x.pattern, x.params]); }
    ids[x.id] = [at.get(spec), ...(tuneById[x.id] || tuneById[rootOf(x.id)])];
  }
  const text = JSON.stringify({ _generated: 'scripts/figure3d/build.mjs, do not edit by hand', specs, ids }) + '\n';
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(outFile) || fs.readFileSync(outFile, 'utf8') !== text) { console.error('exercise-patterns.json is stale: run node scripts/figure3d/build.mjs'); process.exit(1); }
    console.log('exercise-patterns.json is up to date');
  } else {
    fs.writeFileSync(outFile, text);
    console.log(`indexed ${index.length} exercises (${own.length} with their own entry), ${specs.length} base movements, ${new Set(own.map((x) => JSON.stringify(ids[x.id]))).size} distinct motions`);
    console.log('cycles', problems.cycles, 'missing parents', problems.missingParents);
  }
}
