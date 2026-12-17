// Seeded parity fixtures for sync-stamps-rs (HANDOFF-rust-plan.md U1, risk R4).
//   node gen/gen.mjs [out.jsonl] [count] [seed]      defaults: fixtures/fixtures.jsonl, 1000, 20261217
// Every fixture is run through the REAL `stampPut` of api/sync-stamps.js with a pinned clock (`now` is
// always given, nothing here reads the time or Math.random), and the line records the inputs and what
// Node made of them, as the exact JSON text. tests/parity.rs runs the Rust port on the same inputs and
// compares bytes (through jsjson). Documents are built to reach every branch of the module: both kinds
// of writer, the 409-merge shapes, the fingerprint chain, resets, caps, odd types.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampPut } from '../../../sync-stamps.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(here, '..', 'fixtures', 'fixtures.jsonl');
const COUNT = Number(process.argv[3]) || 1000;
const SEED = Number(process.argv[4]) || 20261217;

// mulberry32
let st = SEED >>> 0;
const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = p => rnd() < p;
const pick = xs => xs[Math.floor(rnd() * xs.length)];
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const NOW = 1_800_000_000_000;
const stamp = () => NOW + int(-90, 20) * 1000;

const NAMES = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Zehä', '💪 day', 'a|b', 'x'];
const SETTINGS = ['restSec', 'unitLabel', 'theme', 'showRir', 'goal', 'height', 'age', 'tz', 'lang', 'vol'];
const PER = ['week', 'dayPlan', 'dayPlanIds', 'exNotes', 'barWeights', 'exAliases', 'exShownName', 'programmes', 'modules', 'bandEx', 'liftGoals'];
const MAPS = ['balanceOverrides', 'loadKind', 'plates', 'dbLoad', 'dumbbells', 'stackWeights', 'machineSettings', 'exUnit', 'dayNotes', 'dayPhotos', 'exMerged', 'exGym', 'sessionTargets', 'exMedia', 'recoverySessions', 'gymNotes', 'journalFolders', 'dayForm', 'activities'];
const LISTS = ['routines', 'customEx', 'equipProfiles', 'gymCards', 'workouts'];
const DEL = ['workouts', 'routines', 'customEx', 'bodyweight', 'measurements', 'gymCards', 'equipProfiles', 'favEx'];
const day = () => `2026-1${int(0, 2)}-${String(int(10, 28))}`;

const set = () => ({ w: int(20, 140), r: int(3, 12), done: chance(0.8), ...(chance(0.2) ? { rir: int(0, 3) } : {}), ...(chance(0.4) ? { pyramidX: int(1, 9) } : {}) });
const exercise = i => ({ id: `e${i}`, sets: int(2, 5), reps: int(5, 12), weight: int(20, 100), ...(chance(0.3) ? { pyramid: [1, 2], pyramidRest: 90 } : {}), ...(chance(0.2) ? { note: pick(NAMES) } : {}) });
const entry = (kind, i) => {
  const base = { id: kind === 'workouts' && chance(0.5) ? `w${i}` : `${kind[0]}${i}`, name: pick(NAMES) };
  if (kind === 'routines') base.ex = Array.from({ length: int(0, 4) }, (_, j) => exercise(chance(0.15) ? 1 : j));
  if (kind === 'workouts') { base.d = day(); base.start = NOW - int(1, 99) * 100000; base.end = base.start + 3000000; base.entries = Array.from({ length: int(0, 3) }, (_, j) => ({ ex: `e${j}`, ...(chance(0.2) ? { notePin: true } : {}), sets: Array.from({ length: int(0, 4) }, set) })); if (chance(0.3)) { base.note = 'n'; base.vol = 1000; } }
  if (kind === 'customEx') { base.muscle = pick(['chest', 'back']); if (chance(0.3)) base.url = 'u'; }
  if (kind !== 'workouts' && chance(0.7)) base._ts = stamp();
  if (kind !== 'workouts' && base._ts && chance(0.4)) base._f = { name: stamp(), ...(chance(0.5) ? { ex: stamp() } : {}) };
  if (chance(0.08)) base._u = { name: chance(0.4) ? [1, 2] : [1, 2, base._f?.name ?? stamp()], ...(chance(0.3) ? { ex: [3, 4, 5] } : {}) };
  if (chance(0.04)) delete base.id;
  if (chance(0.03)) base.id = int(1, 9);
  return base;
};
const coachBits = () => {
  const c = {
    chat: Array.from({ length: int(0, 6) }, (_, i) => ({ id: `c${int(0, 8)}`, ...(chance(0.85) ? { at: chance(0.9) ? NOW + i * 1000 + int(-5, 5) * 100 : 0 } : {}), text: pick(NAMES) })),
    log: Array.from({ length: int(0, 5) }, (_, i) => (chance(0.3) ? { id: `l${i}`, kind: 'revert', ...(chance(0.5) ? { snap: `s${int(0, 3)}` } : { proposalId: `p${int(0, 2)}` }), at: NOW + int(0, 3) } : { id: `l${int(0, 6)}`, at: NOW + i })),
    snapshots: Array.from({ length: int(0, 5) }, (_, i) => (chance(0.5) ? { id: `s${int(0, 5)}`, at: NOW + i } : { at: NOW + int(0, 3), ...(chance(0.5) ? { proposalId: `p${int(0, 2)}` } : {}) })),
  };
  for (const k of Object.keys(c)) if (chance(0.2)) delete c[k];
  return c;
};
const challengeMonth = () => ({ picked: Array.from({ length: int(0, 6) }, () => ({ id: pick(['squat', 'bench', 'run-5k', 'Bad', 'x', 'y', 'z']), n: pick([5, 10, 0, -1, 1e8, 1e7, 3.5]), ...(chance(0.3) ? { u: pick(['kg', 'lb', 'st']) } : {}) })), done: Array.from({ length: int(0, 4) }, () => pick(['squat', 'bench', 'run-5k', 5, 'ZZ', 'x'])), at: chance(0.8) ? NOW + int(-3, 3) : pick([0, -5, 'q']) });
const months = () => Object.fromEntries(Array.from({ length: int(0, 4) }, () => [pick(['2026-08', '2026-09', '2026-10', '2026-11', '2026-13', 'bad']), challengeMonth()]));

function baseDoc() {
  const d = { _ts: stamp(), _rev: int(1, 40), _wid: 'abcd', _wids: ['x', 'y'] };
  for (const s of SETTINGS) if (chance(0.6)) d[s] = chance(0.2) ? { a: int(0, 2) } : int(0, 200);
  for (const k of PER) if (chance(0.5)) d[k] = Object.fromEntries(Array.from({ length: int(0, 4) }, () => [chance(0.3) ? String(int(0, 7)) : pick(['mon', 'tue', 'a', 'b', day()]), chance(0.5) ? pick(NAMES) : int(0, 9)]));
  for (const l of LISTS) if (chance(0.8)) d[l] = Array.from({ length: int(0, 5) }, (_, i) => entry(l, i));
  if (chance(0.5)) d.bodyweight = Array.from({ length: int(0, 4) }, (_, i) => ({ d: day() + i, t: stamp(), kg: 80 + i }));
  if (chance(0.4)) d.measurements = Array.from({ length: int(0, 3) }, (_, i) => ({ d: day() + i, t: stamp(), waist: 80 }));
  if (chance(0.4)) d.favEx = Array.from({ length: int(0, 4) }, () => pick(['bench', 'squat', 3, 'dead']));
  for (const m of MAPS) if (chance(0.15)) d[m] = Object.fromEntries(Array.from({ length: int(0, 3) }, (_, i) => [`k${i}`, chance(0.8) ? { v: i, _ts: stamp() } : 5]));
  if (chance(0.5)) d.deleted = Object.fromEntries(DEL.filter(() => chance(0.4)).map(f => [f, Object.fromEntries(Array.from({ length: int(0, 3) }, (_, i) => [`${f[0]}${i}`, chance(0.2) ? -stamp() : stamp()]))]));
  if (chance(0.6)) d.edited = Object.fromEntries(Array.from({ length: int(0, 5) }, () => [pick([...SETTINGS, 'week.mon', 'week.a', 'dayPlan.tue', 'routineOrder', 'exNotes.a', 'unit']), stamp()]));
  if (chance(0.2)) d.resetAt = stamp();
  if (chance(0.1)) d.resetIds = { w: [1] };
  if (chance(0.15)) d.unitSet = { at: stamp(), v: 'kg' };
  if (chance(0.3)) d.coach = { ...coachBits(), mode: 'x' };
  if (chance(0.3)) d.challenges = months();
  if (chance(0.1)) d.active = { x: 1 };
  if (chance(0.3)) { d._prior = {}; for (const k of [...SETTINGS, 'week.mon', 'dayPlan.tue', 'exNotes.a']) if (chance(0.4)) d._prior[k] = Array.from({ length: int(0, 7) }, () => pick(['1.a', '2.b', '3.c', 'zz', 4])); for (const l of LISTS) for (const e of d[l] || []) if (e && e.id != null && chance(0.3)) d._prior[`${l}|${e.id}|name`] = Array.from({ length: int(0, 7) }, (_, i) => `${i}.q`); if (chance(0.3)) d._prior['routines|gone|name'] = ['x']; }
  if (chance(0.15)) d._unstamped = { fp: pick(['none', 'zz']), ...(chance(0.5) ? { ed: { restSec: stamp() } } : {}), f: { 'routines|r0': { name: stamp() } } };
  if (chance(0.1)) d.routineOrder = ['r0'];
  if (chance(0.1)) d.undone = { a: 1 };
  if (chance(0.08)) d.pro = { ...d.pro, showRir: true, other: [1, { z: 2 }] };
  return d;
}

// What a writer does to the copy it read.
function mutate(doc, mode) {
  const d = doc;
  const n = int(1, 5);
  for (let i = 0; i < n; i++) {
    try { switch (int(0, 20)) {
      case 0: d[pick(SETTINGS)] = int(0, 300); break;
      case 1: { const k = pick(PER); d[k] = { ...(d[k] || {}), [pick(['mon', 'tue', 'a', '3'])]: pick([int(0, 9), 'q', null, { z: 1 }]) }; break; }
      case 2: { const k = pick(PER); if (d[k]) delete d[k][pick(Object.keys(d[k]).concat('none'))]; break; }
      case 3: { const l = pick(LISTS); if (d[l]?.length) d[l].splice(int(0, d[l].length - 1), 1); break; }
      case 4: { const l = pick(LISTS); d[l] = [...(d[l] || []), entry(l, int(10, 20))]; break; }
      case 5: { const l = pick(LISTS); const e = d[l]?.[0]; if (e && typeof e === 'object') { e.name = pick(NAMES); if (chance(0.5)) e._ts = stamp(); } break; }
      case 6: { const e = d.routines?.[0]; if (e?.ex?.length) { e.ex[0].sets = int(1, 6); if (chance(0.4)) e.ex.push(exercise(int(0, 9))); if (chance(0.3)) e.ex.shift(); } break; }
      case 7: { const e = d.workouts?.[0]; if (e?.entries?.length) { e.entries[0].sets.push(set()); if (chance(0.3)) delete e.entries[0].sets[0]?.w; if (chance(0.3)) e.entries[0].sets.shift(); } break; }
      case 8: if (d.routines?.length > 1) d.routines.reverse(); break;
      case 9: if (d.routines?.length > 2) { const x = d.routines.splice(0, 1)[0]; d.routines.splice(int(0, d.routines.length), 0, x); } break;
      case 10: for (const k of ['pyramid', 'pyramidRest', 'note', 'media', 'prs', 'weight', 'excludeFromProgression', 'showRir']) { for (const l of LISTS) for (const e of d[l] || []) if (e && typeof e === 'object' && chance(0.3)) delete e[k]; delete d[k]; } break;
      case 11: if (d.edited) { const k = pick(Object.keys(d.edited).concat('restSec')); d.edited[k] = pick([stamp(), 0, 'x', null, String(stamp()), -5]); } break;
      case 12: if (d.deleted) { const f = pick(Object.keys(d.deleted)); d.deleted[f] = { ...d.deleted[f], [pick(['w1', 'r1', 'x9'])]: pick([stamp(), -stamp(), 'z']) }; } break;
      case 13: d.resetAt = pick([stamp(), 0, NOW + 5000, 'abc']); break;
      case 14: if (d.coach) { const c = coachBits(); d.coach = { ...d.coach, ...(chance(0.5) ? c : { chat: c.chat }) }; } else d.coach = coachBits(); break;
      case 15: d.challenges = chance(0.2) ? {} : { ...(d.challenges || {}), ...months() }; break;
      case 16: { const l = pick(LISTS); const e = d[l]?.[0]; if (e && typeof e === 'object') { e._f = { ...(e._f || {}), name: pick([stamp(), 0, NOW + 999]) }; if (chance(0.3)) e._ts = stamp(); } break; }
      case 18: if (d.deleted) { const f = pick(Object.keys(d.deleted)); const m = d.deleted[f]; if (m && typeof m === 'object') for (const k of Object.keys(m)) if (chance(0.5)) m[k] = -m[k]; } break;
      case 19: for (const l of LISTS) for (const e of d[l] || []) if (e && typeof e === 'object' && chance(0.4)) { e.name = pick(NAMES); e.sets = int(0, 9); } break;
      case 20: for (const k of SETTINGS) if (chance(0.5)) d[k] = pick([1, 2, 3, 'a', null, { b: 1 }]); break;
      case 17: d[pick(MAPS)] = { k0: { v: int(0, 3), _ts: stamp() } }; break;
    } } catch { /* an oddity from an earlier step: skip this edit */ }
  }
  if (mode === 'old') { // v1.3.9: no records, no `_rev`, rebuilt entries
    delete d.deleted; delete d.edited; delete d._rev; delete d._wid; delete d._wids;
    if (chance(0.5)) for (const e of d.routines || []) if (e && typeof e === 'object') { delete e._ts; delete e._f; }
  }
  if (mode === 'old' && chance(0.6)) { for (const r of d.routines || []) for (const e of (r && r.ex) || []) if (e && typeof e === 'object') { delete e.pyramid; delete e.pyramidRest; } for (const w of d.workouts || []) for (const en of (w && w.entries) || []) for (const x of (en && en.sets) || []) if (x && typeof x === 'object') delete x.pyramidX; }
  if (mode === 'stale') { d.edited = Object.fromEntries(Object.entries(d.edited || {}).map(([k, v]) => [k, Number(v) - int(0, 100000)])); }
  if (chance(0.05)) d._wid = 'forged';
  if (chance(0.03)) d._unstamped = { fp: 'x', ed: { restSec: 1 } };
  if (chance(0.03)) d._prior = { restSec: ['x'] };
  return d;
}

function oddities(d) {
  if (chance(0.04)) d.edited = pick(['no', 5, [1], null]);
  if (chance(0.04)) d.deleted = pick(['no', [1], null, { workouts: 5, routines: ['a'] }]);
  if (chance(0.03)) d.workouts = pick(['x', { a: 1 }, [null, 5, 'z', { id: 'q' }]]);
  if (chance(0.03)) d.favEx = pick([[null, ['a', 'b'], { x: 1 }], 'x']);
  if (chance(0.03)) d.bodyweight = [{ d: 5, t: '12' }, null, { t: 1 }, { d: 'a|b', t: [3] }];
  if (chance(0.03)) d.coach = pick(['x', [1], { chat: 'no', snapshots: { a: 1 } }, { chat: [null, 5, { id: 1 }, { id: 1 }], log: [{ kind: 'revert' }], snapshots: [5, { id: 2 }] }]);
  if (chance(0.03)) d.challenges = pick(['x', [], { '2026-01': { picked: [{ id: ['squat'], n: '5' }, { n: 5 }, { id: null, n: 2 }], done: ['squat'], at: 'x' } }]);
  if (chance(0.02)) d.routines = [{ id: 'a', ex: [{ id: 'x' }, { id: 'x' }, { id: 'y', sets: [{}, {}] }] }, { id: 'a' }, { id: { z: 1 } }, [1]];
  if (chance(0.02)) d.unitSet = pick(['x', [1], { at: '9' }]);
  return d;
}

const SPECIAL = 4 + 40 + 40 + 30 + 30 + 4 + 6;
const cases = [];
const record = (cur, next, opts) => {
  const c = { cur: cur === undefined ? null : clone(cur), next: clone(next), opts: clone(opts) };
  const run = clone(next);
  const o = clone(opts);
  if (o.report && typeof o.report === 'object') o.report = {};
  let error = null;
  try { stampPut(clone(cur), run, o); } catch (e) { error = e.name; }
  cases.push({ cur: JSON.stringify(c.cur), next: JSON.stringify(c.next), opts: JSON.stringify(c.opts), expect: error ? null : JSON.stringify(run), report: error ? null : (o.report ? JSON.stringify(o.report) : null), error });
};
const optsOf = (over, stamped, now, report = chance(0.8)) => ({ overRead: over, stamped, now, ...(report ? { report: {} } : {}) });

for (let i = 0; i < COUNT - SPECIAL; i++) {
  const shape = i % 10;
  const t = NOW + int(-60, 60) * 1000;
  const cur = baseDoc();
  if (shape === 0) { // first write: nothing stored yet
    record(null, oddities(baseDoc()), optsOf(chance(0.5), chance(0.5), t));
  } else if (shape <= 3) { // the older app over the revision it read
    record(cur, oddities(mutate(clone(cur), 'old')), optsOf(true, false, t));
  } else if (shape === 4) { // the app: stamps its own changes
    record(cur, oddities(mutate(clone(cur), 'new')), optsOf(true, true, t));
  } else if (shape === 5) { // a writer that read an older copy (a 409 merge on its side)
    record(cur, oddities(mutate(clone(cur), 'stale')), optsOf(chance(0.5), false, t));
  } else if (shape === 6) { // an API planner: reads, changes, puts
    record(cur, mutate(clone(cur), 'new'), optsOf(true, false, t));
  } else if (shape === 7) { // the fingerprint chain: the same older app pushes twice
    const sent1 = oddities(mutate(clone(cur), 'old'));
    const stored = clone(sent1);
    stampPut(clone(cur), stored, { overRead: true, stamped: false, now: t });
    stored._rev = 9;
    const next = mutate(clone(sent1), 'old');
    record(stored, next, optsOf(chance(0.85), chance(0.1), t + int(1, 5000)));
  } else if (shape === 8) { // in between: an updated app writes, then the older one's merge after the 409
    const sent1 = mutate(clone(cur), 'old');
    const stored = clone(sent1);
    stampPut(clone(cur), stored, { overRead: true, stamped: false, now: t });
    const mid = mutate(clone(stored), 'new');
    const stored2 = clone(mid);
    stampPut(clone(stored), stored2, { overRead: true, stamped: true, now: t + 2000 });
    record(stored2, mutate(clone(sent1), chance(0.5) ? 'old' : 'stale'), optsOf(chance(0.7), false, t + 9000));
  } else { // a reset, a restore, odd opts
    const next = oddities(mutate(clone(cur), pick(['old', 'new', 'stale'])));
    next.resetAt = pick([NOW + 99999, 0, undefined, cur.resetAt]);
    record(chance(0.9) ? cur : null, next, pick([optsOf(true, false, t), optsOf(false, false, t), optsOf(true, true, t), { overRead: true, now: String(t), report: {} }, { overRead: 1, stamped: 0, now: null, report: {} }, { now: t }, { overRead: true, now: t, report: 5 }]));
  }
}

// Caps and long lists: one fixture each (they are big), run as the older app and as the app.
{
  const big = baseDoc();
  big.deleted = { workouts: Object.fromEntries(Array.from({ length: 5100 }, (_, i) => [`w${i}`, NOW - 1_000_000 + (i % 977) * (i % 2 ? 1 : -1)])) };
  record(big, mutate(clone(big), 'old'), optsOf(true, false, NOW));
  const bigMerge = baseDoc();
  bigMerge.deleted = { routines: Object.fromEntries(Array.from({ length: 2600 }, (_, i) => [`r${i}`, NOW - i])) };
  const nx = clone(bigMerge); nx.deleted.routines = Object.fromEntries(Array.from({ length: 2600 }, (_, i) => [`s${i}`, NOW - 7 * i]));
  record(bigMerge, nx, optsOf(true, true, NOW));
  const prior = baseDoc();
  prior._prior = Object.fromEntries(Array.from({ length: 5003 }, (_, i) => [`k${i}`, ['1.a']]));
  record(prior, mutate(clone(prior), 'new'), optsOf(true, true, NOW));
  const coach = baseDoc();
  const text = 'x'.repeat(14000);
  coach.coach = { chat: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, at: NOW + i, text })), log: [], snapshots: [] };
  const nc = clone(coach); nc.coach.chat.push({ id: 'new', at: NOW + 99, text });
  record(coach, nc, optsOf(true, false, NOW));
}

// Boundaries the random walk rarely lands on.
for (let i = 0; i < 40; i++) { // equal removal stamps (the add-back wins), a removal stamp equal to the entry's time
  const cur = { _ts: NOW - 99, deleted: { workouts: {}, routines: {} }, workouts: [{ id: 'w1', _ts: NOW - 500 }, { id: 'w2', start: 7, end: NOW - 700 }], routines: [{ id: 'r1', _ts: 100 }] };
  const next = clone(cur);
  for (const k of ['w1', 'w2', 'w3']) { const v = NOW - int(1, 3) * 100; cur.deleted.workouts[k] = chance(0.5) ? v : -v; next.deleted.workouts[k] = chance(0.5) ? v : -v; }
  cur.deleted.routines.r1 = pick([100, -100, 101]); next.deleted.routines.r1 = pick([100, -100, 99]);
  if (chance(0.5)) next.workouts = [];
  if (chance(0.5)) next.routines = [];
  record(cur, next, optsOf(chance(0.7), chance(0.3), NOW));
}
for (let i = 0; i < 40; i++) { // exercises with repeating ids: the pairing by longest common run
  const ids = Array.from({ length: int(0, 6) }, () => pick(['a', 'b', 'c', 'd']));
  const ex = ids.map((id, j) => ({ id, sets: 3, pyramid: [j], pyramidRest: j }));
  const cur = { _ts: NOW - 9, routines: [{ id: 'r', name: 'x', ex }, { id: 'q', ex: ex.slice(0, 2) }] };
  let nx = ex.map(e => ({ id: e.id, sets: 3 }));
  for (let k = int(0, 3); k > 0; k--) { const op = int(0, 3); if (op === 0 && nx.length) nx.splice(int(0, nx.length - 1), 1); else if (op === 1) nx.splice(int(0, nx.length), 0, { id: pick(['a', 'e']), sets: 4 }); else if (op === 2 && nx.length > 1) nx.reverse(); else if (nx.length) nx[0].id = pick(['a', 'b', undefined]); }
  nx = nx.map(e => (e.id === undefined ? { sets: 1 } : e));
  record(cur, { _ts: NOW - 9, routines: [{ id: 'r', name: 'y', ex: nx }, { id: 'q', ex: nx.slice(0, 2) }] }, optsOf(true, false, NOW));
}
for (let i = 0; i < 30; i++) { // sets without ids: paired by position only when the lists are as long
  const sets = Array.from({ length: int(0, 4) }, (_, j) => ({ w: j, pyramidX: j + 1, ...(chance(0.3) ? { weightOrigin: 'x' } : {}) }));
  const cur = { _ts: NOW - 9, workouts: [{ id: 'w', d: 'x', start: 1, entries: [{ sg: 1, sets, extra: 1 }, { sets: sets.slice(0, 1) }] }] };
  const ns = sets.map(x => ({ w: x.w })); if (chance(0.4)) ns.pop(); if (chance(0.3)) ns.unshift({ w: 99 });
  record(cur, { _ts: NOW - 9, workouts: [{ id: 'w', d: 'x', start: 1, entries: [{ sets: ns }, { sets: [{ w: 0 }] }] }] }, optsOf(true, false, NOW));
}
for (let i = 0; i < 30; i++) { // a routine order moved on another device: the stale copy's order is put back
  const ids = ['a', 'b', 'c', 'd', 'e'].slice(0, int(2, 5));
  const cur = { _ts: NOW - 9, routines: ids.map(id => ({ id, name: id, _ts: NOW - 50 })), edited: { routineOrder: NOW - int(0, 2) * 100 } };
  const mine = [...ids]; mine.reverse(); if (chance(0.5)) mine.splice(int(0, mine.length), 0, 'new'); if (chance(0.3)) mine.pop();
  const next = { _ts: NOW - 9, routines: mine.map(id => ({ id, name: id, _ts: NOW - 50 })), edited: { routineOrder: NOW - int(0, 4) * 100 } };
  record(cur, next, optsOf(true, false, NOW));
}
{ // a coach namespace far over its cap: the guard stops after 60 removals; a single big item per list
  const big = n => 'y'.repeat(n);
  const a = baseDoc(); a.coach = { chat: Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, at: NOW + i, text: big(14000) })), log: Array.from({ length: 50 }, (_, i) => ({ id: `l${i}`, at: NOW + i, text: big(14000) })), snapshots: [] };
  const na = clone(a); na.coach.chat.push({ id: 'n', at: NOW + 99, text: 'z' });
  record(a, na, optsOf(true, false, NOW));
  const b = baseDoc(); b.coach = { chat: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, at: NOW + i, text: big(40000) })), log: [{ id: 'l', at: NOW }], snapshots: [{ id: 's', at: NOW }] };
  record(b, clone(b), optsOf(true, false, NOW));
  const c = baseDoc(); c.coach = { chat: [], log: [{ id: 'l', at: NOW, text: big(300000) }], snapshots: [] };
  record(c, clone(c), optsOf(true, false, NOW));
  const d = baseDoc(); d.coach = { chat: [], log: [], snapshots: [{ id: 's1', at: NOW, text: big(130000) }, { id: 's2', at: NOW + 1, text: big(130000) }, { id: 's3', at: NOW + 2, text: big(130000) }] };
  record(d, clone(d), optsOf(true, false, NOW));
}

{ // zero stamps: a removal stamp of 0 against an entry with no time, an Undo mark of 0 against a field with no stamp
  const cur = { _ts: NOW - 9, routines: [{ id: 'r1', name: 'a' }, { id: 'r2', name: 'b', _ts: 5, _u: { name: [1, 2, 0] } }], deleted: { routines: { r1: 0 } } };
  record(cur, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'b2', _ts: 5, _u: { name: [1, 2, 0] } }] }, optsOf(true, false, NOW));
  record(cur, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'b2', _ts: 5, _u: { name: [1, 2, 0] } }] }, optsOf(true, true, NOW));
  const cur2 = { _ts: NOW - 9, routines: [{ id: 'r2', name: 'b', _ts: 5, _f: { name: 0 } }] };
  record(cur2, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'c', _ts: 5, _f: { name: 0 }, _u: { name: [1, 2, 0], x: [1, 2, 3] } }] }, optsOf(true, false, NOW));
  record(cur2, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'c', _ts: 5, _u: { name: [1, 2, 0] } }] }, optsOf(true, true, NOW));
  // a three-part mark whose stamp is 0 on a field that did not change (settleMarks: `at > 0`): the mark is dropped
  record(cur2, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'b', other: 1, _ts: 5, _f: { name: 0 }, _u: { name: [1, 2, 0] } }] }, optsOf(true, false, NOW));
  record({ _ts: NOW - 9, routines: [{ id: 'r2', name: 'b', _ts: 5 }] }, { _ts: NOW - 9, routines: [{ id: 'r2', name: 'b', other: 1, _ts: 5, _u: { name: [1, 2, 0] } }] }, optsOf(true, false, NOW));
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, cases.map(c => JSON.stringify(c)).join('\n') + '\n');
const bad = cases.filter(c => c.error).length;
console.log(`${cases.length} fixtures (${bad} where stampPut throws) -> ${out}`);

// A small slice of the fixtures as extra recorded inputs for `rust-anything record --inputs gen/record-inputs.jsonl`
// (the module's functions called directly: reaches the lines the unit tests do not, for diff and gate).
{
  const lines = [];
  const add = (fn, ...args) => lines.push(JSON.stringify({ fn, args }));
  for (const c of [...cases.slice(0, 60), ...cases.slice(-150)]) {
    if (c.cur.length + c.next.length > 6000) continue;
    const cur = JSON.parse(c.cur), next = JSON.parse(c.next), opts = JSON.parse(c.opts);
    add('stampPut', cur, next, opts);
    add('keepUnknown', cur, next);
    add('mergeChallenges', next?.challenges, cur?.challenges);
    add('cleanChallenges', next?.challenges);
    add('mergeCoach', next?.coach, cur?.coach);
    add('mergeDeletions', cur?.deleted, next?.deleted);
    add('mergeEdits', cur?.edited, next?.edited);
    add('orderMoved', cur?.routines, next?.routines);
    add('highestStamp', cur);
    if (cur?.routines?.[0] && next?.routines?.[0]) add('stampEntry', cur.routines[0], next.routines[0], NOW);
  }
  fs.writeFileSync(path.join(here, 'record-inputs.jsonl'), lines.join('\n') + '\n');
}
