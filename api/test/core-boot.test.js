/* mg-api --core (HANDOFF-rust-plan.md 12.1, 12.7.10): the server of its own. Node is never started,
   a route it does not answer yet is a 501 that is never proxied, nothing in DATA_DIR is created or
   touched, and a feature the core image lacks is refused at boot, naming the Node image.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { NO_BUILD, IMPLS, bootEnv, boot, seen } from './swap-helpers.mjs';

const tmp = (t, p) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

/* every file under dir with its mtime and size: a changed listing means something was created or touched */
const listing = dir => fs.readdirSync(dir, { recursive: true }).sort().map(f => {
  const s = fs.statSync(path.join(dir, f));
  return `${f} ${s.isDirectory() ? 'dir' : s.size} ${s.mtimeMs}`;
});

const children = pid => {
  const r = process.platform === 'win32'
    ? spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}').ProcessId`], { encoding: 'utf8' })
    : spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' });
  return r.stdout.split(/\s+/).filter(Boolean);
};

/* a request line the fetch API would not send as written */
const raw = (srv, target) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port: srv.port, path: target, method: 'GET', agent: false }, res => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  r.on('error', reject);
  r.end();
});

test('core boots by itself: the boot line, no node child, nothing in DATA_DIR touched', { skip: NO_BUILD }, async t => {
  const dataDir = tmp(t, 'gym-core-');
  fs.writeFileSync(path.join(dataDir, 'db.json'), '{"users":[]}');
  fs.writeFileSync(path.join(dataDir, 'secret'), 'a'.repeat(64));
  // since C2 a boot makes this one when it is missing, so the "nothing touched" check starts with it there
  fs.writeFileSync(path.join(dataDir, 'vapid.json'), JSON.stringify({ publicKey: 'B' + 'A'.repeat(86), privateKey: 'A'.repeat(43) }));
  // a server.js that leaves a mark if anything ever starts it
  const fake = tmp(t, 'gym-core-api-');
  fs.writeFileSync(path.join(fake, 'server.js'), `require('node:fs').writeFileSync(${JSON.stringify(path.join(fake, 'RAN'))}, 'ran');`);
  const before = listing(dataDir);

  const srv = await boot(t, 'core', dataDir, { MG_API_DIR: fake });
  assert.match(srv.log(), /^gym-api on :\d+ \(rpID=localhost, origin=http:\/\/localhost:8080\)\r?\n$/, 'the same boot line as Node, and nothing else');
  assert.deepEqual(children(srv.child.pid), [], 'no child process under mg-api');

  // S1 ported /api/data; GET /api/nudge-check (T1) stands in as a route core does not answer yet
  const data = await seen(srv, '/api/nudge-check');
  assert.equal(data.status, 501);
  assert.equal(data.body, '{"error":"not in the core image yet","code":"core-unported"}');
  assert.equal(data.type, 'application/json');
  assert.equal(data.cache, 'no-store');
  // every verb a route has is 501, and a verb it has not is the same 404 as on Node
  assert.equal((await seen(srv, '/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 501);
  assert.equal((await seen(srv, '/api/me')).status, 501);
  assert.equal((await seen(srv, '/api/data/rev', { method: 'HEAD' })).status, 404);
  assert.equal((await seen(srv, '/api/data', { method: 'OPTIONS' })).status, 204, 'A1: preflights are answered');
  assert.equal((await seen(srv, '/api/media/' + 'a'.repeat(64))).status, 501);
  const origin = await seen(srv, '/api/data', { headers: { Origin: 'https://app.example' } });
  assert.deepEqual([origin.acao, origin.vary], ['https://app.example', 'Origin']);

  const nope = await seen(srv, '/api/nope');
  assert.equal(nope.status, 404);
  assert.equal(nope.body, '{"error":"not found"}');
  // The path routed on has to be the path that was sent (dot segments, encoded dots, a backslash).
  // A request line hyper itself cannot parse never gets this far: it answers its own empty 400 (or 431
  // for a head that is too large), exactly as in P1 mode.
  for (const target of ['//x', '/api/%2e%2e/data', '/api/data/../health', '/a/../api/data', '/api/media/..\\data']) {
    const r = await raw(srv, target);
    assert.deepEqual([target, r.status, r.body], [target, 400, '{"error":"bad request"}']);
  }

  assert.ok(!/proxying/.test(srv.log()), srv.log());
  assert.deepEqual(listing(dataDir), before, 'DATA_DIR is exactly as it was: no file created, none touched');
  assert.ok(!fs.existsSync(path.join(fake, 'RAN')), 'server.js was never started');
  assert.deepEqual(children(srv.child.pid), []);
});

test('MG_CORE other than empty, 0 or 1 is refused; 0 and empty leave P1 mode', { skip: NO_BUILD }, async t => {
  const [cmd, args] = IMPLS.rust;
  for (const v of ['2', 'true', 'yes', ' 1']) {
    const r = spawnSync(cmd, args, { env: bootEnv(tmp(t, 'gym-core-mgcore-'), { MG_CORE: v }), encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1, v + r.stdout + r.stderr);
    assert.match(r.stderr, /MG_CORE must be empty, 0 or 1/);
    assert.equal(r.stdout, '');
  }
  for (const v of ['', '0']) {
    const srv = await boot(t, 'rust', tmp(t, 'gym-core-mgcore0-'), { MG_CORE: v });
    assert.equal((await seen(srv, '/api/health')).status, 200, 'still P1: Node answers');
  }
});

test('MG_TEST_COMMIT_DELAY_MS is capped at a second and announces itself', { skip: NO_BUILD }, async t => {
  const srv = await boot(t, 'core', tmp(t, 'gym-core-delay-'), { MG_TEST_COMMIT_DELAY_MS: '999999' });
  assert.match(srv.log(), /MG_TEST_COMMIT_DELAY_MS=1000: every state write waits/);
  const quiet = await boot(t, 'core', tmp(t, 'gym-core-nodelay-'));
  assert.ok(!/COMMIT_DELAY/.test(quiet.log()));
});

// SIGTERM is a hard kill on Windows, so the graceful stop is checked on Linux and macOS (CI)
test('SIGTERM stops core cleanly: an idle keep-alive connection does not hold it, exit 0', { skip: NO_BUILD || (process.platform === 'win32' && 'no SIGTERM on Windows') }, async t => {
  const srv = await boot(t, 'core', tmp(t, 'gym-core-term-'));
  const agent = new http.Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: srv.port, path: '/api/nope', agent }, res => { res.resume(); res.on('end', resolve); }).on('error', reject));
  const exited = new Promise(r => srv.child.once('exit', (code, signal) => r({ code, signal })));
  const t0 = Date.now();
  srv.child.kill('SIGTERM');
  assert.deepEqual(await exited, { code: 0, signal: null });
  assert.ok(Date.now() - t0 < 4000, 'did not wait out the grace period for an idle socket');
  assert.match(srv.log(), /gym-api stopped/);
});

test('MG_CORE=1 does the same as --core', { skip: NO_BUILD }, async t => {
  const dataDir = tmp(t, 'gym-core-env-');
  const [cmd, args] = IMPLS.rust;
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: bootEnv(dataDir, { MG_CORE: '1' }) });
  t.after(() => child.kill('SIGKILL'));
  let log = '';
  child.stdout.on('data', d => log += d);
  await new Promise((resolve, reject) => { child.stdout.on('data', () => /gym-api on/.test(log) && resolve()); child.once('exit', reject); });
  const port = +/:(\d+) /.exec(log)[1];
  const r = await seen({ base: `http://127.0.0.1:${port}` }, '/api/nudge-check');
  assert.equal(r.status, 501);
  assert.deepEqual(fs.readdirSync(dataDir).sort(), ['secret', 'vapid.json'], 'the boot files, and no db.json: a boot with nothing to migrate saves nothing');
});

/* the features the core image does not have: each makes the boot fail, naming the Node image */
const REFUSED = [
  ['TRAINERS', { TRAINERS: '1' }],
  ['LIBRARY', { LIBRARY: 'on' }],
  ['INTEGRATIONS', { INTEGRATIONS: 'webhook' }],
  ['OIDC_ISSUER', { OIDC_ISSUER: 'https://idp.example', OIDC_CLIENT_ID: 'x' }],
  ['OIDC_CLIENT_ID', { OIDC_CLIENT_ID: 'x' }],
  ['ADMIN_DATA_VIEW', { ADMIN_DATA_VIEW: 'yes' }]
];
for (const [name, env] of REFUSED) {
  test(`core refuses to boot with ${name} set`, { skip: NO_BUILD }, async t => {
    const dataDir = tmp(t, 'gym-core-refuse-');
    const [cmd, args] = IMPLS.core;
    const r = spawnSync(cmd, args, { env: bootEnv(dataDir, env), encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /ghcr\.io\/alecspw\/moderngym-api/);
    assert.match(r.stderr, new RegExp(name));
    assert.equal(r.stdout, '', 'no boot line');
    assert.deepEqual(fs.readdirSync(dataDir), []);
  });
}

test('the settings that are off do not refuse the boot', { skip: NO_BUILD }, async t => {
  const dataDir = tmp(t, 'gym-core-off-');
  // the same values server.js reads as off
  const srv = await boot(t, 'core', dataDir, { TRAINERS: '0', LIBRARY: 'off', INTEGRATIONS: ' , ', ADMIN_DATA_VIEW: 'no', OIDC_ISSUER: '', SHARING: 'off' });
  assert.equal((await seen(srv, '/api/nudge-check')).status, 501);
  const sharingOff = await boot(t, 'core', dataDir, { LIBRARY: 'on', SHARING: 'off' });
  assert.equal((await seen(sharingOff, '/api/nudge-check')).status, 501);
});

test('P1 mode is untouched: the same binary without --core still fronts Node', { skip: NO_BUILD }, async t => {
  const dataDir = tmp(t, 'gym-core-p1-');
  const srv = await boot(t, 'rust', dataDir);
  assert.equal((await seen(srv, '/api/health')).status, 200);
  assert.equal((await seen(srv, '/api/nope')).body, '{"error":"not found"}');
  assert.equal(children(srv.child.pid).length >= 1, true, 'P1 has its Node child');
});
