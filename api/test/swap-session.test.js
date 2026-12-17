/* A1 (HANDOFF-rust-plan.md 12.4), against Node: the CORS preflights are the same on both, byte for
   byte and header for header. The CSRF check and the throttle sit behind the route table and have no
   route to ride on until A2's password routes and the session routes land, so for now they are held
   to Node by the cargo parity tests (csrf.json and limit-address.json, made from server.js by
   rust/tools/gen-csrf.mjs and gen-limit-address.mjs). Their twin and swap cases join this file with
   the routes they guard.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NO_BUILD, boot } from './swap-helpers.mjs';

const seed = t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-swapsess-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'secret'), 'a'.repeat(64), { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'vapid.json'), JSON.stringify({ publicKey: 'B' + 'A'.repeat(86), privateKey: 'A'.repeat(43) }), { mode: 0o600 });
  fs.writeFileSync(path.join(d, 'db.json'), JSON.stringify({ users: [], subs: [], creds: [], invites: [] }));
  return d;
};
const DROP = new Set(['date', 'connection', 'keep-alive', 'transfer-encoding']);
async function everything(srv, p, headers) {
  const r = await fetch(srv.base + p, { method: 'OPTIONS', headers });
  const h = {};
  for (const [k, v] of r.headers) if (!DROP.has(k)) h[k] = v;
  return { status: r.status, h, body: Buffer.from(await r.arrayBuffer()).toString('utf8') };
}

test('OPTIONS preflights answer the same on Node and core', { skip: NO_BUILD }, async t => {
  const node = await boot(t, 'node', seed(t)), core = await boot(t, 'core', seed(t));
  const origins = [undefined, '', 'http://localhost:8080', 'https://localhost', 'capacitor://localhost', 'http://localhost', 'http://localhost:3000', 'https://evil.example', 'HTTPS://LOCALHOST'];
  const pna = [undefined, 'true', 'TRUE', 'True', 'false', '', 'true, true'];
  const paths = ['/api/data', '/api/health', '/api/nope', '/', '/api/media/' + 'a'.repeat(64), '//x', '/api/../data'];
  let n = 0;
  for (const origin of origins) for (const p of pna) for (const path of paths) {
    const headers = {};
    if (origin !== undefined) headers.Origin = origin;
    if (p !== undefined) headers['Access-Control-Request-Private-Network'] = p;
    const a = await everything(node, path, headers), b = await everything(core, path, headers);
    assert.deepEqual(b, a, JSON.stringify({ origin, p, path }));
    n++;
  }
  assert.ok(n > 400);
  const ok = await everything(core, '/api/data', { Origin: 'capacitor://localhost', 'Access-Control-Request-Private-Network': 'true' });
  assert.equal(ok.status, 204);
  assert.equal(ok.h['access-control-allow-private-network'], 'true');
  assert.equal(ok.h['access-control-allow-origin'], 'capacitor://localhost');
  assert.equal(ok.h['access-control-allow-credentials'], undefined, 'credentials are never allowed');
  assert.equal((await everything(core, '/api/data', { Origin: 'https://evil.example', 'Access-Control-Request-Private-Network': 'true' })).h['access-control-allow-private-network'], undefined);
});
