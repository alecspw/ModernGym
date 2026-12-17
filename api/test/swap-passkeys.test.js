/* Passkeys in the core server (HANDOFF-rust-plan.md 12.4 A3), against Node:
   - twin: the same ceremonies sent to Node and `--core` on copies of one DATA_DIR answer the same bytes
     (status, body, Set-Cookie shape) and leave the same db.json and audit.log once what is random
     (challenges, cids, ids, times) is masked. Registration, sign-in, the step-up proof, Settings →
     Passkeys (add, rename, remove), the failure cases (origin, RP ID, type, challenge reuse and kind,
     UP off, counter, signature, unknown credential, disabled account, invites), CSRF and throttles.
   - swap: a passkey registered on Node signs in on core, one added on core signs in on Node, and
     the counters carry across both ways. Always ends on Node.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NO_BUILD, ORIGIN, boot } from './swap-helpers.mjs';

const SECRET = 'a'.repeat(64);
const VAPID = JSON.stringify({ publicKey: 'B' + 'A'.repeat(86), privateKey: 'A'.repeat(43) });
const b64u = b => Buffer.from(b).toString('base64url');
const sha = b => crypto.createHash('sha256').update(b).digest();
const cborHead = (major, n) => n < 24 ? Buffer.from([(major << 5) | n])
  : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
const cborText = s => Buffer.concat([cborHead(3, Buffer.byteLength(s)), Buffer.from(s)]);
const cborBytes = b => Buffer.concat([cborHead(2, b.length), b]);

/* A software P-256 passkey (as test/soft-passkey.mjs), with the counter, flags, origin, RP ID and
   type chosen per call, so both servers can be handed the same story. */
function softKey() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(jwk.x, 'base64url'),
    Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y, 'base64url')
  ]);
  const raw = crypto.randomBytes(16);
  const id = b64u(raw);
  return {
    id,
    row: (userId, extra = {}) => ({ id, userId, publicKey: cose.toString('base64url'), counter: 0, transports: ['internal'], ...extra }),
    attestation(challenge, { origin = ORIGIN, flags = 0x45, rpId = 'localhost', type = 'webauthn.create', transports = ['internal', 'hybrid'] } = {}) {
      const clientDataJSON = Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
      const authData = Buffer.concat([sha(rpId), Buffer.from([flags]), Buffer.alloc(4), Buffer.alloc(16), Buffer.from([0, raw.length]), raw, cose]);
      const attestationObject = Buffer.concat([Buffer.from([0xa3]), cborText('fmt'), cborText('none'), cborText('attStmt'), Buffer.from([0xa0]), cborText('authData'), cborBytes(authData)]);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports } };
    },
    assertion(challenge, counter, { origin = ORIGIN, flags = 0x05, rpId = 'localhost', type = 'webauthn.get', badSig = false } = {}) {
      const clientDataJSON = Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
      const c = Buffer.alloc(4); c.writeUInt32BE(counter);
      const authData = Buffer.concat([sha(rpId), Buffer.from([flags]), c]);
      const signature = crypto.sign('sha256', Buffer.concat([authData, sha(badSig ? Buffer.from('x') : clientDataJSON)]), privateKey);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(signature), userHandle: null } };
    }
  };
}

const DORA = softKey(), PIA = softKey();
const seed = (t, extra = {}) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-swappk-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'vapid.json'), VAPID, { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'db.json'), JSON.stringify({
    users: [
      { id: 'dora', name: 'Dora', created: '2020-01-01T00:00:00.000Z', disabled: true },
      { id: 'pia', name: 'Pia', created: '2020-01-01T00:00:00.000Z' }
    ],
    subs: [], creds: [DORA.row('dora'), PIA.row('pia', { counter: 5 })], invites: [{ code: 'GOODCODE', created: '2020-01-01T00:00:00.000Z' }], ...extra
  }));
  return d;
};
const cookieFor = (uid, sv = 0) => {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}:c`;
  return 'gymsid=' + payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};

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
    body: text.replace(/"(cid|challenge)":"[A-Za-z0-9_-]+"/g, '"$1":"R"').replace(/"user":\{"id":"[A-Za-z0-9_-]+"/g, '"user":{"id":"U"')
      .replace(/"id":"[A-Za-z0-9_-]{16}"/g, '"id":"ID"').replace(/"retryAfter":\d+/g, '"retryAfter":N').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'TIME').replace(/[A-Za-z0-9_-]{43}/g, 'C'),
    raw: text, json: (() => { try { return JSON.parse(text); } catch { return null; } })(),
    jar: set.map(c => /gymsid=[^;]+/.exec(c)?.[0]).find(Boolean)
  };
}
const shown = r => ({ status: r.status, type: r.type, cache: r.cache, retry: r.retry === null ? null : r.retry.replace(/\d+/, 'N'), acao: r.acao, vary: r.vary, cookies: r.cookies, body: r.body });

function mask(v) {
  if (Array.isArray(v)) return v.map(mask);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x)]));
  if (typeof v === 'string') {
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v)) return 'TIME';
    if (/^[A-Za-z0-9_-]{16}$/.test(v)) return 'ID';
  }
  return v;
}
const dbOf = d => mask(JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8')));
const auditOf = d => {
  const f = path.join(d, 'audit.log');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => { const { id, ts, ...rest } = JSON.parse(l); return mask(rest); }) : [];
};

/* what some steps must answer, so a twin that agrees on the wrong thing still fails */
const WANT = {
  'register verify: no UV is fine (PIN-less keys)': 200, 'register verify: wrong origin': 400, 'register verify: the same passkey again': 409,
  'login verify: Ana, no UV': 200, 'login verify: the counter did not move': 400, 'login verify: a bad signature': 400, 'login verify: Pia with 6': 200,
  'login verify: Pia (stored counter 5) with 5': 400, 'login verify: Dora is disabled': 403, 'login verify: unknown passkey': 404, 'the session works': 200,
  'add: no proof, no password': 403, 'add: a proof that does not verify': 403, 'add: a proof with another profile’s passkey': 403, 'add: a proof whose counter is behind': 403,
  'add: proof (counter 10), options': 200, 'add: proof, options (excludes the passkeys she has), verify with a name': 200,
  'remove: with the other passkey as proof': 200, 'remove: the last one': 409, 'password: set, a passkey proves it': 200,
  'remove the last passkey: the password is another way in': 200, 'add one back, the password proves it': 200,
  'password: remove, confirmed by a passkey': 200, 'e-mail: set, confirmed by a passkey': 200,
  'the invite, lower case': 200, 'the invite is used now': 403, 'a full profile cannot add': 409
};

/* Each step runs on Node, then on core; `f(srv, side)` sends it, `side` keeps what that server handed out. */
async function twin(t, env = {}, extra = {}) {
  const da = seed(t, extra), db = seed(t, extra);
  const node = await boot(t, 'node', da, env), core = await boot(t, 'core', db, env);
  const sides = { node: { srv: node }, core: { srv: core } };
  const step = async (label, f) => {
    const a = await f(node, sides.node), b = await f(core, sides.core);
    assert.deepEqual(shown(b), shown(a), label);
    if (label in WANT) assert.equal(a.status, WANT[label], label + ': ' + a.raw);
    return [a, b];
  };
  return { node, core, da, db, step, sides };
}
const P = (srv, p, body, o = {}) => call(srv, 'POST', p, { body, ...o });
/* options, then a verify built from the challenge they handed out */
const ceremony = (optPath, verifyPath, optBody, cred, o = {}) => async (srv, side) => {
  const opt = await P(srv, optPath, optBody, { cookie: side.cookie, ...o });
  assert.equal(opt.status, 200, opt.raw);
  return P(srv, verifyPath, { cid: opt.json.cid, credential: cred(opt.json.options.challenge), ...(o.extra || {}) }, { cookie: side.cookie, ...o });
};
const login = (key, counter, o) => ceremony('/api/login/options', '/api/login/verify', {}, ch => key.assertion(ch, counter, o));
/* the step-up proof fields for `key` on a fresh login challenge of this server */
const stepUp = async (srv, key, counter, o = {}) => {
  const opt = await P(srv, '/api/login/options', {});
  return { cid: opt.json.cid, credential: key.assertion(opt.json.options.challenge, counter, o) };
};

test('twin: sign up, sign in and every way a ceremony fails', { skip: NO_BUILD }, async t => {
  const { step, da, db, sides } = await twin(t);
  const ANA = softKey(), ANA2 = softKey();
  const R = ['/api/register/options', '/api/register/verify'];
  await step('register options: no name', s => P(s, R[0], {}));
  await step('register options: a number as the name', s => P(s, R[0], { name: 12 }));
  const [opt] = await step('register options', s => P(s, R[0], { name: '  Ana  '.repeat(1) }));
  assert.match(opt.raw, /"rp":\{"name":"ModernGym","id":"localhost"\}/);
  await step('register verify: no cid', s => P(s, R[1], { credential: ANA.attestation('x') }));
  await step('register verify: no credential', ceremony(...R, { name: 'Ana' }, () => undefined));
  await step('register verify: a null credential', ceremony(...R, { name: 'Ana' }, () => null));
  await step('register verify: a string as the credential', ceremony(...R, { name: 'Ana' }, () => 'x'));
  await step('register verify: wrong origin', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch, { origin: 'https://evil.example' })));
  await step('register verify: wrong RP ID', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch, { rpId: 'evil.example' })));
  await step('register verify: wrong type', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch, { type: 'webauthn.get' })));
  await step('register verify: wrong challenge', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch + 'x')));
  await step('register verify: user not present', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch, { flags: 0x44 })));
  await step('register verify: no UV is fine (PIN-less keys)', ceremony(...R, { name: 'Ana' }, ch => ANA.attestation(ch, { flags: 0x41, transports: ['usb', 7, 'x'.repeat(17)] })));
  await step('register verify: a login challenge is the wrong kind', ceremony('/api/login/options', R[1], {}, ch => ANA2.attestation(ch)));
  const [ok] = await step('register verify: Ana', async (s, side) => {
    const o = await P(s, R[0], { name: 'Ana' });
    side.regCid = o.json.cid;
    const r = await P(s, R[1], { cid: o.json.cid, credential: ANA2.attestation(o.json.options.challenge) });
    side.ana = r.jar;
    side.anaId = r.json?.user?.id;
    return r;
  });
  assert.equal(ok.status, 200, ok.raw);
  await step('register verify: the challenge is spent', (s, side) => P(s, R[1], { cid: side.regCid, credential: ANA2.attestation('x') }));
  await step('register verify: the same passkey again', ceremony(...R, { name: 'Ana 2' }, ch => ANA2.attestation(ch)));

  await step('login options', s => P(s, '/api/login/options', {}));
  await step('login verify: no cid', s => P(s, '/api/login/verify', { credential: ANA2.assertion('x', 1) }));
  await step('login verify: a register challenge is the wrong kind', ceremony(R[0], '/api/login/verify', { name: 'Zed' }, ch => ANA2.assertion(ch, 1)));
  await step('login verify: unknown passkey', login(softKey(), 1));
  await step('login verify: no credential', ceremony('/api/login/options', '/api/login/verify', {}, () => undefined));
  await step('login verify: wrong origin', login(ANA2, 1, { origin: 'http://localhost:8080/' }));
  await step('login verify: wrong RP ID', login(ANA2, 1, { rpId: 'localhost.' }));
  await step('login verify: wrong type', login(ANA2, 1, { type: 'webauthn.create' }));
  await step('login verify: user not present', login(ANA2, 1, { flags: 0x04 }));
  await step('login verify: a bad signature', login(ANA2, 1, { badSig: true }));
  await step('login verify: Ana, no UV', login(ANA2, 1, { flags: 0x01 }));
  await step('login verify: the counter did not move', login(ANA2, 1));
  await step('login verify: a counter of 0 after 1', login(ANA2, 0));
  await step('login verify: Ana, counter 7', login(ANA2, 7));
  await step('login verify: Pia (stored counter 5) with 5', login(PIA, 5));
  await step('login verify: Pia with 6', login(PIA, 6));
  await step('login verify: Dora is disabled', login(DORA, 0));
  await step('login verify: Dora, a counter of 0 again is fine (0/0)', login(DORA, 0));
  await step('login verify: a challenge is good once', async s => {
    const o = await P(s, '/api/login/options', {});
    await P(s, '/api/login/verify', { cid: o.json.cid, credential: ANA2.assertion(o.json.options.challenge, 8) });
    return P(s, '/api/login/verify', { cid: o.json.cid, credential: ANA2.assertion(o.json.options.challenge, 9) });
  });
  await step('the session works', (s, side) => call(s, 'GET', '/api/account/passkeys', { cookie: side.ana }));
  assert.deepEqual(dbOf(db), dbOf(da), 'db.json');
  assert.deepEqual(auditOf(db), auditOf(da), 'audit.log');
  assert.ok(auditOf(da).length > 20);
});

test('twin: Settings → Passkeys, the step-up proof, and a password confirmed by a passkey', { skip: NO_BUILD }, async t => {
  const { step, da, db, sides } = await twin(t);
  const A = '/api/account/passkeys';
  for (const s of Object.values(sides)) s.cookie = cookieFor('pia');
  const PIA2 = softKey(), PIA3 = softKey();
  await step('list: no session', s => call(s, 'GET', A));
  await step('list', (s, side) => call(s, 'GET', A, { cookie: side.cookie }));
  await step('add: no session', s => P(s, A + '/options', {}));
  await step('add: no proof, no password', (s, side) => P(s, A + '/options', {}, { cookie: side.cookie }));
  await step('add: a proof that does not verify', async (s, side) => P(s, A + '/options', await stepUp(s, PIA, 6, { badSig: true }), { cookie: side.cookie }));
  await step('add: a proof with another profile’s passkey', async (s, side) => P(s, A + '/options', await stepUp(s, DORA, 1), { cookie: side.cookie }));
  await step('add: a proof on a spent challenge', async (s, side) => {
    const p = await stepUp(s, PIA, 6);
    await P(s, '/api/login/verify', p);
    return P(s, A + '/options', { cid: p.cid, credential: PIA.assertion('x', 7) }, { cookie: side.cookie });
  });
  await step('add: a proof whose counter is behind', async (s, side) => P(s, A + '/options', await stepUp(s, PIA, 3), { cookie: side.cookie }));
  await step('add: proof, then a verify on the wrong challenge kind', async (s, side) => {
    const o = await P(s, '/api/login/options', {});
    return P(s, A + '/verify', { cid: o.json.cid, credential: PIA2.attestation(o.json.options.challenge) }, { cookie: side.cookie });
  });
  await step('add: proof (counter 10), options', async (s, side) => {
    const r = await P(s, A + '/options', await stepUp(s, PIA, 10), { cookie: side.cookie });
    side.add = r.json;
    return r;
  });
  await step('add: verify, wrong origin', (s, side) => P(s, A + '/verify', { cid: side.add.cid, credential: PIA2.attestation(side.add.options.challenge, { origin: 'http://localhost' }) }, { cookie: side.cookie }));
  await step('add: verify on the spent challenge', (s, side) => P(s, A + '/verify', { cid: side.add.cid, credential: PIA2.attestation(side.add.options.challenge) }, { cookie: side.cookie }));
  await step('add: proof, options (excludes the passkeys she has), verify with a name', async (s, side) => {
    const o = await P(s, A + '/options', await stepUp(s, PIA, 11), { cookie: side.cookie });
    assert.ok(o.json.options.excludeCredentials.some(c => c.id === PIA.id));
    return P(s, A + '/verify', { cid: o.json.cid, credential: PIA2.attestation(o.json.options.challenge), name: '  My‮  Phone\u0007 ' }, { cookie: side.cookie });
  });
  await step('add: verify from a session that is not the one that asked', async (s, side) => {
    const o = await P(s, A + '/options', await stepUp(s, PIA2, 1), { cookie: side.cookie });
    return P(s, A + '/verify', { cid: o.json.cid, credential: PIA3.attestation(o.json.options.challenge) }, { cookie: cookieFor('nobody') });
  });
  await step('rename: unknown', (s, side) => P(s, A + '/rename', { id: 'nope', name: 'x' }, { cookie: side.cookie }));
  await step('rename', (s, side) => P(s, A + '/rename', { id: PIA2.id, name: 'Laptop 😀'.repeat(6) }, { cookie: side.cookie }));
  await step('rename to nothing', (s, side) => P(s, A + '/rename', { id: PIA.id, name: ' \t ' }, { cookie: side.cookie }));
  await step('remove: unknown', (s, side) => call(s, 'DELETE', A + '?id=nope', { cookie: side.cookie, body: {} }));
  await step('remove: no proof', (s, side) => call(s, 'DELETE', A + '?id=' + encodeURIComponent(PIA.id), { cookie: side.cookie, body: {} }));
  await step('remove: with the other passkey as proof', async (s, side) => call(s, 'DELETE', A + '?id=' + encodeURIComponent(PIA.id), { cookie: side.cookie, body: await stepUp(s, PIA2, 2) }));
  await step('remove: the last one', async (s, side) => call(s, 'DELETE', A + '?id=' + PIA2.id, { cookie: side.cookie, body: await stepUp(s, PIA2, 3) }));
  // a password set with a passkey as proof, then removing the password confirmed by a passkey
  await step('password: set, a passkey proves it', async (s, side) => {
    const r = await P(s, '/api/account/password', { next: 'pia has a long passphrase', ...(await stepUp(s, PIA2, 4)) }, { cookie: side.cookie });
    side.cookie = r.jar;
    return r;
  });
  await step('list with a password', (s, side) => call(s, 'GET', A, { cookie: side.cookie }));
  await step('remove the last passkey: the password is another way in', async (s, side) => call(s, 'DELETE', A + '?id=' + PIA2.id, { cookie: side.cookie, body: { current: 'pia has a long passphrase' } }));
  await step('add one back, the password proves it', async (s, side) => {
    const o = await P(s, A + '/options', { current: 'pia has a long passphrase' }, { cookie: side.cookie });
    return P(s, A + '/verify', { cid: o.json.cid, credential: PIA3.attestation(o.json.options.challenge) }, { cookie: side.cookie });
  });
  await step('password: remove, confirmed by a passkey', async (s, side) => call(s, 'DELETE', '/api/account/password', { cookie: side.cookie, body: await stepUp(s, PIA3, 1) }));
  await step('password: remove again (none left)', async (s, side) => call(s, 'DELETE', '/api/account/password', { cookie: side.cookie, body: await stepUp(s, PIA3, 2) }));
  await step('e-mail: set, confirmed by a passkey', async (s, side) => P(s, '/api/account/email', { email: 'pia@example.com', ...(await stepUp(s, PIA3, 3)) }, { cookie: side.cookie }));
  assert.deepEqual(dbOf(db), dbOf(da), 'db.json');
  assert.deepEqual(auditOf(db), auditOf(da), 'audit.log');
  const pia = JSON.parse(fs.readFileSync(path.join(db, 'db.json'), 'utf8')).creds.find(c => c.id === PIA3.id);
  assert.equal(pia.counter, 3, 'the step-up counter was saved');
});

test('twin: invites and a full profile', { skip: NO_BUILD }, async t => {
  const full = Array.from({ length: 20 }, () => softKey().row('pia'));
  const { step, da, db, sides } = await twin(t, { INVITE_ONLY: '1' }, { users: [{ id: 'pia', name: 'Pia', created: '2020-01-01T00:00:00.000Z', pw: undefined }], creds: [PIA.row('pia', { counter: 5 }), ...full.slice(1)] });
  const R = ['/api/register/options', '/api/register/verify'];
  const K = softKey();
  await step('no invite', s => P(s, R[0], { name: 'Ana' }));
  await step('a wrong one', s => P(s, R[0], { name: 'Ana', code: 'nope' }));
  await step('the invite, lower case', ceremony(...R, { name: 'Ana', code: ' goodcode ' }, ch => K.attestation(ch)));
  await step('the invite is used now', s => P(s, R[0], { name: 'Bo', code: 'GOODCODE' }));
  for (const s of Object.values(sides)) s.cookie = cookieFor('pia');
  await step('a full profile cannot add', async (s, side) => P(s, '/api/account/passkeys/options', await stepUp(s, PIA, 6), { cookie: side.cookie }));
  assert.deepEqual(dbOf(db), dbOf(da), 'db.json');
  assert.deepEqual(auditOf(db), auditOf(da), 'audit.log');
});

test('twin: a hostile page is refused, the throttles and the anonymous failure log cap', { skip: NO_BUILD }, async t => {
  const { step, da, db, sides } = await twin(t);
  for (const s of Object.values(sides)) s.cookie = cookieFor('pia');
  const evil = { Origin: 'https://evil.example' };
  for (const [m, p] of [['POST', '/api/register/options'], ['POST', '/api/register/verify'], ['POST', '/api/login/options'], ['POST', '/api/login/verify'],
    ['POST', '/api/account/passkeys/options'], ['POST', '/api/account/passkeys/verify'], ['POST', '/api/account/passkeys/rename'], ['DELETE', '/api/account/passkeys']]) {
    const [r] = await step(`${m} ${p}: Origin`, (s, side) => call(s, m, p, { cookie: side.cookie, body: { name: 'x' }, headers: evil }));
    assert.equal(r.status, 403, p);
    await step(`${m} ${p}: Sec-Fetch-Site`, (s, side) => call(s, m, p, { cookie: side.cookie, body: { name: 'x' }, headers: { 'Sec-Fetch-Site': 'cross-site' } }));
    await step(`${m} ${p}: a bearer`, (s, side) => call(s, m, p, { body: { name: 'x' }, headers: { ...evil, Authorization: 'Bearer ' + side.cookie.slice(7) } }));
  }
  // adding and removing spend the burst budget (60 a minute per address); sign-in does not
  const burst = [];
  for (let i = 1; i <= 62; i++) burst.push((await step(`burst ${i}`, (s, side) => P(s, '/api/account/passkeys/options', {}, { cookie: side.cookie, ip: '10.5.0.1' })))[0].status);
  assert.deepEqual(burst, [...Array(60).fill(403), 429, 429]);
  const [del] = await step('remove is in the same budget', (s, side) => call(s, 'DELETE', '/api/account/passkeys?id=x', { cookie: side.cookie, body: {}, ip: '10.5.0.1' }));
  assert.equal(del.status, 429);
  for (let i = 1; i <= 65; i++) {
    const [r] = await step(`sign-in is never paused ${i}`, s => P(s, '/api/login/verify', { cid: 'nope' }, { ip: '10.6.0.1' }));
    assert.equal(r.status, 400);
  }
  assert.deepEqual(dbOf(db), dbOf(da), 'db.json');
  const lines = auditOf(da);
  assert.deepEqual(auditOf(db), lines, 'audit.log');
  assert.equal(lines.filter(l => l.ev === 'auth.login.fail').length, 10, 'only ten failures per address and minute are logged');
});

test('swap: passkeys and counters carry across Node and core both ways', { skip: NO_BUILD }, async t => {
  const d = seed(t);
  const phase = async (impl, f) => {
    const srv = await boot(t, impl, d);
    try { return await f(srv); } finally { await srv.stop(); }
  };
  const K1 = softKey(), K2 = softKey();
  const signIn = async (s, key, counter) => {
    const o = await P(s, '/api/login/options', {});
    return P(s, '/api/login/verify', { cid: o.json.cid, credential: key.assertion(o.json.options.challenge, counter) });
  };
  // Node: sign up with K1
  const nodeCookie = await phase('node', async s => {
    const o = await P(s, '/api/register/options', { name: 'Ana' });
    const r = await P(s, '/api/register/verify', { cid: o.json.cid, credential: K1.attestation(o.json.options.challenge) });
    assert.equal(r.status, 200, r.raw);
    assert.equal((await signIn(s, K1, 1)).status, 200);
    return r.jar;
  });
  // core: K1 signs in, its Node counter holds; the Node cookie works; K2 is added with K1 as proof
  await phase('core', async s => {
    assert.equal((await signIn(s, K1, 1)).status, 400, 'the counter Node stored is carried');
    assert.equal((await signIn(s, K1, 2)).status, 200);
    const proof = await stepUp(s, K1, 3);
    const o = await P(s, '/api/account/passkeys/options', proof, { cookie: nodeCookie });
    assert.equal(o.status, 200, o.raw);
    const v = await P(s, '/api/account/passkeys/verify', { cid: o.json.cid, credential: K2.attestation(o.json.options.challenge), name: 'Phone' }, { cookie: nodeCookie });
    assert.equal(v.status, 200, v.raw);
    assert.equal(v.json.passkeys.length, 2);
  });
  // Node: K2 (made on core) signs in; K1's core counter holds
  await phase('node', async s => {
    assert.equal((await signIn(s, K2, 1)).status, 200, 'the passkey core stored');
    assert.equal((await signIn(s, K1, 3)).status, 400, 'the counter core stored is carried');
    assert.equal((await signIn(s, K1, 4)).status, 200);
  });
  // core again: both counters as Node left them
  await phase('core', async s => {
    assert.equal((await signIn(s, K2, 1)).status, 400);
    assert.equal((await signIn(s, K2, 2)).status, 200);
    assert.equal((await signIn(s, K1, 4)).status, 400);
    const r = await signIn(s, K1, 5);
    assert.equal(r.status, 200);
    const list = await call(s, 'GET', '/api/account/passkeys', { cookie: r.jar });
    assert.deepEqual(list.json.passkeys.map(p => p.name), [null, 'Phone']);
  });
  await phase('node', async s => {
    assert.equal((await signIn(s, K1, 5)).status, 400);
    assert.equal((await signIn(s, K2, 3)).status, 200);
  });
  const file = JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8'));
  assert.deepEqual([K1, K2].map(k => file.creds.find(c => c.id === k.id).counter), [5, 3]);
  assert.equal(file.users.filter(u => u.name === 'Ana').length, 1);
});
