/* The Rust front door (MG_FRONT) tells Node who connected in X-MG-Peer. Node believes it only with
   the per-boot secret in X-MG-Front; the throttle then counts that peer, not the loopback socket. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serverCmd, boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'http://localhost:8080';

async function start(t, env) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-front-'));
  const child = spawn(...serverCmd(), {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN, RP_ID: 'localhost', LISTEN_HOST: '127.0.0.1', PASSWORD_LOGIN: '1', ...env }
  });
  let log = '';
  child.stdout.on('data', d => log += d);
  child.stderr.on('data', d => log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => log);
  // The burst window lets 60 through, so 61 requests: does the last one get refused?
  return async headers => {
    let last;
    for (let i = 0; i < 61; i++) {
      last = (await fetch(`http://127.0.0.1:${port}/api/login/password`, {
        method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers(i) }
      })).status;
    }
    return last;
  };
}

// API_SERVER_CMD runs the port: it sets LISTEN_HOST and MG_FRONT for its own child.
const nodeOnly = { skip: process.env.API_SERVER_CMD && 'Node-only: the front door owns LISTEN_HOST and MG_FRONT' };

test('LISTEN_HOST=127.0.0.1 binds loopback only', nodeOnly, async t => {
  const ext = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  if (!ext) return t.skip('no non-loopback IPv4 interface on this host');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-front-'));
  const child = spawn(...serverCmd(), { cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN, RP_ID: 'localhost', LISTEN_HOST: '127.0.0.1' } });
  let log = '';
  child.stdout.on('data', d => log += d);
  child.stderr.on('data', d => log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => log);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/health`)).status, 200);
  await assert.rejects(fetch(`http://${ext.address}:${port}/api/health`, { signal: AbortSignal.timeout(3000) }));
});

test('without MG_FRONT every X-MG header is ignored', async t => {
  const burst = await start(t, {});
  assert.equal(await burst(i => ({ 'X-MG-Front': 's', 'X-MG-Peer': `10.0.0.${i}` })), 429);
});

test('with MG_FRONT, a wrong or missing secret is ignored', async t => {
  const burst = await start(t, { MG_FRONT: 'right' });
  assert.equal(await burst(i => ({ 'X-MG-Front': 'wrong', 'X-MG-Peer': `10.0.0.${i}` })), 429);
  assert.equal(await burst(i => ({ 'X-MG-Peer': `10.0.1.${i}` })), 429);
});

test('with the right secret the throttle keys off X-MG-Peer', nodeOnly, async t => {
  const burst = await start(t, { MG_FRONT: 'right' });
  const as = addr => () => ({ 'X-MG-Front': 'right', 'X-MG-Peer': addr });
  assert.equal(await burst(as('10.0.2.1')), 429);
  // Another peer has its own budget, though the socket is the same loopback one.
  assert.notEqual(await burst(i => as(`10.0.3.${i}`)()), 429);
});

test('TRUST_PROXY still prefers the forwarded address, falling back to the trusted peer', async t => {
  const burst = await start(t, { MG_FRONT: 'right', TRUST_PROXY: '1' });
  const h = extra => i => ({ 'X-MG-Front': 'right', 'X-MG-Peer': '10.0.4.1', ...extra(i) });
  assert.notEqual(await burst(h(i => ({ 'X-Forwarded-For': `203.0.113.${i}` }))), 429);
  assert.equal(await burst(h(() => ({}))), 429);
});
