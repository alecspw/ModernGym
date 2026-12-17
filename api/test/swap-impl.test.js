/* The Rust front door and Node share one DATA_DIR (plan section 6): what one wrote, the other
   serves the same. Both orders: Node writes and Rust reads, then Rust (fronting Node) writes and
   Node reads. The routes Rust answers itself (GET /api/data/rev, GET /api/push/public-key) are
   compared byte for byte with what Node says for the same files and the same session cookie.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NO_BUILD, boot, seen, post, put, sessionOf } from './swap-helpers.mjs';

/* the same questions asked of whichever server is up */
async function probe(srv, cookies) {
  const out = {};
  for (const [name, cookie] of Object.entries(cookies)) {
    const h = cookie ? { Cookie: cookie } : {};
    out['rev ' + name] = await seen(srv, '/api/data/rev', { headers: h });
    out['rev origin ' + name] = await seen(srv, '/api/data/rev?x=1', { headers: { ...h, Origin: 'https://app.example' } });
    out['bearer ' + name] = cookie ? await seen(srv, '/api/data/rev', { headers: { Authorization: 'Bearer ' + cookie.split('=')[1] } }) : null;
  }
  out.pushKey = await seen(srv, '/api/push/public-key');
  out.pushKeyOrigin = await seen(srv, '/api/push/public-key', { headers: { Origin: 'https://app.example' } });
  out.head = await seen(srv, '/api/data/rev', { method: 'HEAD' });
  out.post = await seen(srv, '/api/data/rev', { method: 'POST' });
  out.slash = await seen(srv, '/api/data/rev/');
  return out;
}

const STATE = { _ts: 5, unit: 'kg', workouts: [{ id: 'w1', d: '2026-07-20', name: 'Pull 💪', ex: [] }], routines: [], weights: [{ d: '2026-07-20', w: 80.5 }] };

for (const [first, second] of [['node', 'rust'], ['rust', 'node']]) {
  test(`data written under ${first} is served the same under ${second}`, { skip: NO_BUILD }, async t => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-swap-'));
    t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

    const a = await boot(t, first, dataDir);
    const reg = await post(a, '/api/register/password', { name: 'Swap', password: 'correct horse battery staple' });
    assert.equal(reg.status, 200, reg.body);
    const stale = sessionOf(reg);
    const pushed = await put(a, '/api/data', { state: STATE }, stale);
    assert.equal(pushed.status, 200, pushed.body);
    assert.equal((await put(a, '/api/data', { state: { ...STATE, _ts: 6 } }, stale)).status, 200);
    // a session the server has already looked up and cached (past the mirror's racy window, so a
    // cached copy is trusted) must still end the moment logout-all bumps `sv`
    assert.equal((await seen(a, '/api/data/rev', { headers: { Cookie: stale } })).status, 200);
    await new Promise(r => setTimeout(r, 2100));
    assert.equal((await seen(a, '/api/data/rev', { headers: { Cookie: stale } })).status, 200);
    // logout-all bumps `sv` in db.json: the old cookie must stop working in the other server too
    assert.equal((await post(a, '/api/logout/all', {}, stale)).status, 200);
    assert.equal((await seen(a, '/api/data/rev', { headers: { Cookie: stale } })).status, 401);
    const signIn = await post(a, '/api/login/password', { name: 'Swap', password: 'correct horse battery staple' });
    assert.equal(signIn.status, 200, signIn.body);
    const cookies = { anon: '', fresh: sessionOf(signIn), stale, forged: 'gymsid=' + sessionOf(signIn).split('=')[1].replace(/.$/, c => (c === 'A' ? 'B' : 'A')) };

    const written = await probe(a, cookies);
    assert.equal(written['rev fresh'].status, 200);
    assert.match(written['rev fresh'].body, /^\{"rev":2,"wid":"[0-9a-f]{16}"\}$/);
    assert.equal(written['rev stale'].status, 401);
    assert.equal(written['rev anon'].body, '{"error":"not signed in"}');
    assert.equal(written['rev origin fresh'].acao, 'https://app.example');
    assert.ok(!/proxying/.test(a.log()), a.log());
    await a.stop();

    const b = await boot(t, second, dataDir);
    assert.deepEqual(await probe(b, cookies), written);
    assert.ok(!/proxying/.test(b.log()), 'Rust answered by itself, not by falling back to Node: ' + b.log());
    // and the second server's own write is seen by a restart of the first
    const again = await put(b, '/api/data', { state: { ...STATE, _ts: 7 } }, cookies.fresh);
    assert.equal(again.status, 200, again.body);
    const after = await probe(b, cookies);
    assert.match(after['rev fresh'].body, /^\{"rev":3,"wid":"[0-9a-f]{16}"\}$/);
    await b.stop();
    const c = await boot(t, first, dataDir);
    assert.deepEqual(await probe(c, cookies), after);
  });
}
