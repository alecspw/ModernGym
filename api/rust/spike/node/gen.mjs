// WP0.3 fixtures: everything the Rust spike must read, made by the real Node code.
// node gen.mjs <apiDir> <repoDir> <outDir>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [apiDir, repoDir, outDir] = process.argv.slice(2);
const imp = p => import(pathToFileURL(path.join(apiDir, p)).href);
const swa = await imp('node_modules/@simplewebauthn/server/esm/index.js');
const { hashPassword, verifyPassword } = await imp('password.js');
const seal = await imp('integrations/crypto.js');
const webpush = (await imp('node_modules/web-push/src/index.js')).default;
fs.mkdirSync(path.join(outDir, 'json'), { recursive: true });
const w = (f, v) => fs.writeFileSync(path.join(outDir, f), typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 1));

/* ------------------------------------------------------------------ JSON corpus */
const jsonCase = (name, input) => {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  fs.writeFileSync(path.join(outDir, 'json', name + '.in'), buf);
  let v;
  try { v = JSON.parse(buf.toString('utf8')); } catch { fs.writeFileSync(path.join(outDir, 'json', name + '.err'), 'parse'); return; }
  fs.writeFileSync(path.join(outDir, 'json', name + '.pretty'), JSON.stringify(v, null, 2));
  fs.writeFileSync(path.join(outDir, 'json', name + '.compact'), JSON.stringify(v));
};
for (const f of ['api/test/fixtures/media-refs.json', 'frontend/src/lib/fixtures/anim-safety-state.json', 'api/library/catalogue-hashes.json', 'catalogue/i18n/ar.json', 'catalogue/i18n/de.json', 'catalogue/i18n/fa.json']) {
  jsonCase('repo-' + f.replace(/[\/.]/g, '_'), fs.readFileSync(path.join(repoDir, f)));
}
jsonCase('numbers', '[0,-0,1,-1,1.5,0.1,0.30000000000000004,1e21,1e20,123456789012345680000,1e-7,1e-6,0.000001,1.7976931348623157e308,5e-324,2.2250738585072014e-308,123456789012345678901234567890,9007199254740993,-9007199254740993,18446744073709551615,18446744073709551616,1E2,1.0,100e-2,123e-20,4.35,62.5,2.5e-7,-1e-7,1e+21,0.1e1,1e300,-0.0,1.23456789e-300,9007199254740992,4294967296]');
jsonCase('numbers-huge-exp', '[1e400]');
let ctl = ''; for (let i = 0; i < 0x20; i++) ctl += '\\u' + i.toString(16).padStart(4, '0');
jsonCase('strings', `["${ctl}","\\u007f\\u0080\\u00ff\\u2028\\u2029\\ufeff","\\/\\"\\\\","\\u00e9e\\u0301","😀\\ud83d\\ude00","\\uD83D\\uDE00","a\\ud83db","\\ude00","\\ude00\\ud83d","\\ud83d\\ud83d","end\\ud83d","\\uDBFF","\\ufdd0 ﷐ \\uFDD0\\ud800","\u{F0000}\u{10FFFD}","\\uffff\\ufffe"]`);
jsonCase('lone-only', '{"note":"half \\ud83d","name":"\\udc00x"}');
jsonCase('keys', '{"b":1,"a":2,"1":3,"0":4,"01":5,"-1":6,"4294967294":7,"4294967295":8,"1.5":9,"":10,"__proto__":11,"b":12,"10":13,"9":14,"1e3":15,"\\ud83d":16,"x":{"2":1,"z":2,"1":3}}');
jsonCase('dupes', '{"a":1,"b":2,"a":3,"c":{"x":1,"x":{"y":2}}}');
jsonCase('empties', '{"a":{},"b":[],"c":[{}],"d":[[]],"e":"","f":null,"g":true,"h":false,"i":[1,[2,[3,{}]]]}');
jsonCase('ws', ' \t\n\r{ "a" : [ 1 , 2 ] }\r\n ');
jsonCase('bad-utf8', Buffer.concat([Buffer.from('["'), Buffer.from([0xff, 0x61, 0xc0, 0x80, 0xed, 0xa0, 0x80, 0xe2, 0x82, 0xf0, 0x9f, 0x98, 0x41, 0xf4, 0x90, 0x80, 0x80]), Buffer.from('"]')]));
jsonCase('bom', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{}')]));
jsonCase('raw-control', '["a\u0001b"]');
jsonCase('trailing', '{} x');

// A large synthetic state, shaped like a real one: a few years of workouts.
const rnd = (() => { let s = 42; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; })();
const words = ['Bench', 'Squat', 'Deadlift', 'Überkopf', 'Жим', 'スクワット', '深蹲', 'tímido', 'ok 👍🏽', 'note\nline', 'tab\there', 'quote"s', 'back\\slash', 'نشر', '🏋️‍♀️'];
const pick = a => a[Math.floor(rnd() * a.length)];
const state = { _rev: 1234, _wid: 'deadbeefdeadbeef', unit: 'kg', settings: { rest: 90, plates: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5], bar: 20, theme: 'dark' }, workouts: [], routines: [], byDay: {} };
let t = 1600000000000;
for (let i = 0; i < 3000; i++) {
  t += Math.floor(rnd() * 3e8);
  const wk = { id: 'w' + i.toString(36), start: t, end: t + Math.floor(rnd() * 5e6), name: pick(words), notes: rnd() < 0.2 ? pick(words).repeat(3) : '', exercises: [] };
  for (let e = 0; e < 1 + rnd() * 6; e++) {
    const ex = { id: String(Math.floor(rnd() * 900)), sets: [] };
    for (let s = 0; s < 1 + rnd() * 5; s++) ex.sets.push({ w: Math.round(rnd() * 2000) / 8, r: Math.floor(rnd() * 15), rpe: rnd() < 0.3 ? 6 + Math.round(rnd() * 8) / 2 : null, t: t + s * 61000, done: rnd() < 0.9, e1rm: rnd() * 300, ratio: rnd() / 3 });
    wk.exercises.push(ex);
  }
  state.workouts.push(wk);
  state.byDay[String(Math.floor(t / 86400000))] = wk.id;
}
for (let i = 0; i < 40; i++) state.routines.push({ id: 'r' + i, name: pick(words), days: { 3: ['1', '2'], 1: ['5'], mon: [] }, weight: rnd() * 1e-7, big: rnd() * 1e22 });
state.note = 'cut mid-emoji: ' + '😀'.slice(0, 1);
const big = JSON.stringify(state);
jsonCase('synthetic-state', big);
jsonCase('synthetic-db', JSON.stringify({ users: [{ id: 'u1', name: 'Ana 😀'.slice(0, 5), created: '2026-01-01T00:00:00.000Z', sv: 3 }], creds: [], subs: [], invites: [] }));

// How deep JSON.stringify gets before V8 throws (the PUT /api/data 'invalid state' case).
let lo = 1, hi = 200000;
while (lo < hi) { const m = (lo + hi + 1) >> 1; try { JSON.stringify(JSON.parse('['.repeat(m) + ']'.repeat(m))); lo = m; } catch { hi = m - 1; } }
w('depth.json', { stringifyMaxArrayDepth: lo });

/* ------------------------------------------------------------------ WebAuthn */
const ORIGIN = 'http://localhost:8080', RP = 'localhost';
const b64u = b => Buffer.from(b).toString('base64url');
const sha = b => crypto.createHash('sha256').update(b).digest();
const cborHead = (major, n) => n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
const cborText = s => Buffer.concat([cborHead(3, Buffer.byteLength(s)), Buffer.from(s)]);
const cborBytes = b => Buffer.concat([cborHead(2, b.length), b]);
const cborInt = n => n >= 0 ? cborHead(0, n) : cborHead(1, -1 - n);

function makeKey(kind) {
  if (kind === 'es256' || kind === 'es256-p384') {
    const curve = kind === 'es256' ? 'P-256' : 'P-384';
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: curve });
    const j = publicKey.export({ format: 'jwk' });
    const cose = Buffer.concat([Buffer.from([0xa5]), cborInt(1), cborInt(2), cborInt(3), cborInt(-7), cborInt(-1), cborInt(curve === 'P-256' ? 1 : 2), cborInt(-2), cborBytes(Buffer.from(j.x, 'base64url')), cborInt(-3), cborBytes(Buffer.from(j.y, 'base64url'))]);
    return { cose, sign: d => crypto.sign('sha256', d, privateKey), privateKey, curve };
  }
  if (kind === 'eddsa') {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    const j = publicKey.export({ format: 'jwk' });
    const cose = Buffer.concat([Buffer.from([0xa4]), cborInt(1), cborInt(1), cborInt(3), cborInt(-8), cborInt(-1), cborInt(6), cborInt(-2), cborBytes(Buffer.from(j.x, 'base64url'))]);
    return { cose, sign: d => crypto.sign(null, d, privateKey) };
  }
  if (kind === 'rs256' || kind === 'ps256') {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const j = publicKey.export({ format: 'jwk' });
    const cose = Buffer.concat([Buffer.from([0xa4]), cborInt(1), cborInt(3), cborInt(3), cborInt(kind === 'rs256' ? -257 : -37), cborInt(-1), cborBytes(Buffer.from(j.n, 'base64url')), cborInt(-2), cborBytes(Buffer.from(j.e, 'base64url'))]);
    const sign = kind === 'rs256' ? d => crypto.sign('sha256', d, privateKey)
      : d => crypto.sign('sha256', d, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 });
    return { cose, sign };
  }
  if (kind === 'es384alg') { // alg -35: not in simplewebauthn's registration list
    const k = makeKey('es256');
    const cose = Buffer.from(k.cose); cose[4] = 0x38; // -7 (0x26) -> needs 2 bytes; rebuild instead
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-384' });
    const j = publicKey.export({ format: 'jwk' });
    return { cose: Buffer.concat([Buffer.from([0xa5]), cborInt(1), cborInt(2), cborInt(3), cborInt(-35), cborInt(-1), cborInt(2), cborInt(-2), cborBytes(Buffer.from(j.x, 'base64url')), cborInt(-3), cborBytes(Buffer.from(j.y, 'base64url'))]), sign: d => crypto.sign('sha384', d, privateKey) };
  }
  throw new Error(kind);
}

// High-S variant of a P-256 DER signature: s' = n - s.
const N256 = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
function derInts(der) { let p = 2; const out = []; for (let i = 0; i < 2; i++) { const l = der[p + 1]; out.push(der.subarray(p + 2, p + 2 + l)); p += 2 + l; } return out; }
function derOf(r, s) { const enc = b => { let h = b.toString(16); if (h.length % 2) h = '0' + h; let x = Buffer.from(h, 'hex'); if (x[0] & 0x80) x = Buffer.concat([Buffer.from([0]), x]); return Buffer.concat([Buffer.from([2, x.length]), x]); }; const body = Buffer.concat([enc(r), enc(s)]); return Buffer.concat([Buffer.from([0x30, body.length]), body]); }
function highS(der) { const [r, s] = derInts(der).map(b => BigInt('0x' + b.toString('hex'))); return derOf(r, s > N256 / 2n ? s : N256 - s); }

const cases = [];
async function runReg(name, opt) {
  const k = opt.key || makeKey(opt.kind || 'es256');
  const challenge = b64u(crypto.randomBytes(32));
  const raw = opt.rawId || crypto.randomBytes(16);
  const cd = Buffer.from(JSON.stringify({ type: opt.type || 'webauthn.create', challenge: opt.badChallenge ? 'x' + challenge : challenge, origin: opt.origin || ORIGIN, crossOrigin: false }));
  const flags = opt.flags ?? 0x45;
  const len = Buffer.from([raw.length >> 8, raw.length & 255]);
  const coseBytes = opt.coseOverride || k.cose;
  let authData = Buffer.concat([sha(opt.rp || RP), Buffer.from([flags]), Buffer.from([0, 0, 0, opt.counter || 0]), opt.aaguid || Buffer.alloc(16), len, raw, coseBytes]);
  if (opt.ext) authData = Buffer.concat([authData, opt.ext]);
  if (opt.leftover) authData = Buffer.concat([authData, Buffer.from([0])]);
  let fmt = opt.fmt || 'none', attStmt = Buffer.from([0xa0]);
  if (opt.attStmt === 'nonempty') attStmt = Buffer.concat([Buffer.from([0xa1]), cborText('x'), cborInt(1)]);
  if (fmt === 'packed') {
    let sig = k.sign(Buffer.concat([authData, sha(cd)]));
    if (opt.badSig) sig = Buffer.from(sig.map((b, i) => i === sig.length - 3 ? b ^ 1 : b));
    attStmt = Buffer.concat([Buffer.from([0xa2]), cborText('alg'), cborInt(opt.packedAlg ?? -7), cborText('sig'), cborBytes(sig)]);
  }
  const ao = Buffer.concat([Buffer.from([0xa3]), cborText('fmt'), cborText(fmt), cborText('attStmt'), attStmt, cborText('authData'), cborBytes(authData)]);
  const response = { id: b64u(raw), rawId: opt.rawIdMismatch ? b64u(raw) + 'A' : b64u(raw), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), attestationObject: b64u(opt.trailingCbor ? Buffer.concat([ao, Buffer.from([0x00])]) : ao), transports: ['internal'] } };
  const input = { response, expectedChallenge: challenge, expectedOrigin: ORIGIN, expectedRPID: RP, requireUserVerification: false };
  let node;
  try {
    const v = await swa.verifyRegistrationResponse(input);
    node = v.verified ? { ok: true, verified: true, id: v.registrationInfo.credential.id, publicKey: b64u(v.registrationInfo.credential.publicKey), counter: v.registrationInfo.credential.counter } : { ok: true, verified: false };
  } catch (e) { node = { ok: false, error: e.message }; }
  cases.push({ name, kind: 'reg', input, node });
  return { k, raw, node };
}
async function runAuth(name, opt) {
  const reg = opt.reg;
  const challenge = b64u(crypto.randomBytes(32));
  const cd = Buffer.from(JSON.stringify({ type: opt.type || 'webauthn.get', challenge, origin: opt.origin || ORIGIN, crossOrigin: false, ...(opt.tokenBinding ? { tokenBinding: opt.tokenBinding } : {}) }));
  const c = Buffer.alloc(4); c.writeUInt32BE(opt.counter ?? 0);
  let authData = Buffer.concat([sha(opt.rp || RP), Buffer.from([opt.flags ?? 0x05]), c]);
  if (opt.ext) authData = Buffer.concat([authData, opt.ext]);
  let sig = reg.k.sign(Buffer.concat([authData, sha(cd)]));
  if (opt.highS) sig = highS(sig);
  if (opt.badSig) sig = Buffer.from(sig.map((b, i) => i === sig.length - 3 ? b ^ 1 : b));
  const response = { id: b64u(reg.raw), rawId: b64u(reg.raw), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(authData), signature: b64u(sig), userHandle: opt.userHandle ?? null } };
  const credential = { id: reg.node.id, publicKey: reg.node.publicKey, counter: opt.stored ?? 0 };
  const input = { response, expectedChallenge: challenge, expectedOrigin: ORIGIN, expectedRPID: RP, requireUserVerification: false, credential };
  let node;
  try {
    const v = await swa.verifyAuthenticationResponse({ ...input, credential: { ...credential, publicKey: Buffer.from(credential.publicKey, 'base64url') } });
    node = { ok: true, verified: v.verified, newCounter: v.authenticationInfo.newCounter };
  } catch (e) { node = { ok: false, error: e.message }; }
  cases.push({ name, kind: 'auth', input, node });
}
const ext = Buffer.concat([Buffer.from([0xa1]), cborText('credProtect'), cborInt(2)]);
const es = await runReg('reg-es256', {});
await runReg('reg-no-uv', { flags: 0x41 });
await runReg('reg-no-up', { flags: 0x44 });
await runReg('reg-wrong-origin', { origin: 'https://evil.example' });
await runReg('reg-wrong-challenge', { badChallenge: true });
await runReg('reg-wrong-rp', { rp: 'example.com' });
await runReg('reg-wrong-type', { type: 'webauthn.get' });
await runReg('reg-id-mismatch', { rawIdMismatch: true });
const ed = await runReg('reg-eddsa', { kind: 'eddsa' });
const rs = await runReg('reg-rs256', { kind: 'rs256' });
const ps = await runReg('reg-ps256', { kind: 'ps256' });
await runReg('reg-es384-alg-refused', { kind: 'es384alg' });
const p384 = await runReg('reg-alg-7-on-p384', { kind: 'es256-p384' });
await runReg('reg-packed-self', { fmt: 'packed' });
await runReg('reg-packed-self-badsig', { fmt: 'packed', badSig: true });
await runReg('reg-packed-alg-mismatch', { fmt: 'packed', packedAlg: -257 });
await runReg('reg-none-nonempty-attstmt', { attStmt: 'nonempty' });
await runReg('reg-unknown-fmt', { fmt: 'weird' });
await runReg('reg-be0-bs1', { flags: 0x55 });
await runReg('reg-be1-bs1', { flags: 0x5d });
await runReg('reg-leftover', { leftover: true });
await runReg('reg-ext', { flags: 0xc5, ext });
await runReg('reg-trailing-cbor', { trailingCbor: true });
await runReg('reg-aaguid', { aaguid: crypto.randomBytes(16) });
// Non-minimal CBOR in the COSE key (kty 2 as 0x18 0x02): Node re-encodes and moves by the re-encoded length.
{ const k = makeKey('es256'); const c = Buffer.concat([Buffer.from([0xa5, 0x01, 0x18, 0x02]), k.cose.subarray(3)]); await runReg('reg-noncanonical-cose', { key: k, coseOverride: c }); }
await runAuth('auth-es256', { reg: es, counter: 1 });
await runAuth('auth-no-uv', { reg: es, flags: 0x01, counter: 1 });
await runAuth('auth-no-up', { reg: es, flags: 0x04, counter: 1 });
await runAuth('auth-counter-zero-both', { reg: es, counter: 0, stored: 0 });
await runAuth('auth-counter-lower', { reg: es, counter: 3, stored: 5 });
await runAuth('auth-counter-equal', { reg: es, counter: 5, stored: 5 });
await runAuth('auth-counter-zero-stored5', { reg: es, counter: 0, stored: 5 });
await runAuth('auth-counter-higher', { reg: es, counter: 6, stored: 5 });
await runAuth('auth-counter-max', { reg: es, counter: 0xffffffff, stored: 5 });
await runAuth('auth-wrong-origin', { reg: es, origin: 'http://localhost:5173', counter: 1 });
await runAuth('auth-wrong-rp', { reg: es, rp: 'evil.example', counter: 1 });
await runAuth('auth-wrong-type', { reg: es, type: 'webauthn.create', counter: 1 });
await runAuth('auth-bad-sig', { reg: es, badSig: true, counter: 1 });
await runAuth('auth-high-s', { reg: es, highS: true, counter: 1 });
await runAuth('auth-be0-bs1', { reg: es, flags: 0x15, counter: 1 });
await runAuth('auth-be1-bs1', { reg: es, flags: 0x1d, counter: 1 });
await runAuth('auth-ext', { reg: es, flags: 0x85, ext, counter: 1 });
await runAuth('auth-userhandle', { reg: es, userHandle: b64u('someone-else'), counter: 1 });
await runAuth('auth-tokenbinding-bad', { reg: es, tokenBinding: { status: 'bogus' }, counter: 1 });
await runAuth('auth-eddsa', { reg: ed, counter: 1 });
await runAuth('auth-rs256', { reg: rs, counter: 1 });
await runAuth('auth-ps256', { reg: ps, counter: 1 });
await runAuth('auth-alg-7-on-p384', { reg: p384, counter: 1 });
// The repo's own softPasskey, end to end.
{
  const { softPasskey } = await imp('test/soft-passkey.mjs');
  const pk = softPasskey();
  const ch = b64u(crypto.randomBytes(32));
  const response = pk.attestation(ch);
  const input = { response, expectedChallenge: ch, expectedOrigin: ORIGIN, expectedRPID: RP, requireUserVerification: false };
  const v = await swa.verifyRegistrationResponse(input);
  cases.push({ name: 'soft-reg', kind: 'reg', input, node: { ok: true, verified: v.verified, id: v.registrationInfo.credential.id, publicKey: b64u(v.registrationInfo.credential.publicKey), counter: 0 } });
  const row = pk.row('u1');
  cases.push({ name: 'soft-row-matches-reg', kind: 'row', input: { row }, node: { publicKey: b64u(v.registrationInfo.credential.publicKey) } });
  const ch2 = b64u(crypto.randomBytes(32));
  const a = pk.assertion(ch2);
  const ai = { response: a, expectedChallenge: ch2, expectedOrigin: ORIGIN, expectedRPID: RP, requireUserVerification: false, credential: { id: row.id, publicKey: row.publicKey, counter: 0 } };
  const va = await swa.verifyAuthenticationResponse({ ...ai, credential: { ...ai.credential, publicKey: Buffer.from(row.publicKey, 'base64url') } });
  cases.push({ name: 'soft-auth', kind: 'auth', input: ai, node: { ok: true, verified: va.verified, newCounter: va.authenticationInfo.newCounter } });
}
w('webauthn.json', cases);

/* ------------------------------------------------------------------ crypto */
const secretHex = crypto.randomBytes(32).toString('hex');
const secretFiles = [secretHex, secretHex + '\n', '﻿' + secretHex + '\r\n', '  ' + secretHex + ' 　'];
const sign = (secret, payload) => payload + '.' + crypto.createHmac('sha256', secret).update(payload).digest('base64url');
const exp = Date.now() + 90 * 86400000;
const cookies = [`u1:${exp}`, `u1:${exp}:0`, `u1:${exp}:3:c`, `u1:${exp}:3:b:${(Date.now()).toString(36)}`].map(p => ({ payload: p, token: sign(secretHex, p) }));
const passwords = ['correct horse battery', 'ﬁnancial ﬁtness', 'Ångstrom pass', 'Ångstrom pass', '😀😀😀😀😀😀😀😀😀😀', 'Ｆｕｌｌｗｉｄｔｈ１２３'];
const hashes = [];
for (const pw of passwords) hashes.push({ pw, h: await hashPassword(pw) });
// A hash with other parameters and another key length (verifyPassword reads both from the string).
{ const salt = crypto.randomBytes(16); const key = crypto.scryptSync('other params'.normalize('NFKC'), salt, 48, { N: 2 ** 12, r: 8, p: 2 }); hashes.push({ pw: 'other params', h: `$scrypt$v=1$ln=12,r=8,p=2$${salt.toString('base64')}$${key.toString('base64')}` }); }
const key = seal.deriveKey(secretHex);
const sealed = [
  { aad: 'calendar:t_abc123', plain: 'ogt_' + b64u(crypto.randomBytes(32)) },
  { aad: '', plain: '' },
  { aad: 'u1:webhook.url', plain: 'https://ha.local/api/webhook/ünïcødé 😀' }
].map(x => ({ ...x, sealed: seal.seal(key, x.plain, x.aad) }));
const tags = ['opengym-token:', 'opengym-reset:', 'opengym-link:', 'opengym-watch:', 'opengym-refresh:'].map(tag => ({ tag, v: 'ogt_abc', hex: crypto.createHash('sha256').update(tag + 'ogt_abc').digest('hex') }));
const vapid = webpush.generateVAPIDKeys();
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc:def', keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(crypto.randomBytes(16)) }, priv: b64u(ecdh.getPrivateKey()) };
webpush.setVapidDetails('mailto:admin@localhost', vapid.publicKey, vapid.privateKey);
const nodePush = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify({ title: 'Rest over', body: 'Next set 💪' }), { urgency: 'high' });
w('crypto.json', {
  secretHex, secretFiles: secretFiles.map(raw => ({ raw, trimmed: raw.trim() })), cookies, hashes,
  hkdfKeyHex: key.toString('hex'), sealed, tags,
  webhook: { secret: 'ogwh_x', body: '{"a":1}', ts: 1700000000, header: seal.signature('ogwh_x', '{"a":1}', 1700000000) },
  vapid, sub, nodePush: { headers: nodePush.headers, body: Buffer.from(nodePush.body).toString('base64') }
});
console.log('fixtures:', cases.length, 'webauthn cases; depth', lo);
