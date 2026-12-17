/* What the Coach is told about readiness, stalls, runs, holds, gym steps, fatigue and rep ranges.
 *
 * One small block per signal, derived here from the synced state (like context.js: allowlist,
 * every number bounded, `now` handed in, no clock). The frontend computes the same things with
 * lib/readiness.ts, plateau.js, run-records.ts, hold-records.ts, rep-zones.ts and fatigue-warning.js,
 * which need the whole app (i18n, catalogue, equipment); this is a pure copy of their rules over
 * raw state so the server and the phone send the same thing. frontend/src/lib/coach-signals.test.js
 * pins the run, hold and rep-zone parts against the real modules.
 *
 * Approximations, on purpose: readiness has only the phone's vitals summary (latest and usual, no
 * 14-day spread) and no planned-muscle load; plateaus skip the planned-deload-week check and the
 * variation suggestions (the Coach picks those); fatigue is weekly sets plus sets in 72 h, not the
 * recovery model's curve.
 */
import { LIB_BY_ID } from './library.js';
import { muscleLoad } from './context.js';
import { fitTrend, PRESETS } from './forecast.js';

const DAY = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const list = v => (Array.isArray(v) ? v : []);
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r1 = v => Math.round(v * 10) / 10;
const clip = z => Math.max(-2, Math.min(2, z));
const EPS = 1e-9;
const MAX_WORKOUTS = 1500; // newest first; a decade of daily logs is still bounded
export const MAX_PLATEAUS = 5;
export const MAX_SPLITS = 12;
export const MAX_FORECASTS = 5;

const isWarm = s => {
  const ph = typeof s?.phase === 'string' ? s.phase.trim().toLowerCase() : '';
  return ph ? ph === 'warmup' || ph === 'warm-up' || ph === 'warm_up' : s?.warmup === true;
};
const sidesOf = s => (isMap(s?.sides) ? [s.sides.L, s.sides.R] : [s]);
// The reps a rest-pause row is read at (lib/onerm.ts oneRmRepsOf): its activation set, not the total or a later burst.
const activationReps = s => {
  const total = n(s?.r), parts = list(s?.clusters).map(c => n(c?.r));
  if (s?.type !== 'restpause' || !parts.length) return total;
  const biggest = Math.max(0, ...parts);
  if (s.cluster === true) return Math.min(total, biggest) || total;
  const before = total - parts.reduce((a, b) => a + b, 0);
  return before > 0 ? before : Math.min(total, biggest) || total;
};
// An assistance machine (lib/exercises.ts isAssisted): the logged weight is help, less is better.
const isAssistedEntry = en => (typeof en?.target?.assisted === 'boolean' ? en.target.assisted : (() => { const x = LIB_BY_ID.get(en?.id); return x?.eq === 'leverage machine' && /\bassist(ed)?\b/i.test(x.n); })());
const doneRows = en => list(en?.sets).filter(s => s && !isWarm(s)).flatMap(s => sidesOf(s)).filter(s => s && s.done === true);

function recent(S) {
  return list(S?.workouts).filter(w => isMap(w) && typeof w.d === 'string').slice(-MAX_WORKOUTS);
}

/* ---- readiness (lib/readiness.ts, over the vitals summary) ---- */
const WEIGHT = { sleep: 1, rhr: 1, hrv: 1, check: 0.8 };
export function readinessOf(S, now, vitals) {
  const today = iso(now), from = iso(now - DAY);
  const sig = [];
  const v = isMap(vitals) ? vitals : {};
  const one = (key, e, floor, sign, scale = 1) => {
    if (!isMap(e) || !(n(e.v) > 0) || !(n(e.usual) > 0) || typeof e.d !== 'string' || e.d < from || e.d > today) return;
    sig.push({ key, z: clip(sign * (n(e.v) - n(e.usual)) / scale / Math.max(floor(n(e.usual)), 1e-6)) });
  };
  one('sleep', v.sleep, () => 45, 1);
  one('rhr', v.rhr, () => 2, -1);
  one('hrv', v.hrv, m => m * 0.1, 1);
  const f = isMap(S?.dayForm?.[today]) ? S.dayForm[today] : null;
  if (f) {
    const g = k => (Number.isInteger(f[k]) && f[k] >= 1 && f[k] <= 5 ? f[k] : null);
    const vals = [g('sleep'), g('energy'), g('sore') == null ? null : 6 - g('sore'), g('stress') == null ? null : 6 - g('stress')].filter(x => x != null);
    if (vals.length) sig.push({ key: 'check', z: clip(vals.reduce((a, b) => a + b, 0) / vals.length - 3) });
  }
  if (sig.length < 2) return null;
  const wsum = sig.reduce((a, x) => a + WEIGHT[x.key], 0);
  const score = Math.round(Math.max(0, Math.min(100, 50 + 25 * sig.reduce((a, x) => a + x.z * WEIGHT[x.key], 0) / wsum)));
  const level = score >= 65 ? 'push' : score <= 40 ? 'easy' : 'normal';
  const drivers = sig.filter(x => Math.abs(x.z) >= 0.5).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 2).map(x => (x.z > 0 ? '+' : '-') + x.key);
  return { level, score, ...(drivers.length ? { drivers } : {}) };
}

/* ---- plateaus (lib/plateau.js): >= 4 sessions in 8 weeks, best flat for 3 weeks ---- */
const e1rm = (w, r) => (w > 0 && r >= 1 && r <= 12 ? w * (1 + (r === 1 ? 0 : r / 30)) : 0);
function scoreOf(en) {
  const rows = doneRows(en);
  const holds = rows.filter(s => n(s.sec) > 0 && !(n(s.r) > 0));
  if (holds.length) return Math.max(...holds.map(s => n(s.sec)));
  const reps = rows.filter(s => n(s.r) > 0 && !(n(s.min) > 0));
  if (!reps.length) return 0;
  // Assisted: less help is better, scored as -min(help) like plateau.js (so the score is negative).
  if (isAssistedEntry(en)) return -Math.min(...reps.map(s => n(s.w)));
  // shortcut: always Epley; the app uses the profile's formula (S.oneRmFormula). Same plateau for any
  // formula that moves with load and reps; upgrade if the formulas get a shared module.
  const est = Math.max(...reps.map(s => e1rm(n(s.w), activationReps(s))));
  return est > 0 ? est : Math.max(...reps.map(s => activationReps(s)));
}
export function plateausOf(S, now) {
  const t0 = Date.parse(iso(now) + 'T12:00:00Z'), per = new Map();
  for (const w of recent(S)) {
    const t = Date.parse(w.d.slice(0, 10) + 'T12:00:00Z');
    if (!(t <= t0 + DAY) || t0 - t > 57 * DAY) continue;
    for (const en of list(w.entries)) {
      if (typeof en?.id !== 'string') continue;
      const y = scoreOf(en);
      if (y !== 0) { if (!per.has(en.id)) per.set(en.id, []); per.get(en.id).push({ t, y }); }
    }
  }
  const out = [];
  for (const [id, pts] of per) {
    if (pts.length < 4) continue;
    const cut = t0 - 21 * DAY, before = pts.filter(p => p.t < cut), rec = pts.filter(p => p.t >= cut);
    if (!before.length || !rec.length) continue;
    const bb = Math.max(...before.map(p => p.y));
    const tol = Math.abs(bb) * 0.01;
    if (Math.max(...rec.map(p => p.y)) > bb + tol) continue;
    const at = Math.max(...before.filter(p => p.y >= bb - tol).map(p => p.t));
    out.push({ id: id.slice(0, 64), name: LIB_BY_ID.get(id)?.n || null, weeks: Math.max(3, Math.floor((t0 - at) / (7 * DAY))), best: r1(Math.abs(bb)) });
  }
  return out.sort((a, b) => b.weeks - a.weeks).slice(0, MAX_PLATEAUS);
}

/* ---- forecasts (lib/forecast.ts over core/forecast.js): e1RM trend of the most trained lifts ---- */
// shortcut: Epley like plateausOf, not the profile's formula; a trend in the same formula reads the same.
export function forecastsOf(S, now) {
  const today = iso(now), per = new Map();
  for (const w of recent(S)) {
    const t = Date.parse(w.d.slice(0, 10) + 'T12:00:00Z');
    if (!(t <= now + DAY)) continue;
    for (const en of list(w.entries)) {
      if (typeof en?.id !== 'string' || isAssistedEntry(en)) continue;
      const rows = doneRows(en);
      if (rows.some(s => n(s.sec) > 0 && !(n(s.r) > 0))) continue;
      const y = Math.max(0, ...rows.filter(s => n(s.r) > 0 && !(n(s.min) > 0)).map(s => e1rm(n(s.w), activationReps(s))));
      if (y > 0) { if (!per.has(en.id)) per.set(en.id, []); per.get(en.id).push({ t, y }); }
    }
  }
  const out = [];
  for (const [id, pts] of per) {
    const fit = fitTrend(pts, { ...PRESETS.e1rm, today });
    if (!fit) continue;
    const a = fit.at(0), b = fit.at(28);
    out.push({ id: id.slice(0, 64), name: LIB_BY_ID.get(id)?.n || null, sessions: fit.n, since: iso(fit.from), e1rm: r1(a.y), in4w: { likely: r1(b.y), lo: r1(b.tlo), hi: r1(b.thi) } });
  }
  return out.sort((x, y) => y.sessions - x.sessions).slice(0, MAX_FORECASTS);
}

/* ---- runs (lib/run-records.ts, cardio-kind.js kindOfName) ---- */
// Same order as cardio-kind.js NAME_KIND: first match wins, so "elliptical machine walk" is not a run.
const NAME_KIND = [
  [/swim|schwimm|natation|nata[cç]|nuoto|p[lł]ywan/, 'swim'],
  [/elliptic|cross.?trainer|wave machine|ellittic|el[ií]ptic/, 'elliptical'],
  [/stair|step.?mill|stepper|treppe|escalier|escada|escalera/, 'stairs'],
  [/jump.?rope|skip.?rope|skipping|seilspring|springseil|corde [aà] sauter|comba|corda/, 'rope'],
  [/ski.?erg|\bski(ing|en)?\b|langlauf|skifahr/, 'ski'],
  [/\brow(ing|er)?\b|rudern|ruder|aviron|remo\b|vogatore/, 'row'],
  [/aquabike|bike|bicycl|cycl|\bspin|ergometer|velo|v[ée]lo|\brad(fahren)?\b|hometrainer|bici|cicl/, 'ride'],
  [/hike|hiking|wander|randonn|trekking|senderismo|escursion/, 'hike'],
  [/walk|gehen|spazier|\bmarche\b|caminhada|caminar|camminat/, 'walk'],
  [/treadmill|\brun\b|runn|\bjog|sprint|trot|laufen|laufband|joggen|course|corrida|correr|corsa|\bbieg/, 'run']
];
const DRILL = /high knee|butt kick|in place|on spot|on the spot|place jog|quick feet|against wall|wheel run|push to run|run and |shuffle|ski step|wind sprint/;
export const isRunName = name => {
  const s = String(name || '').toLowerCase();
  const hit = NAME_KIND.find(([re]) => re.test(s));
  return hit?.[1] === 'run' && !DRILL.test(s);
};
function nameOf(S, id) {
  const c = list(S?.customEx).find(x => x && x.id === id);
  return LIB_BY_ID.get(id)?.n || (typeof c?.name === 'string' ? c.name : typeof c?.n === 'string' ? c.n : '');
}
function track(rows) {
  const pts = [[0, 0]];
  rows.map((r, i) => ({ r, i })).sort((a, b) => (n(a.r.at) - n(b.r.at)) || a.i - b.i).forEach(({ r }) => {
    const min = n(r.min), km = n(r.km) > 0 ? n(r.km) : n(r.speed) * min / 60;
    if (!(min > 0) || !(km > 0)) return;
    const [d, t] = pts[pts.length - 1];
    pts.push([d + km, t + min * 60]);
  });
  return pts;
}
const timeAt = (pts, d) => {
  for (let i = 1; i < pts.length; i++) if (d <= pts[i][0] + EPS) {
    const [d0, t0] = pts[i - 1], [d1, t1] = pts[i];
    return t0 + (t1 - t0) * (d - d0) / (d1 - d0);
  }
  return pts[pts.length - 1][1];
};
function bestEffort(pts, km) {
  const total = pts[pts.length - 1][0];
  if (total + EPS < km) return null;
  let best = Infinity;
  for (const [d] of pts) for (const s of [d, d - km]) {
    if (s < -EPS || s + km > total + EPS) continue;
    best = Math.min(best, timeAt(pts, Math.min(total, s + km)) - timeAt(pts, Math.max(0, s)));
  }
  return Number.isFinite(best) ? Math.round(best * 100) / 100 : null;
}
function splitsOf(pts) {
  const total = pts[pts.length - 1][0], out = [];
  for (let k = 1; k <= total + EPS; k++) out.push(Math.round((timeAt(pts, k) - timeAt(pts, k - 1)) * 100) / 100);
  return out;
}
const runRows = (S, w) => list(w.entries).filter(e => typeof e?.id === 'string' && isRunName(nameOf(S, e.id)))
  .map(e => doneRows(e).filter(s => n(s.min) > 0 && (n(s.speed) > 0 || n(s.km) > 0))).filter(r => r.length);

/** Run records over the whole history (seconds, km, s/km), the latest run's splits and its zones. */
export function runsOf(S, now) {
  const rec = {}, put = (k, v, lower, d) => {
    if (!(v > 0)) return;
    if (!rec[k] || (lower ? v < rec[k].v : v > rec[k].v)) rec[k] = { v, d };
  };
  let last = null, runs28 = 0, km28 = 0;
  const from = iso(now - 28 * DAY);
  for (const w of recent(S)) {
    const d = w.d.slice(0, 10);
    for (const rows of runRows(S, w)) {
      const pts = track(rows), km = pts[pts.length - 1][0], sec = pts[pts.length - 1][1];
      if (!(km > 0)) continue;
      put('k1', bestEffort(pts, 1), true, d); put('k5', bestEffort(pts, 5), true, d); put('k10', bestEffort(pts, 10), true, d);
      put('longestKm', Math.round(km * 1000) / 1000, false, d);
      if (km >= 1) put('paceSecPerKm', Math.round(sec / km * 100) / 100, true, d);
      if (d >= from) { runs28++; km28 += km; }
      if (!last || d >= last.d) last = { d, km: r1(km), splits: splitsOf(pts).slice(0, MAX_SPLITS), w };
    }
  }
  if (!last) return null;
  const zones = list(last.w.hrZones).map(n);
  const zt = zones.reduce((a, b) => a + b, 0);
  return {
    records: Object.fromEntries(Object.entries(rec).map(([k, x]) => [k, { v: Math.round(x.v * 100) / 100, d: x.d }])),
    last: { d: last.d, km: last.km, splitsSec: last.splits, ...(zones.length === 5 && zt > 0 ? { hrZonePct: zones.map(z => Math.round(z / zt * 100)) } : {}) },
    runs28d: runs28, km28d: r1(km28)
  };
}

/* ---- holds (lib/hold-records.ts): longest ever per timed exercise, at the heaviest load among its bests ---- */
export function holdsOf(S) {
  const by = new Map();
  for (const w of recent(S)) for (const en of list(w.entries)) {
    if (typeof en?.id !== 'string') continue;
    for (const s of doneRows(en)) {
      if (!(n(s.sec) > 0) || n(s.r) > 0 || n(s.min) > 0) continue;
      const b = by.get(en.id), h = { sec: n(s.sec), w: n(s.w), d: w.d.slice(0, 10) };
      if (!b || h.sec > b.sec || (h.sec === b.sec && h.w > b.w)) by.set(en.id, h);
    }
  }
  return [...by.entries()].sort((a, b) => (a[1].d < b[1].d ? 1 : -1)).slice(0, 6)
    .map(([id, h]) => ({ id: id.slice(0, 64), name: LIB_BY_ID.get(id)?.n || null, sec: h.sec, ...(h.w > 0 ? { w: h.w } : {}), on: h.d }));
}

/* ---- rep-range mix (lib/rep-zones.ts), last 28 days, reps work sets ---- */
export function repMixOf(S, now) {
  const from = iso(now - 28 * DAY), z = { strength: 0, hypertrophy: 0, endurance: 0 };
  let total = 0;
  for (const w of recent(S)) {
    if (w.d.slice(0, 10) < from) continue;
    for (const en of list(w.entries)) for (const s of list(en?.sets)) {
      if (!s || isWarm(s)) continue;
      for (const row of sidesOf(s)) {
        const r = activationReps(row);
        if (row?.done !== true || r <= 0 || n(row.min) > 0) continue;
        const share = isMap(s.sides) ? 0.5 : 1;
        z[r <= 5 ? 'strength' : r <= 12 ? 'hypertrophy' : 'endurance'] += share; total += share;
      }
    }
  }
  if (total < 10) return null;
  return { strengthPct: Math.round(z.strength / total * 100), hypertrophyPct: Math.round(z.hypertrophy / total * 100), endurancePct: Math.round(z.endurance / total * 100), sets: Math.round(total) };
}

/* ---- gym steps (w.steps = { n: [per-window counts], src }) ---- */
export function gymStepsOf(S, now) {
  const from = iso(now - 28 * DAY), counts = [];
  for (const w of recent(S)) {
    if (w.d.slice(0, 10) < from || !isMap(w.steps)) continue;
    const c = list(w.steps.n).map(n).filter(x => x > 0).reduce((a, b) => a + b, 0);
    if (c > 0 && c < 200000) counts.push(c);
  }
  return counts.length ? { sessions: counts.length, avg: Math.round(counts.reduce((a, b) => a + b, 0) / counts.length) } : null;
}

/* ---- fatigue (lib/fatigue-warning.js, approximated): over the weekly volume and recent work ---- */
export function fatigueOf(S, now) {
  return muscleLoad(S, now).filter(m => m.sets7d >= 20 && m.sets72h >= 8).slice(0, 4).map(m => ({ muscle: m.muscle, sets7d: m.sets7d, sets72h: m.sets72h }));
}

/**
 * The `signals` block of a payload, or null when there is nothing in it. Training-derived parts
 * come with the `records` switch; readiness and gym steps are health data and need `health`.
 */
export function signalsOf(S, now, { vitals = null, records = true, health = false } = {}) {
  const out = {};
  if (records) {
    const p = plateausOf(S, now); if (p.length) out.plateaus = p;
    const fc = forecastsOf(S, now); if (fc.length) out.forecasts = fc;
    const f = fatigueOf(S, now); if (f.length) out.fatigue = f;
    const r = runsOf(S, now); if (r) out.runs = r;
    const h = holdsOf(S); if (h.length) out.holds = h;
    const z = repMixOf(S, now); if (z) out.repMix = z;
  }
  if (health) {
    const rd = readinessOf(S, now, vitals); if (rd) out.readiness = rd;
    const g = gymStepsOf(S, now); if (g) out.gymSteps = g;
  }
  return Object.keys(out).length ? out : null;
}
