'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const OPEN_SERVERS = [];
after(() => {
  for (const s of OPEN_SERVERS) {
    try { s.closeAllConnections(); } catch {}
    try { s.close(); } catch {}
  }
});

async function boot(opts = {}) {
  const app = createApp({ dbPath: ':memory:', ...opts });
  const server = app.listen(0);
  OPEN_SERVERS.push(server);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(method, path, { role, body, token, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(role ? { 'x-role': role } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json };
  }
  const close = () => new Promise((resolve) => {
    try { server.closeAllConnections(); } catch {}
    server.close(() => resolve());
  });
  return { app, server, base, call, close };
}

async function demoChain(env, { eye = 3, verbal = 1, motor = 2, severeBleeding = true, noHelmetOrSeatbelt = false } = {}) {
  const created = await env.call('POST', '/incidents');
  assert.equal(created.status, 201);
  const token = created.body.incident.qrToken;
  assert.match(token, /^[a-z0-9][a-z0-9-]{3,39}$/, 'the incident carries the sticker token');
  const triaged = await env.call('POST', '/incidents/current/triage', {
    body: { token, eye, verbal, motor, severeBleeding, breathingDifficulty: false, multiplePatients: false, noHelmetOrSeatbelt, guideStepsDone: 4 }
  });
  assert.equal(triaged.status, 200);
  return triaged.body;
}

test('health endpoint answers', async () => {
  const env = await boot();
  const r = await env.call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.service, 'golden-hour-os-backend');
  await env.close();
});

test('end-to-end demo chain: incident -> triage -> AMB-07 -> the one evidenced-capable facility -> pre-alert', async () => {
  const env = await boot();
  const body = await demoChain(env);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.incident.ambulanceId, 'AMB-07', 'nearest available ambulance goes to the scene');
  assert.equal(state.incident.destinationPending, false);
  assert.equal(state.triage.score, 6);
  assert.equal(state.triage.severity, 'CRITICAL');
  assert.equal(state.triage.redFlagOverride, true);
  assert.equal(state.routing.destination.name, 'CMC Vellore Ranipet Campus');
  assert.equal(state.routing.destination.score, 55);
  assert.equal(state.preAlerts.length, 1);
  assert.equal(state.preAlerts[0].hospitalId, 'arogya');
  assert.equal(state.preAlerts[0].how, 'auto-routed');
  assert.equal(state.preAlerts[0].status, 'sent');
  assert.match(state.atmist.S_signs, /GCS-style 6\/15 \(E3 V1 M2\)/);
  assert.equal(state.atmist.A_age, 'not collected (demo)', 'the demo does not invent an age');
  assert.match(state.atmist.bloodGroup, /assumed/, 'the assumed blood group says so');
  assert.match(state.atmist.allergyWarning, /no Medical ID/i);
  assert.match(state.atmist.T_treatment, /self-reported/);
  assert.equal(state.alerts.length, 2, 'family + volunteer alert fired once each');
  assert.equal(body.routing.destination.name, 'CMC Vellore Ranipet Campus', 'the bystander sees the destination name only');
  await env.close();
});

test('Section 5.3 scores reproduce exactly over the API on the sourced seed: 55 / 12.5 / -5 / 20', async () => {
  const env = await boot();
  await demoChain(env);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  const byId = Object.fromEntries(state.routing.evaluated.map((e) => [e.hospitalId, e]));
  assert.equal(byId.arogya.score, 55);
  assert.equal(byId.district.score, 12.5);
  assert.equal(byId.metro.score, -5);
  // Kalaignar's CT is evidenced (PWD Policy Note 2024-25), so it carries +30 it did not
  // carry before; the surgeon row is still unverified, so the gate still fails and the
  // destination does not move.
  assert.equal(byId.city.score, 20);
  assert.equal(byId.city.gate, 'fail');
  assert.match(byId.city.gateReason, /trauma surgeon unverified/);
  assert.equal(/CT unverified/.test(byId.city.gateReason), false, 'Kalaignar CT is evidenced, so the gate does not call it unverified');
  assert.equal(byId.metro.gate, 'fail');
  assert.match(byId.metro.gateReason, /CT unverified/);
  assert.equal(/no CT/i.test(byId.metro.gateReason), false, 'unverified is never reported as absent');
  assert.match(byId.arogya.gateReason, /evidenced by public record/, 'the one passing row says its capability is evidenced');
  assert.match(byId.district.gateReason, /stale >6h/);
  // Ordinary auto-routed selection: the row says it is selected, and why it was eligible.
  assert.equal(byId.arogya.selected, true);
  assert.equal(byId.arogya.gatePass, true);
  assert.equal(byId.arogya.selectionKind, 'auto-routed');
  assert.equal(byId.arogya.reason, 'SELECTED — eligible · Eligible - capability evidenced by public record');
  assert.equal(byId.city.selected, false);
  assert.equal(byId.city.reason, 'Hard gate FAIL: trauma surgeon unverified - no public confirmation');
  assert.equal(state.routing.overrideOptions.some((o) => o.hospitalId === 'district'), false,
    'the >6h stale hospital is not offered for override');
  await env.close();
});

test('bystander payload wall: no blood, no ATMIST, no breakdown, no log', async () => {
  const env = await boot();
  await demoChain(env);
  const r = await env.call('GET', '/state?role=bystander');
  assert.equal(r.status, 200);
  const text = JSON.stringify(r.body);
  assert.equal(/blood/i.test(text), false, 'the string "blood" must appear nowhere in the bystander payload');
  assert.equal(text.includes('breakdown'), false);
  assert.equal(text.includes('evaluated'), false);
  assert.equal(r.body.atmist, null);
  assert.deepEqual(r.body.preAlerts, []);
  assert.deepEqual(r.body.alerts, []);
  assert.deepEqual(r.body.apiLog, []);
  assert.equal(r.body.metrics.routed, 0);
  assert.equal(r.body.incident.bloodGroup, undefined);
  assert.deepEqual(Object.keys(r.body.routing).sort(), ['blocked', 'destination']);
  assert.deepEqual(Object.keys(r.body.routing.destination).sort(), ['etaMinutes', 'name']);
  await env.close();
});

test('the QR token writes only to its own incident', async () => {
  const env = await boot();
  const created = await env.call('POST', '/incidents');
  const token = created.body.incident.qrToken;

  const noToken = await env.call('POST', '/incidents/current/triage', { body: { eye: 3, verbal: 1, motor: 2 } });
  assert.equal(noToken.status, 401);
  assert.equal(noToken.body.error.code, 'TOKEN_REQUIRED');

  const wrong = await env.call('POST', '/incidents/current/triage', { body: { token: 'qr-someone-else', eye: 3, verbal: 1, motor: 2 } });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.error.code, 'TOKEN_MISMATCH');

  // A sticker from an earlier incident cannot write to the incident that is current now.
  const first = await env.call('POST', '/incidents', { body: { token: 'demo-tn-048' } });
  assert.equal(first.status, 201);
  assert.equal(first.body.incident.qrToken, 'demo-tn-048');
  const second = await env.call('POST', '/incidents', { body: { token: 'demo-tn-048' } });
  assert.equal(second.status, 201);
  assert.notEqual(second.body.incident.qrToken, 'demo-tn-048', 'a reused sticker gets its own token');

  const stale = await env.call('POST', '/incidents/current/triage', { body: { token: 'demo-tn-048', eye: 3, verbal: 1, motor: 2 } });
  assert.equal(stale.status, 403, 'the older sticker does not overwrite the current incident');

  const good = await env.call('POST', '/incidents/current/triage', {
    body: { token: second.body.incident.qrToken, eye: 3, verbal: 1, motor: 2, severeBleeding: true }
  });
  assert.equal(good.status, 200);

  const check = await env.call('GET', '/incidents/current?token=demo-tn-048');
  assert.equal(check.status, 403);
  const own = await env.call('GET', `/incidents/current?token=${second.body.incident.qrToken}`);
  assert.equal(own.status, 200);
  assert.equal(own.body.incident.id, second.body.incident.id);
  await env.close();
});

test('the snapshot tells the truth about being simulated, and the metrics say what they measure', async () => {
  const env = await boot();
  await demoChain(env);
  const state = (await env.call('GET', '/state?role=admin', { role: 'admin' })).body;
  assert.equal(state.simulated, true, 'the flag matches the UI: everything here is simulated');
  assert.equal(state.simulation.clockScale, 30);
  assert.match(state.simulation.capabilityData, /no facility has confirmed/, 'the capability rows say plainly that no facility confirmed them');
  assert.equal(state.metrics.clockScale, 30);
  assert.match(state.metrics.measuredIn, /real seconds/);
  assert.equal(typeof state.metrics.guidanceDemoSeconds, 'number');
  assert.equal(
    state.metrics.guidanceDemoSeconds,
    Math.round(state.metrics.guidanceSeconds * 30 * 10) / 10,
    'the demo-scaled figure is the real one times the clock scale'
  );
  // The capability board must not read as a facility report.
  for (const h of state.hospitals) {
    assert.match(h.lastConfirmedBy, /demonstration|confirmation/i);
    assert.equal(h.bloodStockPublished, false, 'blood stock is not published for any sourced row');
    assert.equal(typeof h.source, 'string', 'each row names where its capability came from');
  }
  await env.close();
});

test('a hospital can report a capability as unverified, and the router says so', async () => {
  const env = await boot();
  const patched = await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: 'unverified' } });
  assert.equal(patched.status, 200);
  const row = patched.body.hospitals.find((h) => h.id === 'arogya');
  assert.equal(row.ct, 'unverified', 'the value is stored as three-state, not coerced to false');

  await demoChain(env);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  const arogya = state.routing.evaluated.find((e) => e.hospitalId === 'arogya');
  assert.equal(arogya.ctState, 'unverified');
  assert.equal(arogya.gatePass, false, 'unverified does not pass the CRITICAL hard gate');
  assert.match(arogya.gateReason, /unverified/i);
  assert.equal(/no CT/i.test(arogya.gateReason), false, 'never claims the scanner is absent');
  assert.equal(state.routing.blocked, true, 'with the only gate-passing hospital unverified, routing blocks');
  await env.close();
});

test('a favicon is served, not a JSON 404', async () => {
  const env = await boot();
  const res = await fetch(`${env.base}/favicon.ico`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /image\/svg\+xml/);
  const body = await res.text();
  assert.match(body, /^<svg/);
  await env.close();
});

test('unauthenticated dispatch calls are 403 when the demo header is off; bystander still works', async () => {
  const env = await boot({ allowDemoRoleHeader: false });
  assert.equal((await env.call('GET', '/state?role=dispatch')).status, 403);
  assert.equal((await env.call('POST', '/dispatch/assign', { body: { ambulanceId: 'AMB-07' } })).status, 403);
  assert.equal((await env.call('GET', '/state?role=bystander')).status, 200);
  await env.close();
});

test('login issues a JWT; a hospital token cannot dispatch', async () => {
  const env = await boot({ allowDemoRoleHeader: false });
  const bad = await env.call('POST', '/auth/login', { body: { username: 'dispatch', password: 'wrong' } });
  assert.equal(bad.status, 401);
  const ok = await env.call('POST', '/auth/login', { body: { username: 'dispatch', password: 'GoldenHour!Dispatch1' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.role, 'dispatch');
  assert.equal(typeof ok.body.token, 'string');
  const state = await env.call('GET', '/state?role=dispatch', { token: ok.body.token });
  assert.equal(state.status, 200);

  const hosp = await env.call('POST', '/auth/login', { body: { username: 'hospital', password: 'GoldenHour!Hospital1' } });
  assert.equal(hosp.status, 200);
  assert.equal(hosp.body.hospitalId, 'arogya');
  const denied = await env.call('POST', '/dispatch/assign', { token: hosp.body.token, body: { ambulanceId: 'AMB-07' } });
  assert.equal(denied.status, 403);

  // Role separation (Section 3): a signed-in hospital account is shaped by its own
  // token role, so it cannot read the dispatch shape by asking for it.
  await demoChain(env);
  const disguised = await env.call('GET', '/state?role=dispatch', { token: hosp.body.token });
  assert.equal(disguised.status, 200);
  const preAlerts = disguised.body.preAlerts || [];
  assert.equal(preAlerts.length > 0, true, 'its own pre-alert is still visible');
  assert.equal(preAlerts.every((p) => p.hospitalId === 'arogya'), true,
    'a hospital account only ever sees its own pre-alerts, whatever role it asks for');
  const other = disguised.body.hospitals.find((h) => h.id === 'metro');
  assert.equal('bloodStock' in other, false, 'other hospitals blood stock stays hidden');
  await env.close();
});

test('hospital role cannot dispatch even with the demo header', async () => {
  const env = await boot();
  const r = await env.call('POST', '/dispatch/assign', { role: 'hospital', body: { ambulanceId: 'AMB-07' } });
  assert.equal(r.status, 403);
  await env.close();
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('Arogya CT off mid-incident: BLOCKED, destination pending, ambulance still at scene, pre-alert cancelled', async () => {
  const env = await boot();
  await demoChain(env);
  const patch = await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  assert.equal(patch.status, 200);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.routing.blocked, true);
  assert.equal(state.routing.destination, null);
  assert.match(state.routing.blockedReason, /hard gate/);
  assert.equal(state.incident.destinationPending, true);
  assert.equal(state.incident.ambulanceId, 'AMB-07', 'a blocked destination never blocks scene dispatch');
  assert.equal(state.preAlerts.length, 1);
  assert.equal(state.preAlerts[0].status, 'cancelled');
  assert.equal(state.atmist, null, 'pre-alert is held until a destination exists');
  await env.close();
});

test('override to a fresh hospital works with the reason logged; >6h stale is rejected', async () => {
  const env = await boot();
  await demoChain(env);
  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });

  const stale = await env.call('POST', '/dispatch/override', { role: 'dispatch', body: { hospitalId: 'district', reason: 'nearest' } });
  assert.equal(stale.status, 400);
  assert.equal(stale.body.error.code, 'STALE_HOSPITAL');

  const noReason = await env.call('POST', '/dispatch/override', { role: 'dispatch', body: { hospitalId: 'metro' } });
  assert.equal(noReason.status, 400);
  assert.equal(noReason.body.error.code, 'REASON_REQUIRED');

  const ok = await env.call('POST', '/dispatch/override', { role: 'dispatch', body: { hospitalId: 'metro', reason: 'Dispatcher manual override (stabilise-then-transfer)' } });
  assert.equal(ok.status, 200);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.incident.destinationId, 'metro');
  assert.match(state.incident.overrideReason, /stabilise-then-transfer/);
  assert.equal(state.routing.blocked, false);
  const last = state.preAlerts[state.preAlerts.length - 1];
  assert.equal(last.hospitalId, 'metro');
  assert.equal(last.how, 'manual override');
  assert.equal(last.status, 'sent');
  assert.equal(state.apiLog[0].call, 'dispatch/override');
  // The ordinary manual-override path labels the selected row the same way.
  const metroRow = state.routing.evaluated.find((e) => e.hospitalId === 'metro');
  assert.equal(metroRow.selected, true);
  assert.equal(metroRow.gatePass, false);
  assert.equal(metroRow.selectionKind, 'manual-override');
  assert.equal(metroRow.reason, 'SELECTED — manual override (gate not passed) · Hard gate FAIL: trauma surgeon unverified, CT unverified');
  assert.equal(state.metrics.overridden, 1);
  await env.close();
});

test('escalation with no reply: supervisor alarm + labelled stabilising auto-default + pre-alert', async () => {
  const env = await boot({ escalationDeadlineMs: 120 });
  await demoChain(env);
  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  const escalated = await env.call('POST', '/dispatch/escalate', { role: 'dispatch' });
  assert.equal(escalated.status, 200);
  assert.equal(escalated.body.escalation.status, 'waiting');
  assert.equal(escalated.body.escalation.deadlineMs, 120);

  await sleep(350);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.escalation.status, 'timed-out');
  assert.equal(state.supervisorAlarm, true);
  assert.match(state.incident.overrideReason, /AUTODEFAULT after escalation timeout: stabilise-then-transfer, supervisor alarmed/);
  assert.equal(state.incident.destinationId, 'metro', 'nearest fresh hospital (8m) is the stabilising default');
  // The selected row must say what it is; it must never read as plain 'Eligible'.
  const cityRow = state.routing.evaluated.find((e) => e.hospitalId === 'metro');
  assert.equal(cityRow.selected, true);
  assert.equal(cityRow.gatePass, false);
  assert.equal(cityRow.selectionKind, 'auto-default');
  assert.equal(cityRow.selectedNotEligible, true);
  assert.equal(cityRow.gateReason, 'Hard gate FAIL: trauma surgeon unverified, CT unverified');
  assert.equal(cityRow.reason,
    'SELECTED — auto-default, stabilise-then-transfer (gate not passed) · Hard gate FAIL: trauma surgeon unverified, CT unverified');
  for (const row of state.routing.evaluated.filter((e) => e.selected)) {
    assert.notEqual(row.reason, 'Eligible', 'a selected row never reads as plain Eligible');
  }
  const last = state.preAlerts[state.preAlerts.length - 1];
  assert.equal(last.how, 'escalation-timeout default');
  assert.equal(last.status, 'sent');
  await env.close();
});

test('capability edit mid-incident re-routes, cancels the old pre-alert, and the hospital sees the cancellation', async () => {
  const env = await boot();
  await demoChain(env);
  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  const back = await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: true } });
  assert.equal(back.status, 200);
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.incident.destinationId, 'arogya');
  assert.equal(state.preAlerts.length, 2);
  assert.equal(state.preAlerts[0].status, 'cancelled');
  assert.equal(state.preAlerts[1].status, 'sent');

  const hospital = (await env.call('GET', '/state?role=hospital', { role: 'hospital' })).body;
  assert.equal(hospital.preAlerts.length, 2);
  assert.deepEqual(hospital.preAlerts.map((p) => p.status), ['cancelled', 'sent']);
  assert.ok(hospital.atmist, 'the hospital sees the active ATMIST card');
  assert.equal(hospital.hospitals.find((h) => h.id === 'arogya').bloodStockPublished, false,
    'blood stock is not published, so it is not shown as zero');
  assert.equal(hospital.hospitals.find((h) => h.id === 'metro').bloodStockPublished, false,
    'the demo header bridge keeps the hospital selector usable');

  // A signed-in hospital account sees only its own blood stock (Section 3).
  const authed = await boot({ allowDemoRoleHeader: false });
  const login = await authed.call('POST', '/auth/login', { body: { username: 'hospital', password: 'GoldenHour!Hospital1' } });
  const scoped = await authed.call('GET', '/state?role=hospital', { token: login.body.token });
  assert.equal(scoped.status, 200);
  assert.equal(scoped.body.hospitals.find((h) => h.id === 'arogya').bloodStockPublished, false,
    'its own row still reports blood stock as not published rather than as zero');
  assert.equal(scoped.body.hospitals.find((h) => h.id === 'metro').bloodStock, undefined,
    'a signed-in hospital account is stripped of other hospitals private blood stock');
  await authed.close();
  await env.close();
});

test('a cancelled pre-alert cannot be acknowledged', async () => {
  const env = await boot();
  await demoChain(env);
  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  const ack = await env.call('POST', '/hospitals/arogya/pre-alert/ack', { role: 'hospital' });
  assert.equal(ack.status, 409);
  assert.equal(ack.body.error.code, 'PRE_ALERT_CANCELLED');
  await env.close();
});

test('reassign ambulance and reroute: family + volunteer alerts stay exactly once', async () => {
  const env = await boot();
  await demoChain(env);
  let state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.alerts.length, 2);

  await env.call('POST', '/dispatch/assign', { role: 'dispatch', body: { ambulanceId: 'AMB-12' } });
  state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.incident.ambulanceId, 'AMB-12');
  assert.equal(state.alerts.length, 2);

  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  await env.call('POST', '/dispatch/override', { role: 'dispatch', body: { hospitalId: 'metro', reason: 'Dispatcher manual override (stabilise-then-transfer)' } });
  state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.alerts.length, 2, 'reassignment and rerouting never resend the alerts');
  assert.deepEqual(state.alerts.map((a) => a.type).sort(), ['family_sms', 'volunteer']);
  await env.close();
});

test('metrics are measured from events, not constants', async () => {
  const env = await boot();
  let state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.metrics.routed, 0);
  assert.equal(state.metrics.blocked, 0);
  assert.equal(state.metrics.overridden, 0);

  await demoChain(env);
  state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.metrics.routed, 1);
  assert.equal(typeof state.metrics.guidanceSeconds, 'number');
  assert.equal(typeof state.metrics.decisionSeconds, 'number');

  await env.call('PATCH', '/hospitals/arogya/capability', { role: 'hospital', body: { ct: false } });
  state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.metrics.blocked, 1);
  await env.close();
});

test('reset returns the fresh seed, the demo replays twice, and acknowledge completes the chain', async () => {
  const env = await boot();
  for (let run = 1; run <= 2; run += 1) {
    const reset = await env.call('POST', '/reset', { role: 'dispatch' });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.incident, null);
    assert.equal(reset.body.hospitals.length, 4);
    assert.equal(reset.body.ambulances.length, 3);

    await demoChain(env);
    const ack = await env.call('POST', '/hospitals/arogya/pre-alert/ack', { role: 'hospital' });
    assert.equal(ack.status, 200, `acknowledge on run ${run}`);
    const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
    assert.equal(state.incident.destinationId, 'arogya');
    assert.equal(state.incident.status, 'acknowledged');
    assert.equal(state.preAlerts[0].status, 'acknowledged');
    assert.equal(state.routing.destination.score, 55);
  }
  await env.close();
});

test('validation and error shape: clamped inputs, duplicate triage, unknown route', async () => {
  const env = await boot();
  const created = await env.call('POST', '/incidents');
  const token = created.body.incident.qrToken;
  const tri = await env.call('POST', '/incidents/current/triage', { body: { token, eye: 99, verbal: 0, motor: 99 } });
  assert.equal(tri.status, 200);
  assert.equal(tri.body.triage.eye, 4);
  assert.equal(tri.body.triage.verbal, 1);
  assert.equal(tri.body.triage.motor, 6);
  assert.equal(tri.body.triage.score, 11);
  assert.equal(tri.body.triage.severity, 'SERIOUS');

  const again = await env.call('POST', '/incidents/current/triage', { body: { token, eye: 3, verbal: 1, motor: 2 } });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'TRIAGE_EXISTS');

  const missing = await env.call('GET', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
  assert.equal(typeof missing.body.error.message, 'string');

  const badRole = await env.call('GET', '/state?role=wizard');
  assert.equal(badRole.status, 400);

  // Section 5.1: multiple patients means an extra ambulance requested, not just a flag.
  // The single-patient path (the demo) must stay exactly as it was.
  const multi = await boot();
  const multiCreated = await multi.call('POST', '/incidents');
  const r = await multi.call('POST', '/incidents/current/triage', {
    body: { token: multiCreated.body.incident.qrToken, eye: 3, verbal: 1, motor: 2, severeBleeding: true, multiplePatients: true, guideStepsDone: 4 }
  });
  assert.equal(r.status, 200);
  // The bystander response carries the incident but no alerts, by design, so read the
  // dispatch shape for the request itself.
  const staff = (await multi.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(staff.incident.extraAmbulance, true);
  assert.equal(typeof staff.incident.extraAmbulanceId, 'string', 'a second unit is named');
  assert.notEqual(staff.incident.extraAmbulanceId, staff.incident.ambulanceId, 'a different unit from the one at the scene');
  const extraAlert = (staff.alerts || []).find((a) => a.type === 'extra_ambulance');
  assert.equal(Boolean(extraAlert), true, 'the request is recorded as an alert');
  assert.match(extraAlert.text, /Extra ambulance requested/);
  assert.equal(Boolean((staff.apiLog || []).find((l) => l.call === 'extra ambulance')), true, 'and in the audit log');
  await multi.close();

  const single = await boot();
  await demoChain(single);
  const one = (await single.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(one.incident.extraAmbulance, false, 'the single-patient demo path is untouched');
  assert.equal(one.incident.extraAmbulanceId, null);
  assert.equal((one.alerts || []).some((a) => a.type === 'extra_ambulance'), false);
  await single.close();
  await env.close();
});



test('SERIOUS through the API: gate-failing hospital is ranked, not excluded, and carries the -35', async () => {
  const env = await boot();
  await demoChain(env, { eye: 4, verbal: 2, motor: 3, severeBleeding: false });
  const state = (await env.call('GET', '/state?role=dispatch', { role: 'dispatch' })).body;
  assert.equal(state.triage.severity, 'SERIOUS');
  const byId = Object.fromEntries(state.routing.evaluated.map((e) => [e.hospitalId, e]));
  // Sourced rows: arogya 90 - ETA 14x1.5=21 = 69. Metro 15 - 35 - 12 = -32. City 20 - 35 - 18 = -33.
  assert.equal(byId.arogya.score, 69);
  assert.equal(byId.metro.score, -32);
  assert.equal(byId.metro.eligible, true);
  assert.equal(state.routing.destination.hospitalId, 'arogya');
  assert.equal(state.routing.overrideOptions.length, 3, 'fresh hospitals only, stale District excluded');
  await env.close();
});
