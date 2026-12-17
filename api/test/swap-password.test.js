/* Password sign-in of the core server (HANDOFF-rust-plan.md 12.4 A2), against Node:
   - twin: the same requests to Node and `--core` on copies of one DATA_DIR answer the same bytes
     (status, body, Set-Cookie shape), and leave the same db.json and audit.log once what is random
     (ids, hashes, times) is masked. Includes the CSRF refusals, the throttles, and every password
     route being a plain 404 while PASSWORD_LOGIN is off.
   - swap: a password set on Node signs in on core and the other way round; a Node cookie works in
     core, and a password change in core kills it on Node. Always ends on Node.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { NO_BUILD, ORIGIN, boot } from './swap-helpers.mjs';
import { hashResetCode } from '../password.js';

const SECRET = 'a'.repeat(64);
const VAPID = JSON.stringify({ publicKey: 'B' + 'A'.repeat(86), privateKey: 'A'.repeat(43) });
const RESET = 'ABCD-EFGH-JKLM';
const seed = (t, users = []) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-swappw-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'vapid.json'), VAPID, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'db.json'), JSON.stringify({ users, subs: [], creds: [], invites: [] }));
  return d;
};
/* a profile with an unused reset code, and one whose hash has older parameters (ln=14), made here */
function oldHash(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw.normalize('NFKC'), salt, 32, { N: 2 ** 14, r: 8, p: 1 });
  return `$scrypt$v=1$ln=14,r=8,p=1$${salt.toString('base64')}$${key.toString('base64')}`;
}
const users = () => [
  { id: 'rita', name: 'Rita', created: '2020-01-01T00:00:00.000Z', pwReset: { h: hashResetCode(RESET), exp: Date.now() + 3600000, by: 'x' } },
  { id: 'olga', name: 'Olga', created: '2020-01-01T00:00:00.000Z', pw: { h: oldHash('an older hash of mine'), set: '2020-01-01T00:00:00.000Z' } }
];

/* status, the headers that matter, the exact body, with what is random in them masked */
async function call(srv, method, p, { body, cookie, headers = {}, ip = '10.1.1.1' } = {}) {
  const r = await fetch(srv.base + p, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), 'X-Forwarded-For': ip, ...(cookie && { Cookie: cookie }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = Buffer.from(await r.arrayBuffer()).toString('utf8');
  const set = r.headers.getSetCookie();
  return {
    status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), retry: r.headers.get('retry-after'),
    acao: r.headers.get('access-control-allow-origin'), vary: r.headers.get('vary'),
    cookies: set.map(c => c.replace(/gymsid=[^;]*/, 'gymsid=X')),
    body: text.replace(/"id":"[A-Za-z0-9_-]{16}"/g, '"id":"ID"').replace(/"token":"[^"]*"/g, '"token":"T"').replace(/"retryAfter":\d+/g, '"retryAfter":N').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'TIME'),
    raw: text, jar: set.map(c => /gymsid=[^;]+/.exec(c)?.[0]).find(Boolean)
  };
}
const shown = r => ({ status: r.status, type: r.type, cache: r.cache, retry: r.retry === null ? null : r.retry.replace(/\d+/, 'N'), acao: r.acao, vary: r.vary, cookies: r.cookies, body: r.body });

/* masks ids, hashes and times, so two runs that did the same things compare equal */
function mask(v) {
  if (Array.isArray(v)) return v.map(mask);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x)]));
  if (typeof v === 'string') {
    if (v.startsWith('$scrypt$')) return v.split('$')[3] ? '$scrypt$' + v.split('$')[3] : v;
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v)) return 'TIME';
    if (/^[A-Za-z0-9_-]{16}$/.test(v)) return 'ID';
  }
  return v;
}
const dbOf = d => mask(JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8')));
const auditOf = d => fs.readFileSync(path.join(d, 'audit.log'), 'utf8').split('\n').filter(Boolean).map(l => {
  const { id, ts, ...rest } = JSON.parse(l);
  return mask(rest);
});

/* run one step on both and compare; `keep` stores each side's cookie */
async function twin(t, mk) {
  const da = seed(t, users()), db = seed(t, users());
  const node = await boot(t, 'node', da, mk), core = await boot(t, 'core', db, mk);
  const jar = { node: {}, core: {} };
  const both = async (label, method, p, o = {}, keep) => {
    const run = async (srv, who) => {
      const cookie = typeof o.cookie === 'string' ? jar[who][o.cookie] : o.cookie;
      const bearer = o.bearer && { Authorization: 'Bearer ' + jar[who][o.bearer].split('=')[1] };
      const body = typeof o.body === 'function' ? o.body(who) : o.body;
      return call(srv, method, p, { ...o, cookie, body, headers: { ...o.headers, ...bearer } });
    };
    const a = await run(node, 'node'), b = await run(core, 'core');
    assert.deepEqual(shown(b), shown(a), label);
    if (keep) { jar.node[keep] = a.jar; jar.core[keep] = b.jar; assert.ok(a.jar && b.jar, label + ': a cookie'); }
    return a;
  };
  return { node, core, da, db, both, jar };
}

const PW = 'correct horse battery', PW2 = 'a second long passphrase', BOB = 'bob has a long passphrase';

test('twin: register, sign in, change, e-mail, reset, remove', { skip: NO_BUILD }, async t => {
  const { both, da, db, jar } = await twin(t);
  const R = '/api/register/password', L = '/api/login/password', A = '/api/account/password', E = '/api/account/email';
  await both('register: nothing', 'POST', R, { body: {} });
  await both('register: no password', 'POST', R, { body: { name: 'Ana' } });
  await both('register: too short', 'POST', R, { body: { name: 'Ana', password: 'short' } });
  await both('register: too common', 'POST', R, { body: { name: 'Ana', password: 'Password123!' } });
  await both('register: its own name', 'POST', R, { body: { name: 'Alexandra', password: 'Alexandra.2024!' } });
  await both('register: bad e-mail', 'POST', R, { body: { name: 'Ana', password: PW, email: 'nope' } });
  await both('register: name is Rita (a reset code holds it)', 'POST', R, { body: { name: 'rita', password: PW } });
  await both('register: Ana', 'POST', R, { body: { name: 'Ana', password: PW, email: 'Ana@Example.com' } }, 'ana');
  await both('register: Ana again, folded', 'POST', R, { body: { name: ' ＡＮＡ ', password: PW2 } });
  await both('register: Bob takes Ana’s address', 'POST', R, { body: { name: 'Bob', password: BOB, email: 'ana@example.com' } });
  await both('register: an address as a name', 'POST', R, { body: { name: 'ana@example.com', password: BOB } });
  await both('register: Bob', 'POST', R, { body: { name: 'Bob', password: BOB } }, 'bob');

  await both('login: nothing', 'POST', L, { body: {} });
  await both('login: wrong', 'POST', L, { body: { name: 'Ana', password: 'wrong password!' } });
  await both('login: unknown', 'POST', L, { body: { name: 'nobody', password: 'x' } });
  await both('login: by name', 'POST', L, { body: { name: 'ana', password: PW } }, 'ana2');
  await both('login: by identifier address', 'POST', L, { body: { identifier: 'ANA@example.com', password: PW } });
  await both('login: by the email field', 'POST', L, { body: { email: 'ana@example.com', password: PW } });
  await both('login: an address in the name field', 'POST', L, { body: { name: 'ana@example.com', password: PW } });
  await both('login: a name in the email field only', 'POST', L, { body: { email: 'ana', password: PW } });
  await both('login: a number as the name', 'POST', L, { body: { name: 5, password: PW } });
  await both('login: older hash params, wrong', 'POST', L, { body: { name: 'Olga', password: 'not it at all' } });
  await both('login: older hash params, right (rehashed)', 'POST', L, { body: { name: 'Olga', password: 'an older hash of mine' } });

  await both('account: no session', 'GET', A);
  await both('account: Ana', 'GET', A, { cookie: 'ana' });
  await both('account: set without a session', 'POST', A, { body: { next: PW2 } });
  await both('account: set, too short', 'POST', A, { cookie: 'ana', body: { next: 'short', current: PW } });
  await both('account: set, no current', 'POST', A, { cookie: 'ana', body: { next: PW2 } });
  await both('account: set, wrong current', 'POST', A, { cookie: 'ana', body: { next: PW2, current: 'nope nope nope' } });
  await both('account: set, a passkey that cannot verify', 'POST', A, { cookie: 'ana', body: { next: PW2, cid: 'x', credential: { id: 'y' } } });
  await both('account: set', 'POST', A, { cookie: 'ana', body: { next: PW2, current: PW } }, 'ana3');
  await both('account: the old cookie is dead', 'GET', A, { cookie: 'ana' });
  await both('account: the old cookie, the other one is dead too', 'GET', A, { cookie: 'ana2' });
  await both('account: the new one', 'GET', A, { cookie: 'ana3' });
  await both('login: the old password', 'POST', L, { body: { name: 'Ana', password: PW } });
  await both('login: the new one', 'POST', L, { body: { name: 'Ana', password: PW2 } }, 'ana4');
  await both('account: Bob on a phone (bearer) changes it', 'POST', A, { bearer: 'bob', body: { next: 'bob has another long one', current: BOB } });
  await both('account: DELETE with nothing else to sign in with', 'DELETE', A, { cookie: 'ana4', body: { current: PW2 } });

  await both('email: no session', 'POST', E, { body: { email: 'x@y.zz' } });
  await both('email: invalid', 'POST', E, { cookie: 'ana4', body: { email: 'x@y' } });
  await both('email: the same one', 'POST', E, { cookie: 'ana4', body: { email: 'ANA@example.com' } });
  await both('email: no proof', 'POST', E, { cookie: 'ana4', body: { email: 'ana2@example.com' } });
  await both('email: wrong proof', 'POST', E, { cookie: 'ana4', body: { email: 'ana2@example.com', current: 'wrong wrong wrong' } });
  await both('email: change', 'POST', E, { cookie: 'ana4', body: { email: 'ana2@example.com', current: PW2 } });
  await both('login: bob (new password)', 'POST', L, { body: { name: 'Bob', password: 'bob has another long one' } }, 'bob2');
  await both('email: Bob wants Ana’s', 'POST', E, { cookie: 'bob2', body: { email: 'ANA2@example.com', current: 'bob has another long one' } });
  await both('email: Bob sets his own', 'POST', E, { cookie: 'bob2', body: { email: 'bob@example.com', current: 'bob has another long one' } });
  await both('account: Bob’s settings', 'GET', A, { cookie: 'bob2' });
  await both('email: remove (empty)', 'POST', E, { cookie: 'bob2', body: { email: '  ', current: 'bob has another long one' } });
  await both('email: remove again', 'DELETE', E, { cookie: 'bob2', body: {} });
  await both('email: remove with no session', 'DELETE', E);
  await both('email: Ana removes (DELETE, wrong proof)', 'DELETE', E, { cookie: 'ana4', body: { current: 'nope nope nope' } });
  await both('email: Ana removes', 'DELETE', E, { cookie: 'ana4', body: { current: PW2 } });

  await both('reset: nothing', 'POST', '/api/login/password-reset', { body: {} });
  await both('reset: wrong code', 'POST', '/api/login/password-reset', { body: { name: 'Rita', code: 'ZZZZ-ZZZZ-ZZZZ', next: PW } });
  await both('reset: right code, weak password', 'POST', '/api/login/password-reset', { body: { name: 'rita', code: RESET.toLowerCase(), next: 'short' } });
  await both('reset: right code', 'POST', '/api/login/password-reset', { body: { identifier: 'Rita', code: RESET, next: 'rita has a long passphrase' } }, 'rita');
  await both('reset: the code is spent', 'POST', '/api/login/password-reset', { body: { name: 'Rita', code: RESET, next: PW } });
  await both('account: Rita', 'GET', A, { cookie: 'rita' });

  assert.deepEqual(dbOf(db), dbOf(da), 'db.json');
  assert.deepEqual(auditOf(db), auditOf(da), 'audit.log');
  assert.ok(auditOf(da).length > 25);
  assert.equal(JSON.parse(fs.readFileSync(path.join(db, 'db.json'), 'utf8')).users.find(u => u.id === 'olga').pw.h.split('$')[3], 'ln=15,r=8,p=1');
  assert.ok(jar.core.ana);
});

test('twin: a hostile page is refused before anything is counted or checked', { skip: NO_BUILD }, async t => {
  const { both, da, db } = await twin(t);
  const evil = { Origin: 'https://evil.example' };
  await both('register', 'POST', '/api/register/password', { body: { name: 'Ana', password: PW }, headers: { Origin: ORIGIN } }, 'ana');
  for (const [m, p, extra] of [
    ['POST', '/api/login/password', { body: { name: 'Ana', password: PW } }],
    ['POST', '/api/register/password', { body: { name: 'Zed', password: PW } }],
    ['POST', '/api/login/password-reset', { body: { name: 'Rita', code: RESET, next: PW } }],
    ['POST', '/api/account/password', { cookie: 'ana', body: { next: PW2, current: PW } }],
    ['DELETE', '/api/account/password', { cookie: 'ana', body: {} }],
    ['POST', '/api/account/email', { cookie: 'ana', body: { email: 'a@b.cc', current: PW } }],
    ['DELETE', '/api/account/email', { cookie: 'ana', body: {} }]
  ]) {
    const r = await both(`${m} ${p}: Origin`, m, p, { ...extra, headers: evil });
    assert.equal(r.status, 403, `${m} ${p}`);
    assert.match(r.raw, /"code":"origin-mismatch"/);
    await both(`${m} ${p}: Sec-Fetch-Site`, m, p, { ...extra, headers: { 'Sec-Fetch-Site': 'cross-site' } });
    await both(`${m} ${p}: a bearer is no way past on a sign-in route, nor an Origin`, m, p, { ...extra, bearer: 'ana', headers: evil });
    await both(`${m} ${p}: a bearer that verifies, no Origin`, m, p, { ...extra, bearer: 'ana' });
  }
  const r = await both('a bearer that does not verify and no cookie is just not signed in', 'POST', '/api/account/email', { body: { email: 'a@b.cc' }, headers: { ...evil, Authorization: 'Bearer junk' } });
  assert.equal(r.status, 401);
  await both('the real origin passes', 'POST', '/api/login/password', { body: { name: 'Ana', password: 'wrong wrong wrong' }, headers: { Origin: ORIGIN } });
  await both('the same site passes', 'POST', '/api/login/password', { body: { name: 'Ana', password: 'wrong wrong wrong' }, headers: { 'Sec-Fetch-Site': 'same-origin' } });
  assert.deepEqual(dbOf(db), dbOf(da));
  assert.deepEqual(auditOf(db), auditOf(da));
});

test('twin: the throttles', { skip: NO_BUILD }, async t => {
  const { both } = await twin(t);
  await both('register: Bob', 'POST', '/api/register/password', { body: { name: 'Bob', password: BOB }, ip: '10.2.0.1' });
  // 5 wrong passwords for one account are free, then it is paused for everyone who tries (6th is answered, the 7th is refused)
  const seq = [];
  for (let i = 1; i <= 8; i++) seq.push((await both(`wrong ${i}`, 'POST', '/api/login/password', { body: { name: 'Bob', password: 'wrong password ' + i }, ip: '10.2.0.' + (10 + i) })).status);
  assert.deepEqual(seq, [401, 401, 401, 401, 401, 401, 429, 429]);
  const locked = await both('the right password while paused', 'POST', '/api/login/password', { body: { name: 'Bob', password: BOB }, ip: '10.2.0.99' });
  assert.equal(locked.status, 429);
  assert.match(locked.raw, /"code":"locked"/);
  assert.ok(+locked.retry >= 58 && +locked.retry <= 60, locked.retry);
  // an unknown name is paused just the same (`id:<fold>`)
  const ghost = [];
  for (let i = 1; i <= 8; i++) ghost.push((await both(`ghost ${i}`, 'POST', '/api/login/password', { body: { name: 'Ghost', password: 'nobody home ' + i }, ip: '10.2.1.' + i })).status);
  assert.deepEqual(ghost, seq.map(() => undefined).map((_, i) => (i < 6 ? 401 : 429)));
  // 20 wrong answers from one address are free; the 21st pauses it, for any name
  const addr = [];
  for (let i = 1; i <= 23; i++) addr.push((await both(`addr ${i}`, 'POST', '/api/login/password', { body: { name: 'who' + i, password: 'nobody home' }, ip: '10.3.0.1' })).status);
  assert.deepEqual(addr, [...Array(21).fill(401), 429, 429]);
  const other = await both('another address is not paused', 'POST', '/api/login/password', { body: { name: 'who', password: 'nobody home' }, ip: '10.3.0.2' });
  assert.equal(other.status, 401);
  // a reset code counts against the address only
  const codes = [];
  for (let i = 1; i <= 23; i++) codes.push((await both(`code ${i}`, 'POST', '/api/login/password-reset', { body: { name: 'Rita', code: 'ZZZZ-ZZZZ-' + String(1000 + i), next: PW }, ip: '10.4.0.1' })).status);
  assert.deepEqual(codes, [...Array(21).fill(400), 429, 429]);
  // the burst: 60 a minute per address, any answer counts
  const burst = [];
  for (let i = 1; i <= 62; i++) burst.push((await both(`burst ${i}`, 'POST', '/api/login/password', { body: {}, ip: '10.5.0.1' })).status);
  assert.deepEqual(burst, [...Array(60).fill(400), 429, 429]);
});

test('twin: while PASSWORD_LOGIN is off every password route is a 404, before the origin check', { skip: NO_BUILD }, async t => {
  const { both } = await twin(t, { PASSWORD_LOGIN: '' });
  for (const [m, p] of [
    ['POST', '/api/login/password'], ['POST', '/api/register/password'], ['GET', '/api/account/password'], ['POST', '/api/account/password'],
    ['DELETE', '/api/account/password'], ['POST', '/api/account/email'], ['DELETE', '/api/account/email'],
    ['POST', '/api/admin/user/password-reset'], ['POST', '/api/login/password-reset']
  ]) {
    for (const headers of [{}, { Origin: 'https://evil.example' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
      const r = await both(`${m} ${p} ${JSON.stringify(headers)}`, m, p, { body: m === 'GET' ? undefined : {}, headers });
      assert.equal(r.status, 404);
      assert.equal(r.raw, '{"error":"not found"}');
    }
  }
});

test('swap: a password and a cookie made on Node work on core, and a change on core ends the Node cookie', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  const phase = async (impl, f) => {
    const srv = await boot(t, impl, d);
    try { return await f(srv); } finally { await srv.stop(); }
  };
  // Node: sign up, with an address
  const nodeCookie = await phase('node', async s => {
    const r = await call(s, 'POST', '/api/register/password', { body: { name: 'Ana', password: PW, email: 'ana@example.com' } });
    assert.equal(r.status, 200);
    return r.jar;
  });
  // core: the Node hash verifies, the Node cookie is a session, the address signs in, then a change
  const coreCookie = await phase('core', async s => {
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: nodeCookie })).status, 200, 'the Node cookie');
    assert.equal((await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: 'wrong wrong wrong' } })).status, 401);
    const login = await call(s, 'POST', '/api/login/password', { body: { identifier: 'ana@example.com', password: PW } });
    assert.equal(login.status, 200, login.raw);
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: login.jar })).status, 200, 'the core cookie');
    const change = await call(s, 'POST', '/api/account/password', { cookie: login.jar, body: { next: PW2, current: PW } });
    assert.equal(change.status, 200);
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: nodeCookie })).status, 401, 'the Node cookie ended on core');
    return change.jar;
  });
  // Node again: the hash core made verifies, the cookie core minted is a session, the Node cookie is dead
  const again = await phase('node', async s => {
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: coreCookie })).status, 200, 'the core cookie on Node');
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: nodeCookie })).status, 401, 'the Node cookie ended on Node');
    assert.equal((await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: PW } })).status, 401);
    const login = await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: PW2 } });
    assert.equal(login.status, 200);
    const set = await call(s, 'POST', '/api/account/password', { cookie: login.jar, body: { next: BOB + ' x', current: PW2 } });
    assert.equal(set.status, 200);
    return set.jar;
  });
  // core: a password changed on Node signs in on core; and so on to the end, on Node
  await phase('core', async s => {
    assert.equal((await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: PW2 } })).status, 401);
    const login = await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: BOB + ' x' } });
    assert.equal(login.status, 200);
    assert.equal((await call(s, 'GET', '/api/account/password', { cookie: again })).status, 200);
  });
  await phase('node', async s => {
    assert.equal((await call(s, 'POST', '/api/login/password', { body: { name: 'Ana', password: BOB + ' x' } })).status, 200);
  });
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8')).users.length, 1);
});

test('SESSION_DAYS=Infinity: core mints 90 days (the documented shortcut) and still reads the cookie Node makes', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  const env = { SESSION_DAYS: 'Infinity' };
  const mint = async impl => {
    const s = await boot(t, impl, d, env);
    const r = await fetch(s.base + '/api/register/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: impl, password: PW + impl }) });
    assert.equal(r.status, 200);
    const c = r.headers.getSetCookie()[0];
    await s.stop();
    return c;
  };
  const fromNode = await mint('node'), fromCore = await mint('core');
  assert.match(fromNode, /Max-Age=Infinity;/, 'what Node says (an exp of Infinity: a cookie nobody can expire)');
  assert.match(fromNode, /^gymsid=[^:]+:Infinity:/);
  assert.match(fromCore, /Max-Age=7776000;/, 'core says 90 days');
  const s = await boot(t, 'core', d, env);
  for (const c of [fromNode, fromCore]) {
    const r = await call(s, 'GET', '/api/account/password', { cookie: /gymsid=[^;]+/.exec(c)[0] });
    assert.equal(r.status, 200, c.slice(0, 30));
  }
});

test('twin: a rehash that lands while a password is being changed does not undo the change', { skip: NO_BUILD }, async t => {
  const { node, core } = await twin(t);
  const payload = `olga:${Date.now() + 86400000}:0:c`;
  const cookie = 'gymsid=' + payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  // Olga's hash has older parameters: every sign-in that succeeds while the change is checking the
  // current password replaces it in place, and that must not look like a changed password
  for (const [who, srv] of [['node', node], ['core', core]]) {
    const logins = [0, 1, 2].map(i => call(srv, 'POST', '/api/login/password', { body: { name: 'Olga', password: 'an older hash of mine' }, ip: '10.6.0.' + (10 + i) }));
    await new Promise(r => setTimeout(r, 30));
    const change = await call(srv, 'POST', '/api/account/password', { cookie, body: { next: 'a much better passphrase', current: 'an older hash of mine' }, ip: '10.6.0.1' });
    assert.equal(change.status, 200, who + ': ' + change.raw);
    for (const r of await Promise.all(logins)) assert.ok([200, 401].includes(r.status), who + ' ' + r.status);
    assert.equal((await call(srv, 'POST', '/api/login/password', { body: { name: 'Olga', password: 'a much better passphrase' }, ip: '10.6.0.2' })).status, 200, who);
  }
});

test('core: a client that hangs up does not cancel the request (Node runs every request to the end)', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  const srv = await boot(t, 'core', d);
  const body = JSON.stringify({ name: 'Ana', password: PW });
  // register hashes the password (about 100 ms) before it writes anything: hang up during that
  const sock = net.connect(srv.port, '127.0.0.1');
  await new Promise(r => sock.once('connect', r));
  sock.write(`POST /api/register/password HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`);
  await new Promise(r => setTimeout(r, 15));
  sock.destroy();
  const dbFile = path.join(d, 'db.json'), auditFile = path.join(d, 'audit.log');
  let ok = false;
  for (let i = 0; i < 100 && !ok; i++) {
    await new Promise(r => setTimeout(r, 50));
    ok = JSON.parse(fs.readFileSync(dbFile, 'utf8')).users.length === 1 && fs.existsSync(auditFile) && /auth\.register\.ok/.test(fs.readFileSync(auditFile, 'utf8'));
  }
  assert.ok(ok, 'the user was saved and the audit line written although nobody was left to answer');
  assert.equal((await call(srv, 'POST', '/api/login/password', { body: { name: 'Ana', password: PW } })).status, 200);
});
