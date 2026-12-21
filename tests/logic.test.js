'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/logic');

const H = 3600 * 1000;
const now = Date.now();
function hospital(over = {}) {
  return {
    id: 'h', name: 'H', etaMinutes: 10, traumaSurgeon: true, ct: true,
    surgeonBasis: 'documented', ctBasis: 'documented', icuBeds: 2, ventilators: 2,
    lastConfirmedAt: now - 0.2 * H, bloodStock: { 'O+': 6 }, ...over
  };
}

test('GCS bands: 3-8 CRITICAL, 9-12 SERIOUS, 13-15 MINOR', () => {
  assert.equal(L.computeTriage({ eye: 1, verbal: 1, motor: 1 }).severity, 'CRITICAL');
  assert.equal(L.computeTriage({ eye: 4, verbal: 2, motor: 2 }).severity, 'CRITICAL'); // 8
  assert.equal(L.computeTriage({ eye: 4, verbal: 2, motor: 3 }).severity, 'SERIOUS'); // 9
  assert.equal(L.computeTriage({ eye: 4, verbal: 4, motor: 4 }).severity, 'SERIOUS'); // 12
  assert.equal(L.computeTriage({ eye: 4, verbal: 4, motor: 5 }).severity, 'MINOR'); // 13
  assert.equal(L.computeTriage({ eye: 4, verbal: 5, motor: 6 }).severity, 'MINOR'); // 15
});

test('E3 V1 M2 = 6/15 CRITICAL', () => {
  const t = L.computeTriage({ eye: 3, verbal: 1, motor: 2 });
  assert.equal(t.score, 6);
  assert.equal(t.severity, 'CRITICAL');
  assert.equal(t.redFlagOverride, false);
});

test('red-flag override: GCS 15 + severe bleeding = CRITICAL', () => {
  const t = L.computeTriage({ eye: 4, verbal: 5, motor: 6, severeBleeding: true });
  assert.equal(t.score, 15);
  assert.equal(t.severity, 'CRITICAL');
  assert.equal(t.redFlagOverride, true);
  assert.deepEqual(t.redFlags, ['severe bleeding']);
});

test('red-flag override: GCS 15 + breathing difficulty = CRITICAL', () => {
  const t = L.computeTriage({ eye: 4, verbal: 5, motor: 6, breathingDifficulty: true });
  assert.equal(t.severity, 'CRITICAL');
  assert.equal(t.redFlagOverride, true);
});

test('inputs are clamped to valid ranges server-side', () => {
  const t = L.computeTriage({ eye: 99, verbal: -3, motor: 'x' });
  assert.equal(t.eye, 4);
  assert.equal(t.verbal, 1);
  assert.equal(t.motor, 1);
  assert.equal(t.score, 6);
});

test('Section 5.3: seed CRITICAL O+ scores are exactly 84, 76.5, 56, 15.5', () => {
  const hospitals = [
    hospital({ id: 'city', name: 'City General Hospital', etaMinutes: 5, traumaSurgeon: false, ct: false, icuBeds: 2, ventilators: 1, lastConfirmedAt: now - 0.4 * H, bloodStock: { 'O+': 2 } }),
    hospital({ id: 'metro', name: 'Metro Multispeciality', etaMinutes: 8, traumaSurgeon: true, ct: false, icuBeds: 4, ventilators: 3, lastConfirmedAt: now - 1.0 * H, bloodStock: { 'O+': 4 } }),
    hospital({ id: 'arogya', name: 'Arogya Trauma Centre', etaMinutes: 12, traumaSurgeon: true, ct: true, icuBeds: 3, ventilators: 4, lastConfirmedAt: now - 0.2 * H, bloodStock: { 'O+': 6 } }),
    hospital({ id: 'district', name: 'District Govt Hospital', etaMinutes: 15, traumaSurgeon: true, ct: true, icuBeds: 5, ventilators: 2, lastConfirmedAt: now - 7.5 * H, bloodStock: { 'O+': 8 } })
  ];
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true });
  const r = L.evaluateRouting(hospitals, tri, 'O+', now);
  const byId = Object.fromEntries(r.evaluated.map((e) => [e.hospitalId, e]));
  assert.equal(byId.arogya.score, 84);
  assert.equal(byId.district.score, 76.5);
  assert.equal(byId.metro.score, 56);
  assert.equal(byId.city.score, 15.5);
  assert.equal(r.destination.hospitalId, 'arogya');
  assert.equal(r.blocked, false);
  assert.equal(byId.city.gate, 'fail');
  assert.match(byId.city.gateReason, /no trauma surgeon, no CT/);
  assert.equal(byId.metro.gate, 'fail');
  assert.match(byId.metro.gateReason, /no CT/);
  assert.equal(byId.district.gate, 'fail');
  assert.match(byId.district.gateReason, /stale >6h/);
  assert.match(byId.arogya.breakdown, /surgeon \+40 \(evidenced\), CT \+30 \(evidenced\), ICU 3 \+15, ventilator \+5, O\+ blood 6u \+24, ETA 12m -30/);
});

test('SERIOUS soft gate is -35, not exclusion', () => {
  const tri = L.computeTriage({ eye: 4, verbal: 2, motor: 3 }); // 9 SERIOUS
  const capable = hospital({ id: 'a', etaMinutes: 10, bloodStock: { 'O+': 6 } });
  const noCt = hospital({ id: 'b', etaMinutes: 10, ct: false, bloodStock: { 'O+': 6 } });
  const r = L.evaluateRouting([capable, noCt], tri, 'O+', now);
  const byId = Object.fromEntries(r.evaluated.map((e) => [e.hospitalId, e]));
  // capable: 40+30+15+5+24 = 114 - 15 = 99. noCt: 40+15+5+24 = 84 - 35 - 15 = 34.
  assert.equal(byId.a.score, 99);
  assert.equal(byId.b.score, 34);
  assert.equal(byId.b.eligible, true, 'SERIOUS gate-failing hospital is penalised, not excluded');
  assert.equal(byId.b.gate, 'pass');
  assert.match(byId.b.breakdown, /-35/);
});

test('stale data: >2h and <=6h gets -25 and stays eligible; >6h excluded everywhere', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2 });
  const fresh = hospital({ id: 'fresh', lastConfirmedAt: now - 0.2 * H });
  const staleish = hospital({ id: 'staleish', etaMinutes: 12, lastConfirmedAt: now - 3 * H });
  const veryStale = hospital({ id: 'veryStale', etaMinutes: 5, lastConfirmedAt: now - 7 * H });
  const r = L.evaluateRouting([fresh, staleish, veryStale], tri, 'O+', now);
  const byId = Object.fromEntries(r.evaluated.map((e) => [e.hospitalId, e]));
  assert.equal(byId.staleish.score, 59); // capability 114 - stale 25 - ETA 12m x2.5 = 30
  assert.equal(byId.staleish.eligible, true);
  assert.equal(byId.staleish.gate, 'pass');
  assert.equal(byId.veryStale.eligible, false);
  assert.equal(byId.veryStale.gate, 'fail');
  assert.deepEqual(r.overrideOptions.map((o) => o.hospitalId), ['fresh', 'staleish'],
    'a >6h stale hospital never appears in the dispatcher override list');
});

test('boundaries are exact: 2h is not stale, 6h is not excluded, and SERIOUS stacks -35 with -25', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2 });
  const at2h = L.scoreHospital(hospital({ id: 'at2', lastConfirmedAt: now - 2 * H }), tri, 'O+', now);
  const justOver2h = L.scoreHospital(hospital({ id: 'over2', lastConfirmedAt: now - 2.0001 * H }), tri, 'O+', now);
  assert.equal(at2h.score - justOver2h.score, 25, 'exactly 2h takes no penalty, 2h plus a moment takes -25');
  const at6h = L.scoreHospital(hospital({ id: 'at6', lastConfirmedAt: now - 6 * H }), tri, 'O+', now);
  const over6h = L.scoreHospital(hospital({ id: 'over6', lastConfirmedAt: now - 6.0001 * H }), tri, 'O+', now);
  assert.equal(at6h.excluded, false, 'exactly 6h is still eligible');
  assert.equal(over6h.excluded, true, 'older than 6h is excluded');

  const serious = L.computeTriage({ eye: 3, verbal: 3, motor: 4 });
  assert.equal(serious.severity, 'SERIOUS');
  const softAndStale = L.scoreHospital(
    hospital({ id: 's', ct: false, lastConfirmedAt: now - 3 * H }), serious, 'O+', now);
  // surgeon 40 + ICU 15 + ventilator 5 + O+ 6u 24 = 84, -35 soft gate, -25 stale, -15 ETA 10m x1.5
  assert.equal(softAndStale.score, 9);
  assert.equal(softAndStale.gate, 'pass', 'SERIOUS is never excluded by a missing CT');
});

test('no hospitals at all is blocked, not a crash; ties are deterministic', () => {
  const tri = L.computeTriage({ eye: 1, verbal: 1, motor: 1 });
  const empty = L.evaluateRouting([], tri, 'O+', now);
  assert.equal(empty.blocked, true);
  assert.equal(empty.destination, null);
  assert.equal(empty.overrideOptions.length, 0);

  const a = hospital({ id: 'a', etaMinutes: 10 });
  const b = hospital({ id: 'b', etaMinutes: 10 });
  const r = L.evaluateRouting([a, b], tri, 'O+', now);
  assert.equal(r.destination.hospitalId, 'a', 'equal score and equal ETA breaks on input order, deterministically');
  const r2 = L.evaluateRouting([b, a], tri, 'O+', now);
  assert.equal(r2.destination.hospitalId, 'b');
});

test('CRITICAL hard gate filters before ranking: nearest gate-failing hospital never wins', () => {
  const tri = L.computeTriage({ eye: 1, verbal: 1, motor: 1 });
  const nearestNoCt = hospital({ id: 'near', etaMinutes: 2, ct: false });
  const fartherCapable = hospital({ id: 'far', etaMinutes: 20 });
  const r = L.evaluateRouting([nearestNoCt, fartherCapable], tri, 'O+', now);
  assert.equal(r.destination.hospitalId, 'far');
  assert.equal(r.evaluated.find((e) => e.hospitalId === 'near').score > r.destination.score, true,
    'the gate-failing hospital can outscore the destination and still never be chosen');
});

test('blocked when no hospital passes the hard gate', () => {
  const tri = L.computeTriage({ eye: 1, verbal: 1, motor: 1 });
  const noCt = hospital({ id: 'a', ct: false });
  const noSurgeon = hospital({ id: 'b', traumaSurgeon: false });
  const r = L.evaluateRouting([noCt, noSurgeon], tri, 'O+', now);
  assert.equal(r.blocked, true);
  assert.equal(r.destination, null);
  assert.match(r.blockedReason, /hard gate/);
});

test('ETA ceiling: a CRITICAL patient is not routed past 45 minutes without a human', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true }); // CRITICAL
  assert.equal(tri.severity, 'CRITICAL');
  const far = hospital({ id: 'far', etaMinutes: 79 });
  const near = hospital({ id: 'near', etaMinutes: 15, traumaSurgeon: false, ct: false }); // gate-fails for CRITICAL

  const r = L.evaluateRouting([far, near], tri, 'O+', now);
  assert.equal(r.blocked, true, 'the router refuses to choose past the ceiling');
  assert.equal(r.destination, null);
  assert.match(r.blockedReason, /ETA ceiling/);
  assert.equal(r.ceiling.minutes, 45);
  assert.equal(r.ceiling.exceeded, true);
  assert.equal(r.ceiling.bestCandidate.hospitalId, 'far');
  // The override list still carries the far hospital, so a dispatcher can choose it with a reason.
  assert.ok(r.overrideOptions.some((o) => o.hospitalId === 'far'));

  // Without the ceiling the same data routes as it used to: the corridor analysis can
  // keep its historical comparison by passing { etaCeiling: false }.
  const relaxed = L.evaluateRouting([far, near], tri, 'O+', now, { etaCeiling: false });
  assert.equal(relaxed.blocked, false);
  assert.equal(relaxed.destination.hospitalId, 'far');

  // SERIOUS is not governed by the golden hour, so it gets a wider ceiling rather than none.
  const serious = L.computeTriage({ eye: 4, verbal: 4, motor: 4 }); // 12 -> SERIOUS
  assert.equal(serious.severity, 'SERIOUS');
  const r2 = L.evaluateRouting([hospital({ id: 'far', etaMinutes: 79 })], serious, 'O+', now);
  assert.equal(r2.ceiling.minutes, 60);
  assert.equal(r2.blocked, true);
  const r3 = L.evaluateRouting([hospital({ id: 'mid', etaMinutes: 50 })], serious, 'O+', now);
  assert.equal(r3.blocked, false, '50 minutes is inside the SERIOUS ceiling');
});

test('the ETA ceiling removes a candidate; it does not veto the whole table', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true }); // CRITICAL, 45-min ceiling
  // The better-stocked hospital is 47 minutes away, past the ceiling. A lighter one is 45
  // minutes away, inside it. The router must take the one inside the ceiling rather than
  // stop: an out-of-reach hospital is not a reason to route nobody.
  const far = hospital({ id: 'far', etaMinutes: 47, bloodStock: { 'O+': 6 } });
  const near = hospital({ id: 'near', etaMinutes: 45, bloodStock: { 'O+': 0 } });

  const r = L.evaluateRouting([far, near], tri, 'O+', now);
  const farRow = r.evaluated.find((e) => e.hospitalId === 'far');
  const nearRow = r.evaluated.find((e) => e.hospitalId === 'near');
  assert.ok(farRow.score > nearRow.score, 'the far hospital still ranks higher on score');
  assert.equal(farRow.etaMinutes > r.ceiling.minutes, true, 'and it is past the ceiling');
  assert.equal(r.blocked, false, 'a nearer eligible hospital inside the ceiling is still a destination');
  assert.equal(r.destination.hospitalId, 'near');
  assert.equal(r.ceiling.exceeded, false);
  assert.equal(r.ceiling.bestCandidate.hospitalId, 'near');
  assert.ok(r.overrideOptions.some((o) => o.hospitalId === 'far'), 'the far one stays available for a reasoned override');

  // Every eligible hospital past the ceiling is still a stop, with the top-ranked named.
  const r2 = L.evaluateRouting([hospital({ id: 'far', etaMinutes: 79 })], tri, 'O+', now);
  assert.equal(r2.blocked, true);
  assert.equal(r2.ceiling.exceeded, true);
  assert.match(r2.blockedReason, /79 min away/);
});

test('a capability marked yes with no evidence basis earns nothing and cannot pass the gate', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true }); // CRITICAL
  // "assumption" was a second label for no evidence, and it used to score +40 and pass the
  // gate. There is no assumed path now: it behaves like unverified.
  const assumed = hospital({ id: 'assumed', etaMinutes: 10, surgeonBasis: 'assumption', ctBasis: 'assumption' });
  const noBasis = hospital({ id: 'nobasis', etaMinutes: 12, surgeonBasis: undefined, ctBasis: undefined });
  const evidenced = hospital({ id: 'evidenced', etaMinutes: 40 });

  const r = L.evaluateRouting([assumed, noBasis, evidenced], tri, 'O+', now);
  const row = (id) => r.evaluated.find((e) => e.hospitalId === id);
  assert.equal(row('assumed').gate, 'fail', 'an assumed capability does not pass the gate');
  assert.match(row('assumed').breakdown, /no evidence basis: not scored/);
  assert.equal(/\+40/.test(row('assumed').breakdown), false, 'and it earns no surgeon points');
  assert.equal(row('nobasis').gate, 'fail', 'a yes with no stated basis is not evidence either');
  assert.equal(r.destination.hospitalId, 'evidenced', 'the only evidenced hospital is the destination');
});

test('unverified capability fails the CRITICAL gate and never claims absence', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true }); // CRITICAL
  const unverified = hospital({ id: 'unverified', ct: 'unverified', etaMinutes: 20 });
  const r = L.evaluateRouting([unverified], tri, 'O+', now);

  assert.equal(r.blocked, true, 'we cannot vouch for the CT, so it does not pass a CRITICAL gate');
  const row = r.evaluated[0];
  assert.equal(row.ctState, 'unverified');
  assert.equal(row.gate, 'fail');
  assert.match(row.gateReason, /unverified/i);
  assert.equal(/no CT/i.test(row.gateReason), false, 'unverified must never read as absent');
  assert.equal(typeof row.score, 'number', 'it still carries a score');
  assert.ok(r.overrideOptions.some((o) => o.hospitalId === 'unverified'), 'a dispatcher can still choose it');

  const confirmed = L.evaluateRouting([hospital({ id: 'confirmed', ct: 'yes', etaMinutes: 20 })], tri, 'O+', now);
  assert.equal(confirmed.blocked, false, 'a confirmed CT passes the same gate');

  const absent = L.evaluateRouting([hospital({ id: 'absent', ct: 'no', etaMinutes: 20 })], tri, 'O+', now);
  assert.match(absent.evaluated[0].gateReason, /no CT/);
});

test('ATMIST is derived from triage, never hard-coded', () => {
  const tri = L.computeTriage({ eye: 3, verbal: 1, motor: 2, severeBleeding: true, noHelmetOrSeatbelt: true });
  const atmist = L.buildAtmist({
    incident: { patientAge: 'not collected (demo)', detectedAt: now, mechanism: 'two-wheeler crash (simulated)', guideStepsDone: 3 },
    triage: tri, destination: { name: 'Arogya Trauma Centre' }, etaMinutes: 12
  });
  assert.equal(atmist.A_age, 'not collected (demo)');
  assert.equal(atmist.M_mechanism, 'two-wheeler crash (simulated)');
  assert.match(atmist.S_signs, /GCS-style 6\/15 \(E3 V1 M2\)/);
  assert.match(atmist.I_injuries, /Severe external bleeding/);
  assert.match(atmist.I_injuries, /head injury/);
  assert.match(atmist.T_treatment, /3 of 4/);
  assert.equal(atmist.destination, 'Arogya Trauma Centre');
  assert.equal(atmist.etaMinutes, 12);
});
