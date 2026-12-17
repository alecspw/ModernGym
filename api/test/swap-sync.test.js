/* The sync routes of the core server (HANDOFF-rust-plan.md 12.4 S1), against Node:
   - twin: the same GET/PUT /api/data and /api/data/rev requests to Node and `--core` on copies of
     one DATA_DIR answer the same bytes (write ids masked) and leave the same state files and db.json
     (`lastPull` masked). Covers 401s, every 400, gzip, 415, stale baseRev and baseWid 409s, forClient
     (`_unstamped`/`_prior` never sent), `records`, an unstamped push and a profile with no state yet.
   - swap (.gc.json, 12.2): Node uploads a photo and drops its reference (mark set); core writes a
     state that references it again (mark gone); back on Node the sweep keeps the file. The control
     run, where core does not reference it, shows the sweep would delete it. Always ends on Node.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { API, NO_BUILD, ORIGIN, boot } from './swap-helpers.mjs';
import * as M from './media-samples.mjs';

const SEED = path.join(API, 'rust/tools/seed-data');
const ALICE = 'seedalice00000000', BOB = 'seedbob0000000000';
const CA = 'gymsid=seedalice00000000:4102444800000:0:c.-2Bdb9qeNgqXnhcQph4k9GKO8B6uahtX91esEFCK67A';
const CB = 'gymsid=seedbob0000000000:4102444800000:0:c.YK-mE6ddmXzQ38-5zZzW2kCboXYNAOftu7D0HzXrlnM';

const seed = t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-swapsync-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.cpSync(SEED, d, { recursive: true });
  return d;
};
const WID = /"[0-9a-f]{16}"/g;
const stateFile = (d, uid) => path.join(d, `state-${uid}.json`);
const readState = (d, uid) => fs.existsSync(stateFile(d, uid)) ? fs.readFileSync(stateFile(d, uid), 'utf8').replace(WID, '"WID"') : null;
const readDb = d => JSON.stringify(JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8')), (k, v) => k === 'lastPull' ? (typeof v === 'number' ? 'T' : v) : v);

async function call(srv, method, p, { body, raw, cookie, headers = {} } = {}) {
  const r = await fetch(srv.base + p, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), Origin: ORIGIN, ...(cookie && { Cookie: cookie }), ...headers },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
  });
  const text = Buffer.from(await r.arrayBuffer()).toString('utf8');
  return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), acao: r.headers.get('access-control-allow-origin'), vary: r.headers.get('vary'), body: text.replace(WID, '"WID"') };
}

const workout = id => ({ id, d: '2026-08-01', name: 'Push', start: 1, end: 2, vol: 1, prs: [], entries: [] });
/* a body whose `x` is nested n arrays deep, as text (JSON.stringify of it would overflow here) */
const deepBody = n => `{"state":{"unit":"kg","x":${'['.repeat(n)}1${']'.repeat(n)}},"stamped":true}`;

test('twin: GET, PUT, /rev, 409 and 400 bodies are byte for byte Node\'s', { skip: NO_BUILD }, async t => {
  const da = seed(t), db = seed(t);
  // a stored document with the server's own notes: forClient must leave them out of every answer
  for (const d of [da, db]) {
    const S = JSON.parse(fs.readFileSync(stateFile(d, ALICE), 'utf8'));
    Object.assign(S, { _unstamped: { fp: 'x', at: 1 }, _prior: { unit: 'lb' }, resetAt: 50, resetIds: { workouts: ['old'] } });
    fs.writeFileSync(stateFile(d, ALICE), JSON.stringify(S));
  }
  const node = await boot(t, 'node', da), core = await boot(t, 'core', db);
  const gz = zlib.gzipSync(JSON.stringify({ state: { unit: 'kg', workouts: [workout('gz')] }, baseRev: 4, stamped: true }));
  const steps = [
    ['GET', '/api/data/rev', {}],
    ['GET', '/api/data', {}],
    ['PUT', '/api/data', { body: { state: { unit: 'kg' } } }],
    ['GET', '/api/data', { cookie: CA }],
    ['GET', '/api/data/rev', { cookie: CA }],
    ['GET', '/api/data', { cookie: CB }],
    ['GET', '/api/data/rev', { cookie: CB }],
    ['PUT', '/api/data', { cookie: CA, body: { state: {} } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: { _rev: 5, _ts: 1 } } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: 'x' } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: null } }],
    ['PUT', '/api/data', { cookie: CA, body: {} }],
    ['PUT', '/api/data', { cookie: CA }],
    ['PUT', '/api/data', { cookie: CA, body: { state: [1] } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: { workouts: {} } } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: { routines: 5 } } }],
    ['PUT', '/api/data', { cookie: CA, raw: '{"state":', headers: { 'Content-Type': 'application/json' } }],
    ['PUT', '/api/data', { cookie: CA, raw: '{"state":{"a":1}}', headers: { 'Content-Type': 'text/plain' } }],
    ['PUT', '/api/data', { cookie: CA, raw: '{"state":{"a":1}}', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'br' } }],
    // stale revision, then the right revision with a stale write id: both 409 with the stored document
    ['PUT', '/api/data', { cookie: CA, body: { state: { unit: 'kg', workouts: [workout('s')] }, baseRev: 1, stamped: true } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: { unit: 'kg', workouts: [workout('s')] }, baseRev: 3, baseWid: 'ffffffffffffffff', stamped: true } }],
    ['PUT', '/api/data', { cookie: CA, body: { state: { unit: 'kg', workouts: [workout('s')] }, baseRev: '3', stamped: true } }],
    // a win: entries that are not objects are dropped, the older resetAt is put back, active is dropped
    ['PUT', '/api/data', { cookie: CA, body: { state: { _ts: 7, unit: 'kg', active: { x: 1 }, resetAt: 10, workouts: [workout('w1'), null, 3, workout('w9')], routines: [[1], { id: 'r' }] }, baseRev: 3, baseWid: '0123456789abcdef', stamped: true } }],
    ['GET', '/api/data/rev', { cookie: CA }],
    // gzip, over the revision the last write gave
    ['PUT', '/api/data', { cookie: CA, raw: gz, headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' } }],
    ['PUT', '/api/data', { cookie: CA, raw: Buffer.from('not gzip'), headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' } }],
    // no baseRev: a replace, as an older client or a backup import does
    ['PUT', '/api/data', { cookie: CA, body: { state: { unit: 'lb', workouts: [workout('w1')] }, stamped: true } }],
    // an unstamped push over the revision it read (an older app): the answer only, its stamps are "now"
    ['PUT', '/api/data', { cookie: CA, body: { state: { unit: 'lb', workouts: [workout('w1'), workout('w2')] }, baseRev: 6 } }],
    ['GET', '/api/data/rev', { cookie: CA }],
    // the first write of a profile with no document yet
    ['PUT', '/api/data', { cookie: CB, body: { state: { unit: 'kg', workouts: [workout('b1')] }, baseRev: 0, baseWid: 'abc', stamped: true } }],
    ['GET', '/api/data', { cookie: CB }],
    ['PUT', '/api/data', { cookie: CB, body: { state: { unit: 'kg', workouts: [workout('b1')] }, baseRev: 0, stamped: true } }]
  ];
  for (const [method, p, opts] of steps) {
    const a = await call(node, method, p, opts), b = await call(core, method, p, opts);
    assert.deepEqual(b, a, `${method} ${p} ${JSON.stringify(opts.body ?? opts.raw?.toString?.() ?? '').slice(0, 120)}`);
  }
  // the stamped writes leave the same files (the unstamped one is compared by its answer only)
  const bobA = readState(da, BOB), bobB = readState(db, BOB);
  assert.ok(bobA && bobA.includes('"b1"'));
  assert.equal(bobB, bobA);
  assert.equal(readDb(db), readDb(da));
  assert.match(readDb(da), /"lastPull":"T"/);
});

test('twin: a stamped write leaves the same state file, byte for byte', { skip: NO_BUILD }, async t => {
  const da = seed(t), db = seed(t);
  const node = await boot(t, 'node', da), core = await boot(t, 'core', db);
  const body = { state: { _ts: 9, unit: 'kg', week: { 1: 'r1' }, workouts: [workout('w1'), workout('w2')], routines: [], deleted: { workouts: { gone: 5 } }, edited: { unit: 4 } }, baseRev: 3, baseWid: '0123456789abcdef', stamped: true };
  const a = await call(node, 'PUT', '/api/data', { cookie: CA, body }), b = await call(core, 'PUT', '/api/data', { cookie: CA, body });
  assert.equal(a.status, 200);
  assert.deepEqual(b, a);
  assert.equal(readState(db, ALICE), readState(da, ALICE));
});

test('a body nested deeper than 4096 is refused as an invalid state, and nothing is written', { skip: NO_BUILD }, async t => {
  const da = seed(t), db = seed(t);
  const node = await boot(t, 'node', da), core = await boot(t, 'core', db);
  const before = readState(db, ALICE);
  const opts = n => ({ cookie: CA, raw: deepBody(n), headers: { 'Content-Type': 'application/json' } });
  // core's own rule (plan 9a): any body deeper than 4096 levels (root object, state, 4095 arrays = 4097)
  for (const n of [4095, 20000]) {
    const b = await call(core, 'PUT', '/api/data', opts(n));
    assert.deepEqual([b.status, b.body], [400, '{"error":"invalid state"}'], `depth ${n + 2}`);
    assert.equal(readState(db, ALICE), before, `nothing written at depth ${n + 2}`);
  }
  // Node has no cap: whether it refuses depends on its stack. On Windows its stampPut/stringify run
  // out of stack at 20,002 levels and it answers the same 400; on Linux (8 MiB stack) it stores the
  // document with a 200. The divergence is the one kept on purpose in plan 9a. Where Node refuses,
  // the answers must be byte for byte the same, and neither side writes anything.
  const a = await call(node, 'PUT', '/api/data', opts(20000)), b = await call(core, 'PUT', '/api/data', opts(20000));
  if (a.status === 400) {
    assert.deepEqual(b, a);
    assert.equal(readState(da, ALICE), before, 'Node wrote nothing either');
  } else {
    assert.equal(a.status, 200, `Node's other defined answer: ${a.body}`);
  }
});

/* the .gc.json trap: a mark Node set must go when core writes a state that references the file again */
async function gcRun(t, coreRefs) {
  const d = seed(t);
  const bytes = M.jpeg(), hash = M.sha(bytes);
  const gc = path.join(d, 'uploads', ALICE, '.gc.json');
  const marks = () => fs.existsSync(gc) ? JSON.parse(fs.readFileSync(gc, 'utf8')) : {};
  const photo = { hash, mime: 'image/jpeg', w: 1, h: 1 };
  const put = (srv, state) => call(srv, 'PUT', '/api/data', { cookie: CA, body: { state: { unit: 'kg', ...state }, stamped: true } });

  let node = await boot(t, 'node', d);
  const up = await fetch(`${node.base}/api/media/${hash}`, { method: 'PUT', headers: { Cookie: CA, Origin: ORIGIN, 'Content-Type': 'image/jpeg' }, body: bytes });
  assert.equal(up.status, 201);
  assert.equal((await put(node, { avatar: { m: photo } })).status, 200);
  assert.equal((await put(node, { avatar: null })).status, 200);
  assert.ok(hash in marks(), 'Node marked the file it no longer references');
  await node.stop();

  const core = await boot(t, 'core', d);
  assert.equal((await put(core, coreRefs ? { avatar: { m: photo } } : { avatar: null, unit: 'lb' })).status, 200);
  assert.equal(hash in marks(), !coreRefs, coreRefs ? 'core dropped the mark' : 'core kept the mark');
  await core.stop();

  node = await boot(t, 'node', d);
  const sw = await call(node, 'POST', '/api/media/sweep', { cookie: CA, body: {} });
  assert.equal(sw.status, 200);
  const file = path.join(d, 'uploads', ALICE, `${hash}.jpg`);
  return { removed: JSON.parse(sw.body).removed, kept: fs.existsSync(file) };
}

test('swap: Node marks a photo, core references it again, Node\'s sweep keeps it', { skip: NO_BUILD }, async t => {
  assert.deepEqual(await gcRun(t, true), { removed: 0, kept: true });
});

test('swap control: when core does not reference it, Node\'s sweep removes it', { skip: NO_BUILD }, async t => {
  assert.deepEqual(await gcRun(t, false), { removed: 1, kept: false });
});

test('swap: a new mark core sets is one Node reads (hash -> epoch ms)', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  const bytes = M.png(), hash = crypto.createHash('sha256').update(bytes).digest('hex');
  let node = await boot(t, 'node', d);
  assert.equal((await fetch(`${node.base}/api/media/${hash}`, { method: 'PUT', headers: { Cookie: CA, Origin: ORIGIN, 'Content-Type': 'image/png' }, body: bytes })).status, 201);
  await node.stop();
  fs.rmSync(path.join(d, 'uploads', ALICE, '.gc.json'), { force: true });
  const core = await boot(t, 'core', d);
  const before = Date.now();
  assert.equal((await call(core, 'PUT', '/api/data', { cookie: CA, body: { state: { unit: 'kg' }, stamped: true } })).status, 200);
  const marks = JSON.parse(fs.readFileSync(path.join(d, 'uploads', ALICE, '.gc.json'), 'utf8'));
  assert.deepEqual(Object.keys(marks), [hash]);
  assert.ok(Number.isInteger(marks[hash]) && marks[hash] >= before - 5 && marks[hash] <= Date.now());
  await core.stop();
  node = await boot(t, 'node', d);
  assert.equal((await call(node, 'GET', '/api/data', { cookie: CA })).status, 200);
});
