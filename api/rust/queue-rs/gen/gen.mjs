// Seeded parity fixtures for queue-rs (HANDOFF-rust-plan.md U2, risk R4).
//   node gen/gen.mjs [out.jsonl] [count] [seed]      defaults: fixtures/fixtures.jsonl, 1000, 20261217
// Each fixture is a state (the exact JSON text) and a list of calls of the REAL functions of api/queue.js with a
// pinned clock (Date.now() is NOW, so a missing `today` means the same day on both sides), with what Node
// answered, as the exact JSON text (a Set as {"$set": [...]}, NaN and -0 as {"$num": ...}) or that it threw.
// tests/parity.rs makes the same calls on the Rust port and compares bytes (through jsjson).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayPick, effectiveRoutineId, loopIds, pinState, queueLiveOn } from '../../../queue.js';
import { ISO_ODD, NOW, isoOf, makeState, rng } from './states.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(here, '..', 'fixtures', 'fixtures.jsonl');
const COUNT = Number(process.argv[3]) || 1000;
const SEED = Number(process.argv[4]) || 20261217;
Date.now = () => NOW;

const FNS = { dayPick, pinState, loopIds, effectiveRoutineId, queueLiveOn };
const U = { $undefined: true };
const enc = v => (v === undefined ? U : v);
const dec = v => (v && typeof v === 'object' && v.$undefined === true ? undefined : v);
const show = r => JSON.stringify(r instanceof Set ? { $set: [...r] } : r);

export function call(fn, S, rest) {
  try { return { expect: show(FNS[fn](S, ...rest.map(dec))) }; } catch (e) { return { throws: e.name }; }
}

const g = rng(SEED);
const { int, chance, pick } = g;
const fixtures = [];
const inputs = [];
for (let n = 0; n < COUNT + 400; n++) {
  const { S: S0, day } = makeState(g);
  const focus = n >= COUNT ? (n % 2 ? 'loop' : 'combo') : null;
  if (Array.isArray(S0.routines) && S0.routines.length > 1) {
    const rs = S0.routines.map(r => r?.id).filter(x => typeof x === 'string');
    if (focus === 'loop') { // a loop the queue is (or is not) running
      S0.rotation = { id: 'rot', sequence: [...rs.slice(0, 3), 'rest', ...rs.slice(1, 2), 4] };
      if (S0.queue && typeof S0.queue === 'object') S0.queue.rotationId = pick(['rot', 'rot', 'rot2']); else S0.scheduleMode = pick(['rotation', 'week']);
      S0.week = Object.fromEntries(rs.slice(0, 5).map((r, i) => [i, pick([r, [r, rs[0]]])]));
    }
    if (focus === 'combo') { // dates with several routines picked, some of them pinned, trained or in the queue
      S0.dayPlan = typeof S0.dayPlan === 'object' && S0.dayPlan ? S0.dayPlan : {}; S0.dayPlanIds = {};
      for (let i = 0; i < 4; i++) { const d = day(int(-4, 8)), pk = [pick(rs), pick(rs), pick(rs)]; S0.dayPlan[d] = pk[0]; S0.dayPlanIds[d] = chance(0.8) ? pk : [pk[1], ...pk]; }
    }
  }
  const text = JSON.stringify(S0);
  const S = JSON.parse(text);
  const calls = [];
  const add = (fn, rest) => { calls.push({ fn, args: JSON.stringify(rest.map(enc)), ...call(fn, S, rest) }); if (n % 5 === 0) inputs.push(JSON.stringify({ fn, args: [JSON.parse(text), ...rest.map(enc)] })); };
  const ids = [...(Array.isArray(S.routines) ? S.routines.map(r => r?.id) : []), ...(Array.isArray(S.queue?.ids) ? S.queue.ids : []), 'ghost', 'rest', undefined];
  const dates = Array.from({ length: 5 }, () => day(int(-10, 12)));
  if (S.queue?.since > 0 && Number.isFinite(S.queue.since) && S.queue.since < 8.64e15) { const d = new Date(S.queue.since).getTime(); for (const k of [-1, 0, 1]) dates.push(isoOf(d + k * 86_400_000)); }
  if (typeof S.queue?.startsOn === 'string') dates.push(S.queue.startsOn);
  if (S.dayPlan && typeof S.dayPlan === 'object') dates.push(...Object.keys(S.dayPlan).slice(0, 4));
  if (chance(0.25)) dates.push(pick(ISO_ODD));
  if (chance(0.04)) dates.push(pick([5, null, undefined, ['2026-12-20'], {}]));
  add('loopIds', []);
  for (const d of dates) {
    add('effectiveRoutineId', [d]);
    add('effectiveRoutineId', [d, d]);
    add('queueLiveOn', [d]);
    add('dayPick', [d]);
    const id = pick(ids);
    add('pinState', [id, undefined, d]);
    add('pinState', [id, d, d]);
    if (chance(0.5)) add('pinState', [id, day(int(-10, 12)), d]);
    if (chance(0.2)) add('pinState', [id, d]);
    if (chance(0.15)) add('effectiveRoutineId', [d, pick([day(0), 5, null, 'x'])]);
  }
  fixtures.push({ s: text, calls });
}
// Direct calls on states that are no objects, and an odd `since`/zone grid, so the throwing and Intl paths are in.
const HOSTILE = [null, undefined, 5, 'abc', [], true, { queue: { ids: ['a'], since: 5 }, routines: 'x' }];
for (const S0 of HOSTILE) {
  const text = S0 === undefined ? 'null' : JSON.stringify(S0);
  const S = S0 === undefined ? undefined : S0;
  const calls = [];
  for (const [fn, rest] of [['loopIds', []], ['dayPick', ['2026-12-20']], ['queueLiveOn', ['2026-12-20']], ['effectiveRoutineId', ['2026-12-20']], ['effectiveRoutineId', ['2026-12-20', '2026-12-20']], ['pinState', ['r0', undefined, '2026-12-20']], ['pinState', ['r0', '2026-12-20', '2026-12-20']]]) calls.push({ fn, args: JSON.stringify(rest.map(enc)), ...call(fn, S, rest) });
  fixtures.push({ s: text, undef: S0 === undefined, calls });
}
for (let n = 0; n < 300; n++) { // when does a queue with only a clock start? (dayIn over zones and instants)
  const tz = pick(['UTC', 'Europe/Berlin', 'America/Los_Angeles', 'Asia/Kolkata', 'Pacific/Chatham', 'Australia/Lord_Howe', 'Pacific/Kiritimati', 'Etc/GMT-14', 'america/new_york', 'utc', '+05:30', '-0800', '+01', 'EST', 'Bad/Zone', '', null, 5, ['Europe/Paris'], 'Asia/Kathmandu', 'America/St_Johns', 'Europe/Berlin ', '+24:00', '+0100', '-05:30', 'Z']);
  const since = pick([NOW + int(-400, 400) * 3_600_000 * int(1, 40), int(1, 9e12), 3_600_000 * int(1, 9999999), 8.64e15, 8.64e15 + 1, 253402300800000 + int(0, 86399) * 1000, 2 ** 53, 0.5, 1e21]);
  const S = JSON.parse(JSON.stringify({ routines: [{ id: 'a', name: 'A' }], queue: { ids: ['a'], since }, ...(tz === undefined ? {} : { reminder: { tz } }) }));
  const calls = [];
  const base = Number.isFinite(since) && since < 8.64e15 ? since : NOW;
  for (let k = -2; k <= 2; k++) for (const fn of ['queueLiveOn', 'effectiveRoutineId']) { const rest = [isoOf(base + k * 86_400_000)]; calls.push({ fn, args: JSON.stringify(rest), ...call(fn, S, rest) }); }
  fixtures.push({ s: JSON.stringify(S), calls });
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, fixtures.map(f => JSON.stringify(f)).join('\n') + '\n');
const n = fixtures.reduce((a, f) => a + f.calls.length, 0), t = fixtures.reduce((a, f) => a + f.calls.filter(c => c.throws).length, 0);
console.log(`${fixtures.length} states, ${n} calls (${t} where the function throws) -> ${out}`);
fs.writeFileSync(path.join(here, 'record-inputs.jsonl'), inputs.slice(0, 1500).join('\n') + '\n');
