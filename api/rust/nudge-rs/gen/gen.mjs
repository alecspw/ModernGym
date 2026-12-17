// Seeded parity fixtures for nudge-rs (HANDOFF-rust-plan.md U2, risk R4).
//   node gen/gen.mjs [out.jsonl] [count] [seed]      defaults: fixtures/fixtures.jsonl, 1000, 20261217
// Each fixture is a state (the exact JSON text) and a list of calls of the REAL functions of api/nudge.js, with a
// pinned clock (Date.now() is NOW), and what Node answered as the exact JSON text (NaN and -0 as {"$num": ...})
// or that it threw. tests/parity.rs makes the same calls on the Rust port and compares bytes (through jsjson).
// The states are those of queue-rs/gen/states.mjs, plus a family with a plan every day, so that missed days,
// the back-off after three and the 15-day look-back are reached.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { excusedOn, lineIndex, nudgeFor, nudgeMinute, nudgeWindowOpen, toneOf } from '../../../nudge.js';
import { ISO_ODD, NOW, isoOf, makeState, rng } from '../../queue-rs/gen/states.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(here, '..', 'fixtures', 'fixtures.jsonl');
const COUNT = Number(process.argv[3]) || 1000;
const SEED = Number(process.argv[4]) || 20261217;
Date.now = () => NOW;

const FNS = { toneOf, nudgeMinute, nudgeWindowOpen, excusedOn, nudgeFor, lineIndex };
const U = { $undefined: true };
const enc = v => (v === undefined ? U : v);
const dec = v => (v && typeof v === 'object' && v.$undefined === true ? undefined : v && typeof v === 'object' && typeof v.$num === 'string' ? Number(v.$num) : v);
const show = r => (typeof r === 'number' && !Number.isFinite(r) ? JSON.stringify({ $num: String(r) }) : Object.is(r, -0) ? '{"$num":"-0"}' : JSON.stringify(r));
const call = (fn, S, rest) => { try { return { expect: show(FNS[fn](...(fn === 'nudgeFor' || fn === 'excusedOn' ? [S] : []), ...rest.map(dec))) }; } catch (e) { return { throws: e.name }; } };

const g = rng(SEED);
const { int, chance, pick } = g;
const HHMM = ['00:00', '07:59', '08:00', '18:00', '18:30', '19:59', '20:00', '20:01', '21:29', '21:30', '21:31', '23:59', '24:00', '99:99', '7:00', '', null, undefined, 5, 'ab:cd', '08:00\n', ' 08:00', '08:000', ['08:00'], { a: 1 }, true, '１２:００'];
const fixtures = [];
const inputs = [];
const push = (S0, build, keep) => {
  const text = S0 === undefined ? 'null' : JSON.stringify(S0);
  const S = S0 === undefined ? undefined : JSON.parse(text);
  const calls = [];
  build((fn, rest) => { calls.push({ fn, args: JSON.stringify(rest.map(enc)), ...call(fn, S, rest) }); if (keep) inputs.push(JSON.stringify({ fn, args: [...(fn === 'nudgeFor' || fn === 'excusedOn' ? [JSON.parse(text)] : []), ...rest.map(enc)] })); });
  fixtures.push({ s: text, undef: S0 === undefined, calls });
};
for (let n = 0; n < COUNT + 300; n++) {
  const { S: S0, day, base } = makeState(g);
  const family = n >= COUNT && Array.isArray(S0.routines) && S0.routines.length > 0;
  if (family) { // a plan every day, workouts here and there
    const rs = S0.routines.map(r => r?.id).filter(x => typeof x === 'string');
    if (rs.length) {
      S0.week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, pick(rs)]));
      if (chance(0.5)) S0.dayPlan = {};
      S0.workouts = Array.isArray(S0.workouts) ? S0.workouts.filter(() => chance(0.4)) : [];
      if (chance(0.6)) S0.workouts.push({ d: day(int(-12, -1)), start: NOW - 5e9, routineId: pick(rs), name: 'x' });
    }
  }
  push(S0, add => {
    const dates = Array.from({ length: 6 }, () => day(int(-14, 12)));
    if (S0.queue?.since > 0 && Number.isFinite(S0.queue.since) && S0.queue.since < 8.64e15) { const d = new Date(S0.queue.since).getTime(); for (const k of [-1, 0, 1]) dates.push(isoOf(d + k * 86_400_000)); }
    if (S0.dayNotes && typeof S0.dayNotes === 'object') dates.push(...Object.keys(S0.dayNotes).slice(0, 3));
    if (chance(0.2)) dates.push(pick(ISO_ODD));
    if (chance(0.04)) dates.push(pick([5, null, undefined, ['2026-12-20'], {}]));
    for (const d of dates) { add('nudgeFor', [d]); add('excusedOn', [d]); }
    add('toneOf', [S0.reminder]);
    add('nudgeMinute', [S0.reminder?.time]);
    add('nudgeWindowOpen', [S0.reminder?.time, pick(HHMM)]);
  }, n % 5 === 0);
}
for (const S0 of [null, undefined, 5, 'abc', [], true, { workouts: 'x', routines: 7 }, { workouts: [null, 5, { d: '2026-12-20' }, []], routines: [{ id: 'r' }], week: { 0: 'r', 1: 'r', 2: 'r', 3: 'r', 4: 'r', 5: 'r', 6: 'r' } }]) push(S0, add => { for (const d of ['2026-12-20', '2026-12-21', '2027-01-04', 'x', undefined]) { add('nudgeFor', [d]); add('excusedOn', [d]); } }, true);
push(null, add => { // the small scalar functions over everything that can reach them
  for (const a of HHMM) { add('nudgeMinute', [a]); for (const b of HHMM) add('nudgeWindowOpen', [a, b]); }
  for (const r of [undefined, null, 5, 'x', [], {}, { tone: 'friendly' }, { tone: 'guilt' }, { tone: 'drill' }, { tone: 'DRILL' }, { tone: 5 }, { tone: ['drill'] }, { tone: null }, { tone: 'toString' }, { tone: '__proto__' }]) add('toneOf', [r]);
  for (const d of [...ISO_ODD, '2026-12-20', '2027-01-15', '1970-01-01', '1969-12-31', '2262-04-11', 20261217, null, undefined, ['2026-12-20'], {}]) for (const n of [4, 3, 1, 0, -3, 2.5, 1e300, null, undefined, '4', 'x', [4], { $num: 'Infinity' }, { $num: '-Infinity' }, { $num: 'NaN' }, '0x10', ' 5 ']) add('lineIndex', [d, n]);
}, false);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, fixtures.map(f => JSON.stringify(f)).join('\n') + '\n');
const n = fixtures.reduce((a, f) => a + f.calls.length, 0), t = fixtures.reduce((a, f) => a + f.calls.filter(c => c.throws).length, 0);
console.log(`${fixtures.length} states, ${n} calls (${t} where the function throws) -> ${out}`);
fs.writeFileSync(path.join(here, 'record-inputs.jsonl'), inputs.slice(0, 1500).join('\n') + '\n');
