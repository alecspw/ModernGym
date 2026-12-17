// Seeded states and dates for the queue-rs and nudge-rs parity fixtures (HANDOFF-rust-plan.md U2, R4).
// Shared by both gen.mjs files. Everything here is a function of the seed: nothing reads the time or Math.random.
export const NOW = 1_800_000_000_000; // 2027-01-15, the clock both sides run on
export const rng = seed => {
  let st = seed >>> 0; // mulberry32
  const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const chance = p => rnd() < p;
  const pick = xs => xs[Math.floor(rnd() * xs.length)];
  return { rnd, int, chance, pick };
};

const DAY = 86_400_000;
export const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const ZONES = ['UTC', 'Europe/Berlin', 'America/Los_Angeles', 'Asia/Kolkata', 'Pacific/Chatham', 'Australia/Lord_Howe', 'Pacific/Kiritimati', 'Etc/GMT-14', 'america/new_york', 'utc', '+05:30', '-0800', '+01', 'EST', 'Bad/Zone', '', null, 5, ['Europe/Paris'], { a: 1 }, 'Asia/Kathmandu', 'Pacific/Apia', 'America/St_Johns'];
const NAMES = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Zehä', '💪 day', 'A + B', 'Push + Pull', 'x', ''];

export function makeState(g) {
  const { int, chance, pick } = g;
  const base = NOW + int(-30, 20) * DAY;
  const day = (off = 0) => isoOf(base + off * DAY);
  const nr = int(0, 6);
  const rid = i => (chance(0.04) ? i : `r${i}`);
  const routines = Array.from({ length: nr }, (_, i) => (chance(0.04) ? pick([null, 5, 'str', [], { id: undefined }]) : { id: rid(i), name: pick(NAMES), ...(chance(0.05) ? { name: undefined } : {}) }));
  if (nr > 2 && chance(0.1)) routines[1] = { ...routines[0] }; // a repeated id: the first one's name counts
  const S = { routines };
  const ids = () => Array.from({ length: int(0, nr + 1) }, () => pick([...routines.map(r => r?.id), 'ghost', `r${int(0, 8)}`, chance(0.1) ? 0 : 'r0'])).filter(x => x !== undefined);
  if (chance(0.7)) {
    const q = { ids: ids() };
    if (chance(0.85)) q.since = pick([int(1, 5) * 1000, base + int(-5, 5) * DAY + int(0, 86399) * 1000, base - int(0, 3) * DAY, 0, -5, 1e12 + int(0, 9e11), 1.5, true]);
    if (chance(0.6)) q.startsOn = pick([day(int(-7, 3)), day(int(-7, 3)), day(0), '', 7, '2026-02-30']);
    if (chance(0.25)) q.strict = chance(0.8);
    if (chance(0.4)) q.rotationId = pick(['rot', 'rot', 'rot2', 5]);
    if (chance(0.05)) q.label = 'W';
    S.queue = q;
  } else if (chance(0.1)) S.queue = pick([null, 'x', [], {}, { ids: 'r1' }, { ids: {} }, 5, { ids: [] }]);
  S.workouts = Array.from({ length: int(0, 8) }, () => {
    if (chance(0.04)) return pick([null, 5, 'w', []]);
    const r = pick(routines.filter(Boolean));
    const w = { d: day(int(-12, 4)), start: pick([int(1, 6) * 1000, base + int(-12, 4) * DAY, int(900, 1100)]), name: pick(NAMES) };
    const k = r && typeof r === 'object' ? r.id : undefined;
    if (chance(0.5)) w.routineIds = [k, ...(chance(0.3) ? [rid(int(0, nr))] : [])]; else if (chance(0.8)) w.routineId = k;
    if (chance(0.3) && r && typeof r === 'object') w.name = chance(0.5) ? r.name : `${pick(NAMES)} + ${r.name}`;
    if (chance(0.2) && r && typeof r === 'object') w.name = `${r.name} + ${pick(NAMES)}`;
    if (chance(0.05)) delete w.d;
    if (chance(0.05)) w.d = pick([5, null, ['2026-12-20'], '']);
    if (chance(0.05)) w.start = pick([null, '2000', 'x', undefined]);
    return w;
  });
  S.dayPlan = {};
  for (let i = 0; i < int(0, 5); i++) S.dayPlan[day(int(-6, 8))] = pick(['rest', rid(int(0, nr)), rid(int(0, nr)), 'ghost', '', 7, null, ['r0']]);
  if (chance(0.3)) { S.dayPlanIds = {}; for (const d of Object.keys(S.dayPlan)) if (chance(0.6)) S.dayPlanIds[d] = chance(0.8) ? [S.dayPlan[d], rid(int(0, nr)), rid(int(0, nr)), 'rest', 3] : pick(['x', [], [rid(0)]]); }
  if (chance(0.5)) { S.week = {}; for (let d = 0; d < 7; d++) if (chance(0.5)) S.week[d] = pick([rid(int(0, nr)), [rid(int(0, nr)), rid(int(0, nr))], [], '', 0, 'ghost', ['ghost', rid(0)], null, { a: 1 }]); }
  if (chance(0.3)) S.weekStart = pick([0, 1, 6, 2, '0', -0, null]);
  if (chance(0.4)) S.rotation = chance(0.7) ? { id: pick(['rot', 'rot', 'rot2']), sequence: [rid(0), 'rest', rid(1), rid(0), 4, rid(int(0, nr))].slice(int(0, 2)) } : pick([{ id: 'rot2', sequence: [] }, { id: 'rot', sequence: 'x' }, { sequence: ['r0'] }, 'rot', [], null]);
  if (chance(0.4)) S.scheduleMode = pick(['rotation', 'rotation', 'week', 5]);
  if (chance(0.7)) S.reminder = { on: true, tz: pick(ZONES), time: pick(['08:00', '19:30', '20:00', '23:59', '7:00', '', null, '09:15', '18:00', '10:00', 99, ['08:00']]), nudge: true, tone: pick(['friendly', 'guilt', 'drill', 'x', 5, undefined]) };
  else if (chance(0.1)) S.reminder = pick([null, 'x', 5, []]);
  if (chance(0.35)) { S.dayNotes = {}; for (let i = 0; i < int(1, 4); i++) S.dayNotes[day(int(-12, 4))] = pick([{ tag: 'sick' }, { tag: 'travel', text: ' ' }, { text: '  ' }, { text: ' hi ' }, { tag: 'nope' }, { text: 5 }, [], null, 'x', { tag: 'rest', text: '' }, { text: ' ﻿' }]); }
  else if (chance(0.05)) S.dayNotes = pick([[], 'x', 5, null]);
  for (const k of Object.keys(S)) if (S[k] === undefined) delete S[k];
  if (chance(0.03)) S.routines = pick(['abc', 5, {}, 0, '', null]);
  if (chance(0.03)) S.workouts = pick(['abc', 5, {}, 0, '', null, true]);
  if (chance(0.02)) S.dayPlan = pick(['abc', [], ['r0', 'rest'], 5, null]);
  if (chance(0.02)) S.week = pick(['r0r1r2', ['r0'], 5]);
  return { S, day, base };
}

export const ISO_ODD = ['', 'x', '2026-02-30', '2026-02-31', '2026-02-32', '2026-13-01', '2026-00-10', '2026-1-5', '2026-01', '2026', '+002026-01-01', '-000001-01-01', '+275760-09-13', '-271821-04-20', '0001-01-01', '0000-01-01', '9999-12-31', '10000-01-01', '2026-12-31T00:00', ' 2026-12-30', 'undefined', 'null', '2026-12-25\n', '٢٠٢٦-12-25'];
