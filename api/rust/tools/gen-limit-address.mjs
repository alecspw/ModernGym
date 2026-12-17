// Makes limit-address.json: what server.js `limitAddress` answers (TRUST_PROXY on, the raw string in
// cf-connecting-ip) for a fixed corpus plus seeded random strings. The function body is cut out of
// server.js and run as it is, so this cannot drift from it. Run from api/: node rust/tools/gen-limit-address.mjs
import fs from 'node:fs';
import { ipv6Groups } from '../../net-guard.js';

const src = fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8');
const a = src.indexOf('function limitAddress(req)'), b = src.indexOf('function tooMany');
const limitAddress = new Function('ipv6Groups', 'peerOf', 'TRUST_PROXY', src.slice(a, b) + '\nreturn limitAddress;')(ipv6Groups, () => '10.0.0.1', true);

const fixed = [
  '1.2.3.4', '999.1.1.1', '1.2.3', '1.2.3.4.5', '01.02.03.04', '::1', '::', '::ffff:1.2.3.4', '::FFFF:1.2.3.4', '::ffff:0102:0304',
  '[::1]', '[2001:db8::1]', '2001:db8::1', '2001:DB8:0:1:ffff::1', '2001:db8:0:0:1:0:0:1', 'fe80::1%eth0', 'fe80::1%', 'fe80::1%a.b:c-d_e',
  '1:2:3:4:5:6:7:8', '1:2:3:4:5:6:7::', '::2:3:4:5:6:7:8', '1::8', '1:2:3:4:5:6:7:8:9', '1::2::3', ':1:2:3:4:5:6:7', '1:2:3:4:5:6:7:',
  '::1.2.3.4', '::1.2.3.04', '::1.2.3.256', '1:2:3:4:5:6:1.2.3.4', '1:2:3:4:5:6:7:1.2.3.4', '1:2:3:4:5::1.2.3.4', '12345::1', '0:0:0:0:0:ffff:1.2.3.4',
  '0:0:0:0:0:ffff:102:304', '0:0:0:0:0:fffe:102:304', '64:ff9b::1.2.3.4', 'abcd', 'unknown', '', ' ', '[', ']', '[]', '[[::1]]', '::1]', '[::1',
  'g::1', '::ǆ', 'ＦＦ::1', '1.2.3.4 ', ' 1.2.3.4', '1.2.3.4 ', '::1 ', 'localhost', '1e3.1.1.1', '١.٢.٣.٤', 'İ::1', '::1%25', '::%1', '::ffff:1.2.3.4%x'
];
let seed = 1234567;
const rnd = n => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % n; };
const alpha = '0123456789abcdefABCDEF:::::....[]% ';
const rows = new Set(fixed);
while (rows.size < 2500) {
  const len = 1 + rnd(24);
  let s = '';
  for (let i = 0; i < len; i++) s += alpha[rnd(alpha.length)];
  rows.add(s);
}
// structured v6 forms: groups with optional :: and optional v4 tail
for (let i = 0; i < 1500; i++) {
  const n = 1 + rnd(8), g = Array.from({ length: n }, () => rnd(70000).toString(16).slice(0, 1 + rnd(4)));
  let s = g.join(':');
  if (rnd(2)) s = s.replace(/:/, '::');
  if (rnd(3) === 0) s += ':' + [rnd(300), rnd(256), rnd(256), rnd(256)].join('.');
  if (rnd(6) === 0) s = '[' + s + ']';
  rows.add(s);
}
// A row is the headers a request carried, each name with its values as separate header lines; Node
// hands a repeated header over joined with ", ".
const out = [];
const add = headers => {
  const joined = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, v.join(', ')]));
  out.push({ headers, want: limitAddress({ headers: joined }) });
};
const ok = raw => !/[^\x20-\x7e\u00a0-\u00ff]/.test(raw); // what a header can carry: latin1, no controls
const list = [...rows].filter(ok);
for (const raw of list) add({ 'cf-connecting-ip': [raw] });
const some = list.filter((_, i) => i % 8 === 0);
for (const [i, raw] of some.entries()) {
  const other = some[(i * 7 + 3) % some.length];
  add({ 'x-forwarded-for': [raw] });
  add({ 'x-forwarded-for': [raw + ', ' + other] });
  add({ 'x-forwarded-for': [raw, other] });                           // repeated header lines
  add({ 'x-forwarded-for': [other, raw], 'x-real-ip': [other] });
  add({ 'x-real-ip': [raw] });
  add({ 'x-real-ip': [raw, other] });
  add({ 'x-forwarded-for': [' , ' + raw + ' ,'], 'cf-connecting-ip': [''] });
  add({ 'cf-connecting-ip': [raw, other], 'x-forwarded-for': [other] });
  add({ 'x-forwarded-for': [''], 'x-real-ip': ['  ' + raw + '  '] });
}
add({});
fs.writeFileSync(new URL('./limit-address.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(out.length, 'rows', new Set(out.map(r => r.want)).size, 'distinct answers');
