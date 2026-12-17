/* The db store of the core server (HANDOFF-rust-plan.md 12.4 C2), against Node: the boot save writes
   the same db.json and db.json.bak bytes, a db.json made by one impl is read by the other (ending on
   Node), an unreadable db.json is refused the same way, and the boot files and the audit log match.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NO_BUILD, IMPLS, bootEnv, API, boot, seen } from './swap-helpers.mjs';
import { assertMode, cannotDenyWrites } from './helpers.mjs';

const SECRET = 'a'.repeat(64);
const tmp = (t, p = 'gym-swapdb-') => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const read = (d, f) => fs.readFileSync(path.join(d, f));
/* real VAPID keys, so neither impl makes (random) ones */
const VAPID = JSON.stringify({ publicKey: 'B' + 'A'.repeat(86), privateKey: 'A'.repeat(43) });

/* a db.json with one oversized subscription (the boot save), fields out of the usual order, a missing
   `invites`, and what only Node knows about */
const DB = {
  extra: { keep: [1, 2.5, '\ud83d'], deep: { a: null } },
  users: [{ id: 'u_a', name: 'Anna', sv: 2 }, { id: 'u_b', name: 'Bruno', disabled: true }],
  subs: [
    { endpoint: 'https://push.example/ok', keys: { p256dh: 'a', auth: 'b' }, uid: 'u_a' },
    { endpoint: 'https://push.example/' + 'x'.repeat(2100), keys: { p256dh: 'a', auth: 'b' }, uid: 'u_a' },
    { endpoint: 'https://push.example/k', keys: { p256dh: 'k'.repeat(300), auth: 'b' }, uid: 'u_b' }
  ],
  creds: []
};
function seed(t, db = DB, extra = {}) {
  const d = tmp(t);
  fs.writeFileSync(path.join(d, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'vapid.json'), VAPID, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'db.json'), typeof db === 'string' ? db : JSON.stringify(db));
  for (const [f, c] of Object.entries(extra)) fs.writeFileSync(path.join(d, f), c);
  return d;
}

test('the boot save of the same db.json gives byte-identical db.json and db.json.bak', { skip: NO_BUILD }, async t => {
  const a = seed(t), b = seed(t);
  await boot(t, 'node', a);
  await boot(t, 'core', b);
  const want = read(a, 'db.json');
  assert.ok(want.length > 100);
  assert.deepEqual(read(b, 'db.json'), want, 'db.json');
  assert.deepEqual(read(b, 'db.json.bak'), read(a, 'db.json.bak'), 'db.json.bak');
  assert.deepEqual(read(b, 'db.json.bak'), want);
  assert.equal(JSON.parse(want).subs.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(want)).slice(-3), ['creds', 'invites', 'deviceLinks'], 'the defaults land after the fields Node knows');
  assertMode(t, path.join(b, 'db.json'), 0o600);
  assertMode(t, path.join(b, 'db.json.bak'), 0o600);
});

test('without an oversized row nothing is saved at boot, on either impl', { skip: NO_BUILD }, async t => {
  const db = JSON.stringify({ users: [{ id: 'u_a', name: 'A' }], subs: [], creds: [], invites: [] });
  const a = seed(t, db), b = seed(t, db);
  await boot(t, 'node', a);
  await boot(t, 'core', b);
  assert.equal(read(a, 'db.json').toString(), db);
  assert.equal(read(b, 'db.json').toString(), db);
  assert.equal(fs.existsSync(path.join(a, 'db.json.bak')), fs.existsSync(path.join(b, 'db.json.bak')));
});

test('GET /api/health is the same bytes on both', { skip: NO_BUILD }, async t => {
  const a = seed(t), b = seed(t);
  const node = await boot(t, 'node', a), core = await boot(t, 'core', b);
  for (const init of [{}, { headers: { Origin: 'http://localhost:8080' } }]) {
    const n = await seen(node, '/api/health', init), c = await seen(core, '/api/health', init);
    assert.equal(n.status, 200);
    assert.deepEqual(c, n);
  }
  assert.equal((await seen(core, '/api/health')).body, '{"ok":true,"users":2,"writable":true}');
  assert.deepEqual(fs.readdirSync(b).filter(f => f.startsWith('.health-')), [], 'the probe leaves nothing behind');
});

test('swap: Node db -> core boots it -> Node boots it, and what core wrote survives Node', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  let n = await boot(t, 'node', d);
  assert.equal(JSON.parse((await seen(n, '/api/health')).body).users, 2);
  await n.stop();
  const c = await boot(t, 'core', d);
  assert.equal(JSON.parse((await seen(c, '/api/health')).body).users, 2);
  await c.stop();
  const made = read(d, 'db.json').toString();
  assert.equal(JSON.stringify(JSON.parse(made), null, 2), made, 'Node would save these very bytes');
  n = await boot(t, 'node', d);
  assert.equal(JSON.parse((await seen(n, '/api/health')).body).users, 2);
  assert.equal(read(d, 'db.json').toString(), made, 'Node booting on it changes nothing');
});

for (const impl of ['node', 'core']) {
  test(`${impl}: db.json cut short with no copy is refused, kept, and set aside`, { skip: NO_BUILD }, async t => {
    const cut = '{"users":[{"id":"u_a"';
    const d = seed(t, cut);
    const [cmd, args] = IMPLS[impl];
    const r = spawnSync(cmd, args, { cwd: API, env: bootEnv(d), encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr + r.stdout, /Refusing to start/);
    assert.equal(read(d, 'db.json').toString(), cut);
    const aside = fs.readdirSync(d).filter(f => f.startsWith('db.json.unreadable-'));
    assert.equal(aside.length, 1);
    assert.equal(read(d, aside[0]).toString(), cut);
  });

  test(`${impl}: db.json cut short after a save uses the copy of the last save`, { skip: NO_BUILD }, async t => {
    const d = seed(t, DB, { 'db.json.bak': JSON.stringify({ users: [{ id: 'u_x' }, { id: 'u_y' }, { id: 'u_z' }], subs: [], creds: [], invites: [], deviceLinks: [] }) });
    fs.writeFileSync(path.join(d, 'db.json'), '');
    const srv = await boot(t, impl, d);
    assert.match(srv.log(), /db\.json: using db\.json\.bak/);
    assert.equal(JSON.parse((await seen(srv, '/api/health')).body).users, 3);
  });

  test(`${impl}: an empty secret refuses the boot and is not replaced`, { skip: NO_BUILD }, async t => {
    const d = seed(t);
    fs.writeFileSync(path.join(d, 'secret'), ' \n');
    const [cmd, args] = IMPLS[impl];
    const r = spawnSync(cmd, args, { cwd: API, env: bootEnv(d), encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr + r.stdout, /secret is empty: restore it or delete it/);
    assert.equal(read(d, 'secret').toString(), ' \n');
  });

  // The damaged file may be all there is: no copy kept aside, no boot from the .bak.
  test(`${impl}: an unreadable db.json whose copy cannot be kept aside refuses the boot`, { skip: NO_BUILD || cannotDenyWrites }, async t => {
    const d = seed(t, '{"users":[', { 'db.json.bak': JSON.stringify({ users: [{ id: 'u_x' }], subs: [], creds: [], invites: [] }) });
    fs.chmodSync(d, 0o500);
    const [cmd, args] = IMPLS[impl];
    let r;
    // restored here, not in t.after: the temp dir's own cleanup hook is registered first and would run first
    try { r = spawnSync(cmd, args, { cwd: API, env: bootEnv(d), encoding: 'utf8', timeout: 20000 }); } finally { fs.chmodSync(d, 0o700); }
    assert.equal(r.status, 1);
    assert.match(r.stderr + r.stdout, /could not be kept aside/);
    assert.doesNotMatch(r.stderr + r.stdout, /using db\.json\.bak/);
  });

  test(`${impl}: audit.log is made 0600`, { skip: NO_BUILD }, async t => {
    const d = seed(t, DB, { 'audit.log': '' });
    fs.chmodSync(path.join(d, 'audit.log'), 0o644);
    await boot(t, impl, d);
    assertMode(t, path.join(d, 'audit.log'), 0o600);
  });
}

test('the boot files: a secret and a vapid.json made when missing, 0600, and left alone when there', { skip: NO_BUILD }, async t => {
  const d = tmp(t);
  fs.writeFileSync(path.join(d, 'db.json'), '{"users":[]}');
  const c = await boot(t, 'core', d);
  assert.match(read(d, 'secret').toString(), /^[0-9a-f]{64}$/);
  const v = JSON.parse(read(d, 'vapid.json'));
  assert.deepEqual(Object.keys(v), ['publicKey', 'privateKey']);
  assert.equal(Buffer.from(v.publicKey, 'base64url').length, 65);
  assert.equal(Buffer.from(v.privateKey, 'base64url').length, 32);
  assert.equal(Buffer.from(v.publicKey, 'base64url')[0], 4, 'an uncompressed point');
  assertMode(t, path.join(d, 'secret'), 0o600);
  assertMode(t, path.join(d, 'vapid.json'), 0o600);
  const [s, vj] = [read(d, 'secret'), read(d, 'vapid.json')];
  await c.stop();
  await boot(t, 'core', d);
  assert.deepEqual([read(d, 'secret'), read(d, 'vapid.json')], [s, vj]);
});

test('the audit log is pruned at boot to the same bytes (AUDIT_MAX and AUDIT_DAYS)', { skip: NO_BUILD }, async t => {
  const now = Date.now();
  const row = (id, ts) => JSON.stringify({ id, ts, ev: 'login', ok: true, uid: 'u_a', name: 'Anna' }) + '\n';
  const log = row(1, now - 200 * 86400000) + row(2, now - 1000) + 'torn line\n' + row(3, now - 900) + row(4, now - 800) + JSON.stringify({ ev: 'no id' }) + '\n' + row(5, now - 700);
  const [a, b] = [seed(t, DB, { 'audit.log': log }), seed(t, DB, { 'audit.log': log })];
  const env = { AUDIT_MAX: '3', AUDIT_DAYS: '90' };
  await boot(t, 'node', a, env);
  await boot(t, 'core', b, env);
  assert.equal(read(a, 'audit.log').toString().split('\n').filter(Boolean).length, 3);
  assert.deepEqual(read(b, 'audit.log'), read(a, 'audit.log'));
});
