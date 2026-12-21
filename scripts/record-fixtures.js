'use strict';
// Records real snapshots from the running service for the page's fixture mode.
// The mock adapter replays these; it never reimplements the router, so the two
// cannot drift. Run: node scripts/record-fixtures.js
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../src/app');

const ROLES = ['bystander', 'dispatch', 'admin'];
const HOSPITALS = ['arogya', 'city'];

async function main() {
  const app = createApp({ dbPath: ':memory:' });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { role = 'dispatch', body, hospitalId } = {}) => {
    const headers = { 'content-type': 'application/json', 'x-role': role };
    if (hospitalId) headers['x-hospital-id'] = hospitalId;
    const res = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${await res.text()}`);
    return res.json();
  };
  const trim = (snap) => ({ ...snap, apiLog: (snap.apiLog || []).slice(0, 6) });
  const capture = async () => {
    const out = {};
    for (const role of ROLES) out[role] = trim(await call('GET', `/state?role=${role}`, { role }));
    for (const h of HOSPITALS) out[`hospital:${h}`] = trim(await call('GET', '/state?role=hospital', { role: 'hospital', hospitalId: h }));
    return out;
  };

  const fixtures = {};
  await call('POST', '/reset');
  fixtures.step0 = await capture();

  // The sticker token now gates triage writes, so the recording carries the one the
  // service issued rather than assuming a fixed token.
  const created = await call('POST', '/incidents', { role: 'bystander' });
  const token = created.incident && created.incident.qrToken;
  if (!token) throw new Error('the service did not return a QR token for the recorded incident');
  fixtures.step1 = await capture();

  await call('POST', '/incidents/current/triage', {
    role: 'bystander',
    body: { token, eye: 3, verbal: 1, motor: 2, severeBleeding: true, breathingDifficulty: false, multiplePatients: false, noHelmetOrSeatbelt: false, guideStepsDone: 4 }
  });
  fixtures.step2 = await capture();

  await call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', hospitalId: 'arogya', body: { ct: false } });
  fixtures.step3 = await capture();

  await call('POST', '/dispatch/escalate', { role: 'dispatch' });
  fixtures.step3b = await capture();

  // The override goes to a fresh hospital: Kalaignar (city) carries the demo's one stale row
  // and the service refuses it, which is the rule, not a bug in the recording.
  await call('POST', '/dispatch/override', { role: 'dispatch', body: { hospitalId: 'district', reason: 'Dispatcher manual override (stabilise-then-transfer)' } });
  fixtures.step4 = await capture();

  await call('POST', '/hospitals/district/pre-alert/ack', { role: 'hospital', hospitalId: 'district' });
  fixtures.step5 = await capture();

  const body = '/* Recorded from the running service by scripts/record-fixtures.js. Do not hand-edit. */\nwindow.GH_FIXTURES = '
    + JSON.stringify(fixtures) + ';\n';
  fs.writeFileSync(path.join(__dirname, '..', 'public', 'app', 'fixtures.js'), body);
  console.log('wrote public/fixtures.js', (body.length / 1024).toFixed(0) + 'KB', 'steps:', Object.keys(fixtures).join(', '));
  server.closeAllConnections();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
