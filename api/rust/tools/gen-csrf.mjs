// Makes csrf.json: what server.js `csrfOk` answers for a grid of methods, routes and headers. The code
// is cut out of server.js and run as it is. A Bearer "valid" is one that authenticates, and a cookie
// is any cookie. Run from api/: node rust/tools/gen-csrf.mjs
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8');
const a = src.indexOf('const CSRF_EXEMPT'), b = src.indexOf('/* ---------- challenge store');
const make = new Function('ORIGIN', 'cookieToken', 'sessionUser', 'RP_ID', 'verifyError', 'isMisconfigured',
  src.slice(a, b) + '\nreturn { csrfOk, CSRF_EXEMPT, PASSKEY_ROUTES, SIGN_IN_ROUTES };');
const { csrfOk, CSRF_EXEMPT, PASSKEY_ROUTES, SIGN_IN_ROUTES } = make(
  'http://localhost:8080', req => (req.headers.cookie ? 'x' : null), tok => (tok === 'valid' ? {} : null), '', null, null);

const keys = [...new Set([...CSRF_EXEMPT, ...PASSKEY_ROUTES, ...SIGN_IN_ROUTES, 'POST /api/logout', 'PUT /api/data', 'DELETE /api/account', 'PATCH /api/x'])];
const methods = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];
const sites = [undefined, '', 'same-origin', 'none', 'same-site', 'cross-site', 'Same-Origin'];
const origins = [undefined, '', 'http://localhost:8080', 'http://localhost:8080/', 'http://localhost:8080//', 'http://localhost:8081', 'https://localhost:8080', 'http://evil.example', 'HTTP://LOCALHOST:8080', 'null'];
const auths = [undefined, 'Bearer valid', 'Bearer nope', 'bearer valid', 'Basic valid', 'Bearer '];
const cookies = [undefined, 'gymsid=x'];
const rows = [];
for (const k of keys) {
  const [m, p] = k.split(' ');
  for (const method of (methods.includes(m) ? [m, 'GET', 'OPTIONS'] : methods)) {
    const key = method + ' ' + p;
    for (const site of sites) for (const origin of origins) for (const auth of auths) for (const cookie of cookies) {
      const headers = {};
      if (site !== undefined) headers['sec-fetch-site'] = site;
      if (origin !== undefined) headers.origin = origin;
      if (auth !== undefined) headers.authorization = auth;
      if (cookie !== undefined) headers.cookie = cookie;
      rows.push({ method, key, headers, want: csrfOk({ method, headers }, key) });
    }
  }
}
// thin out the grid deterministically (the full product is large): keep every row for the few
// interesting keys, a sample for the rest
let n = 0;
const kept = rows.filter(r => ['POST /api/logout', 'POST /api/login/password'].includes(r.key) || ++n % 61 === 0);
fs.writeFileSync(new URL('./csrf.json', import.meta.url), JSON.stringify(kept) + '\n');
console.log(kept.length, 'rows', kept.filter(r => r.want).length, 'allowed');
fs.writeFileSync(new URL('./csrf-sets.json', import.meta.url), JSON.stringify({ CSRF_EXEMPT: [...CSRF_EXEMPT], PASSKEY_ROUTES: [...PASSKEY_ROUTES], SIGN_IN_ROUTES: [...SIGN_IN_ROUTES] }) + '\n');
