/* An acknowledged write is never lost (HANDOFF-rust-plan.md 12.2 R1/R3, 12.7.8), on Node and on
   mg-api --core alike:
   - R1: 32 parallel PUT /api/data on one base revision: exactly one 200, 31 409s that carry the
     stored winner, and the file holds only the winner's change at base+1.
   - R3: SIGKILL right after each 200, then Node boots on the same DATA_DIR and serves that rev and wid.
   MG_TEST_COMMIT_DELAY_MS=20 makes core sleep inside the profile lock, so a missing lock always
   shows; Node ignores it. Needs the release build of rust/app for the core runs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { API, NO_BUILD, boot } from './swap-helpers.mjs';

const SEED = path.join(API, 'rust/tools/seed-data');
const UID = 'seedalice00000000';
const COOKIE = 'gymsid=seedalice00000000:4102444800000:0:c.-2Bdb9qeNgqXnhcQph4k9GKO8B6uahtX91esEFCK67A';
const EXTRA = { MG_TEST_COMMIT_DELAY_MS: '20' };

const seed = t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-race-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.cpSync(SEED, d, { recursive: true });
  return d;
};
const stored = d => JSON.parse(fs.readFileSync(path.join(d, `state-${UID}.json`), 'utf8'));
const forClient = S => { const { _unstamped, _prior, ...rest } = S; return rest; };

async function getData(srv) {
  const r = await fetch(srv.base + '/api/data', { headers: { Cookie: COOKIE } });
  assert.equal(r.status, 200);
  return r.json();
}
async function putData(srv, base, i) {
  const { _rev, _wid, _wids, ...state } = base.state;
  state.workouts = [...state.workouts, { id: `race-${i}`, d: '2026-08-01', name: `Race ${i}`, start: 1, end: 2, vol: 1, prs: [], entries: [] }];
  const r = await fetch(srv.base + '/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: COOKIE },
    body: JSON.stringify({ state, baseRev: base.rev, baseWid: base.state._wid, stamped: true })
  });
  return { i, status: r.status, body: await r.json() };
}

for (const impl of ['node', 'core']) {
  const skip = impl === 'core' && NO_BUILD;

  test(`R1 ${impl}: 32 parallel PUTs on one base, exactly one wins`, { skip }, async t => {
    const d = seed(t);
    const srv = await boot(t, impl, d, EXTRA);
    const base = await getData(srv);
    const res = await Promise.all(Array.from({ length: 32 }, (_, i) => putData(srv, base, i)));
    const won = res.filter(r => r.status === 200);
    const lost = res.filter(r => r.status === 409);
    assert.equal(won.length, 1, `statuses: ${res.map(r => r.status).join(',')}`);
    assert.equal(lost.length, 31);
    const file = stored(d);
    assert.equal(file._rev, base.rev + 1);
    assert.equal(won[0].body.rev, base.rev + 1);
    assert.equal(file._wid, won[0].body.wid);
    assert.equal(file._wids.at(-1), base.state._wid);
    assert.deepEqual(file.workouts.filter(w => w.id.startsWith('race-')).map(w => w.id), [`race-${won[0].i}`]);
    for (const r of lost) {
      assert.equal(r.body.error, 'conflict');
      assert.equal(r.body.rev, base.rev + 1);
      assert.deepEqual(r.body.state, forClient(file));
    }
  });

  test(`R3 ${impl}: SIGKILL after each 200, Node on the same dir serves that write`, { skip }, async t => {
    const d = seed(t);
    for (let round = 0; round < 5; round++) {
      const srv = await boot(t, impl, d, EXTRA);
      const base = await getData(srv);
      const r = await putData(srv, base, round);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      await srv.stop();                         // SIGKILL at once
      const node = await boot(t, 'node', d);
      const after = await getData(node);
      assert.equal(after.rev, r.body.rev, `round ${round}`);
      assert.equal(after.state._wid, r.body.wid, `round ${round}`);
      await node.stop();
    }
  });
}
