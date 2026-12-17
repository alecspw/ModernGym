/* core/signals.js: readiness, stalls, runs, holds, steps, rep mix; and that a huge history stays small. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signalsOf, plateausOf, forecastsOf, runsOf, holdsOf, readinessOf, repMixOf, gymStepsOf, isRunName } from '../coach/core/signals.js';
import { build } from '../coach/core/payload.js';

const NOW = Date.parse('2026-11-08T12:00:00Z');
const day = n => new Date(NOW - n * 86400000).toISOString().slice(0, 10);
const set = (w, r) => ({ w, r, done: true });
const BENCH = '0025';

test('readiness: low sleep and a high resting heart rate read as easy; one signal is not enough', () => {
  const v = { sleep: { v: 300, d: day(0), usual: 450 }, rhr: { v: 70, d: day(0), usual: 58 }, hrv: { v: 30, d: day(1), usual: 60 } };
  const r = readinessOf({}, NOW, v);
  assert.equal(r.level, 'easy');
  assert.ok(r.drivers.every(d => d.startsWith('-')));
  assert.equal(readinessOf({}, NOW, { sleep: v.sleep }), null);
  assert.equal(readinessOf({}, NOW, { sleep: { ...v.sleep, d: day(5) }, rhr: { ...v.rhr, d: day(5) } }), null, 'stale readings are ignored');
});

test('plateaus: a flat bench over 4+ sessions shows, a rising one does not', () => {
  const flat = [50, 40, 30, 12, 5].map(n => ({ d: day(n), entries: [{ id: BENCH, sets: [set(100, 5)] }] }));
  const rising = [50, 40, 30, 12, 5].map((n, i) => ({ d: day(n), entries: [{ id: '0032', sets: [set(60 + i * 5, 5)] }] }));
  const p = plateausOf({ workouts: [...flat, ...rising] }, NOW);
  assert.deepEqual(p.map(x => x.id), [BENCH]);
  assert.ok(p[0].weeks >= 3);
});

test('forecasts: a rising bench gets a bounded 4-week range, a short history none', () => {
  const up = [70, 60, 50, 40, 30, 20, 10, 3].map((n, i) => ({ d: day(n), entries: [{ id: BENCH, sets: [set(80 + i * 2.5, 5)] }] }));
  const few = [20, 10, 3].map((n, i) => ({ d: day(n), entries: [{ id: '0032', sets: [set(60 + i, 5)] }] }));
  const f = forecastsOf({ workouts: [...up, ...few] }, NOW);
  assert.deepEqual(f.map(x => x.id), [BENCH]);
  assert.ok(f[0].in4w.lo <= f[0].in4w.likely && f[0].in4w.likely <= f[0].in4w.hi && f[0].in4w.likely > f[0].e1rm);
  assert.equal(f[0].since, day(70));
  assert.deepEqual(signalsOf({ workouts: up }, NOW, { records: true }).forecasts.map(x => x.id), [BENCH]);
});

test('runs: records, splits and zones from a treadmill session; a walk is not a run', () => {
  const S = { customEx: [{ id: 'c1', name: 'Treadmill run' }, { id: 'c2', name: 'Incline walk' }], workouts: [{
    d: day(2), hrZones: [60, 600, 300, 0, 0],
    entries: [
      { id: 'c1', sets: [{ min: 6, speed: 10, at: 1, done: true }, { min: 6, speed: 12, at: 2, done: true }] },
      { id: 'c2', sets: [{ min: 30, speed: 5, at: 3, done: true }] }
    ] }] };
  const r = runsOf(S, NOW);
  assert.equal(r.records.longestKm.v, 2.2);
  assert.equal(r.records.k1.v, 300);
  assert.equal(r.last.splitsSec.length, 2);
  assert.deepEqual(r.last.hrZonePct, [6, 63, 31, 0, 0]);
  assert.equal(r.runs28d, 1);
  assert.ok(isRunName('Treadmill') && !isRunName('Elliptical machine walk') && !isRunName('High knee run in place'));
});

test('holds, rep mix and gym steps', () => {
  const S = { workouts: [
    { d: day(3), steps: { n: [1500, 500], src: 'x' }, entries: [{ id: 'plank', sets: [{ sec: 60, done: true }, { sec: 75, done: true }] }, { id: BENCH, sets: Array.from({ length: 12 }, () => set(80, 8)) }] }
  ] };
  assert.deepEqual(holdsOf(S).map(h => [h.id, h.sec]), [['plank', 75]]);
  assert.equal(repMixOf(S, NOW).hypertrophyPct, 100);
  assert.deepEqual(gymStepsOf(S, NOW), { sessions: 1, avg: 2000 });
});

test('switches: health data needs health, training data needs records', () => {
  const S = { workouts: [{ d: day(3), steps: { n: [900] }, entries: [{ id: 'plank', sets: [{ sec: 60, done: true }] }] }] };
  assert.equal(signalsOf(S, NOW, { records: true, health: false }).gymSteps, undefined);
  assert.equal(signalsOf(S, NOW, { records: false, health: true }).holds, undefined);
  assert.equal(signalsOf(S, NOW, { records: false, health: false }), null);
});

test('a huge history stays within budget', () => {
  const ids = Array.from({ length: 300 }, (_, i) => String(1000 + i));
  const workouts = Array.from({ length: 3000 }, (_, i) => ({
    id: 'w' + i, d: day(i % 400), hrZones: [10, 20, 30, 40, 50], steps: { n: [1000 + i] },
    entries: [
      ...ids.slice(i % 290, (i % 290) + 8).map(id => ({ id, sets: [set(50 + (i % 7), 5 + (i % 9)), { sec: 30 + (i % 50), done: true }] })),
      { id: 'cr', sets: [{ min: 20 + (i % 9), speed: 8 + (i % 5), at: i, done: true }] }
    ]
  }));
  const S = { workouts, customEx: [{ id: 'cr', name: 'Treadmill run' }], dayForm: { [day(0)]: { sleep: 2, energy: 2, sore: 4, stress: 4 } } };
  const vitals = { sleep: { v: 300, d: day(0), usual: 450 }, rhr: { v: 70, d: day(0), usual: 58 } };
  const sig = signalsOf(S, NOW, { vitals, records: true, health: true });
  const size = JSON.stringify(sig).length;
  console.log('signals chars', size); assert.ok(size < 3000, 'signals are ' + size + ' chars');
  const p = build({ ...S, coach: { share: { health: true } } }, { kind: 'review', now: NOW, vitals, handle: 'h' });
  assert.ok(p.signals && JSON.stringify(p).length <= 300000);
});
