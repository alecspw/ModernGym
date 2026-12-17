// Writes the synthetic seed DATA_DIR (seed-data/) and prints the two long-lived session cookies
// that cases.jsonl uses. Run once; the output is committed. Nothing here is real user data.
// Usage: node rust/tools/make-seed.mjs   (from api/)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import { hashPassword } from '../../password.js';
import { softPasskey } from '../../test/helpers.mjs';

const out = path.join(import.meta.dirname, 'seed-data');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const secret = 'a'.repeat(64);
const w = (f, v) => fs.writeFileSync(path.join(out, f), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n');
const created = '2026-01-01T00:00:00.000Z';
const users = [
  { id: 'seedalice00000000', name: 'seed-alice', created, pw: { h: await hashPassword('seed-password-alice'), set: created } },
  { id: 'seedbob0000000000', name: 'seed-bob', created }
];
const pk = softPasskey();
w('secret', secret);
w('db.json', { users, creds: [pk.row('seedbob0000000000')], subs: [], invites: [] });
w('vapid.json', webpush.generateVAPIDKeys());
w('state-seedalice00000000.json', {
  _rev: 3, _wid: '0123456789abcdef', _ts: created, unit: 'kg', lang: 'en', targetW: 80,
  routines: [{ id: 'r1', name: 'Full body A', ex: [{ id: '0001', sets: 3, reps: 10, mode: 'reps', weight: 20 }] }],
  workouts: [{ id: 'w1', d: '2026-07-20', name: 'Full body A', start: 1000, end: 2701000, vol: 600, prs: [], entries: [] }],
  week: { 1: 'r1' }, customEx: [], bodyweight: [{ d: '2026-07-01', w: 78 }]
});
// Same payload shape as server.js makeSession: uid:expiry:sv:kind, expiry in 2100 so cases never age out.
const cookie = uid => { const p = `${uid}:4102444800000:0:c`; return p + '.' + crypto.createHmac('sha256', secret).update(p).digest('base64url'); };
console.log(JSON.stringify({ alice: 'gymsid=' + cookie('seedalice00000000'), bob: 'gymsid=' + cookie('seedbob0000000000') }, null, 1));
