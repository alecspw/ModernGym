// The other direction: values the Rust spike made, checked by the real Node code.
// node check.mjs <apiDir> <rust.json>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [apiDir, file] = process.argv.slice(2);
const imp = p => import(pathToFileURL(path.join(apiDir, p)).href);
const { verifyPassword } = await imp('password.js');
const seal = await imp('integrations/crypto.js');
const ece = (await import(pathToFileURL(path.join(apiDir, 'node_modules/http_ece/ece.js')).href)).default;
const webpush = (await imp('node_modules/web-push/src/index.js')).default;
const r = JSON.parse(fs.readFileSync(file, 'utf8'));
const fx = JSON.parse(fs.readFileSync(path.join(path.dirname(file), '../fixtures/crypto.json'), 'utf8'));
const SECRET = r.secretHex;
// server.js verifySig, verbatim
function verifySig(token) {
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const payload = token.slice(0, i), mac = token.slice(i + 1);
  const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  try { if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null; } catch { return null; }
  return payload;
}
let n = 0;
for (const c of r.cookies) { assert.equal(verifySig(c.token), c.payload); n++; }
for (const h of r.hashes) { assert.equal(await verifyPassword(h.pw, h.h), true, h.pw); assert.equal(await verifyPassword(h.pw + 'x', h.h), false); n++; }
const key = seal.deriveKey(SECRET);
for (const s of r.sealed) { assert.equal(seal.open(key, s.sealed, s.aad), s.plain); assert.equal(seal.open(key, s.sealed, s.aad + 'x'), null); n++; }
// push body made by Rust: decrypts with the subscription's private key
const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(fx.sub.priv, 'base64url'));
const plain = ece.decrypt(Buffer.from(r.push.body, 'base64'), { version: 'aes128gcm', privateKey: ecdh, authSecret: fx.sub.keys.auth });
assert.equal(plain.toString('utf8'), JSON.parse(JSON.stringify(r.push.plain))); n++;
// VAPID header: ES256 over the JWT with the instance's public key; claims as web-push makes them
const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(r.push.authorization);
assert.ok(m, r.push.authorization);
assert.equal(m[4], fx.vapid.publicKey);
const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(fx.vapid.publicKey, 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(fx.vapid.publicKey, 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
assert.ok(crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')));
assert.deepEqual(JSON.parse(Buffer.from(m[1], 'base64url')), { typ: 'JWT', alg: 'ES256' });
const claims = JSON.parse(Buffer.from(m[2], 'base64url'));
assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.equal(claims.sub, 'mailto:admin@localhost'); n++;
// Node's own header for comparison of shape
const nodeAuth = fx.nodePush.headers.Authorization;
assert.match(nodeAuth, /^vapid t=[^.]+\.[^.]+\.[^,]+, k=/);
// keys Rust generated are accepted by web-push
webpush.setVapidDetails('mailto:admin@localhost', r.vapid.publicKey, r.vapid.privateKey); n++;
console.log('node accepted', n, 'rust-made values; node push headers:', JSON.stringify(Object.keys(fx.nodePush.headers)), fx.nodePush.headers.TTL, fx.nodePush.headers.Urgency, fx.nodePush.headers['Content-Encoding']);
