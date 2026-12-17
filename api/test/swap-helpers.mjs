/* Shared by the swap tests (swap-*.test.js) and core-boot: boot the Node api, the P1 Rust front door
   (mg-api) or the core server (mg-api --core) on a DATA_DIR, and ask them the same questions.
   Needs the release build of rust/app (cargo build --release), or API_SERVER_CMD naming it; any
   `--core` in API_SERVER_CMD is ignored here, each impl adds or drops it itself. */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

export const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ORIGIN = 'http://localhost:8080';
const bin = path.join(API, 'rust/app/target/release', process.platform === 'win32' ? 'mg-api.exe' : 'mg-api');
export const rustCmd = process.env.API_SERVER_CMD ? JSON.parse(process.env.API_SERVER_CMD) : fs.existsSync(bin) ? [bin] : null;
const rustArgs = rustCmd && rustCmd.slice(1).filter(a => a !== '--core');
export const IMPLS = {
  node: [process.execPath, ['server.js']],
  rust: rustCmd && [rustCmd[0], rustArgs],
  core: rustCmd && [rustCmd[0], [...rustArgs, '--core']]
};
export const NO_BUILD = !rustCmd && 'no rust build: cargo build --release in rust/app';

/* the env an impl is started with; MG_CORE is dropped so only the impl's own args choose the mode */
export function bootEnv(dataDir, extra = {}) {
  const env = { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN, RP_ID: 'localhost', LISTEN_HOST: '127.0.0.1', PASSWORD_LOGIN: '1', TRUST_PROXY: '1', ...extra };
  delete env.MG_CORE;
  if (extra.MG_CORE) env.MG_CORE = extra.MG_CORE;
  return env;
}

export async function boot(t, impl, dataDir, extra = {}) {
  const [cmd, args] = IMPLS[impl];
  const child = spawn(cmd, args, { cwd: API, stdio: ['ignore', 'pipe', 'pipe'], env: bootEnv(dataDir, extra) });
  let log = '';
  child.stdout.on('data', d => log += d);
  child.stderr.on('data', d => log += d);
  const exited = new Promise(r => child.once('exit', r));
  const port = await boundPort(child, () => log);
  const stop = async () => { if (child.exitCode === null) { child.kill('SIGKILL'); await exited; } };
  t.after(stop);
  return { child, port, stop, base: `http://127.0.0.1:${port}`, log: () => log };
}

/* status, the headers that matter and the exact body bytes (not the framing: Node chunks, Rust sends a length) */
export async function seen(srv, p, init = {}) {
  const r = await fetch(srv.base + p, init);
  const body = Buffer.from(await r.arrayBuffer()).toString('utf8');
  const h = n => r.headers.get(n);
  return { status: r.status, type: h('content-type'), cache: h('cache-control'), acao: h('access-control-allow-origin'), vary: h('vary'), body, cookie: h('set-cookie') };
}
export const post = (srv, p, body, cookie) => seen(srv, p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.1.1', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) });
export const put = (srv, p, body, cookie) => seen(srv, p, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
export const sessionOf = r => /gymsid=[^;]+/.exec(r.cookie)[0];
