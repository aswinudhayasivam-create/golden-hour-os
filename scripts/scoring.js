'use strict';
// A parameterised copy of the capability score in src/logic.js.
//
// Why a copy: the app hard-codes its weights, so a weight cannot be varied without
// editing the app. This module takes the weights as an argument. With APP_DEFAULT it
// reproduces src/logic.js exactly, and scripts/weight_sensitivity.js asserts that
// equality against the real scoreHospital before using it, so no result here depends
// on a re-implementation that has quietly drifted.
//
// What changed against the app, and only when a caller asks for it:
//   bloodMode 'presence' scores whether a blood bank exists, not how many units of the
//   patient's group are on the shelf. The state publishes the first and not the second.

const HOUR_MS = 3600 * 1000;
const STALE_PENALTY_HOURS = 2;
const STALE_EXCLUDE_HOURS = 6;
const CRITICAL = 'CRITICAL';
const SERIOUS = 'SERIOUS';

// Exactly the numbers in src/logic.js, so this file can be checked against it.
const APP_DEFAULT = Object.freeze({
  surgeon: 40,
  ct: 30,
  icu: 15,
  ventilator: 5,
  bloodPerUnit: 4,
  bloodCap: 24,
  bloodMode: 'units',
  bloodPresent: 8,
  etaMultiplierCritical: 2.5,
  etaMultiplierOther: 1.5,
  stalePenalty: 25,
  seriousSoftGate: 35
});

// The router needs a boolean. The sources do not give one: for most fields they evidence
// nothing either way. These are the RUN ASSUMPTIONS, stated as assumptions. A hospital whose
// record does not evidence a capability is scored as not having it, which is the conservative
// reading and the one the gate exists to make visible. Not evidenced is not absent.
const RUN_ASSUMED = {
  city: { traumaSurgeon: true, ct: true },
  metro: { traumaSurgeon: false, ct: false },
  district: { traumaSurgeon: true, ct: true }
};

function round2(n) { return Math.round(n * 100) / 100; }

function staleHoursAt(lastConfirmedAt, now) {
  const age = (now - Number(lastConfirmedAt)) / HOUR_MS;
  return age < 0 ? 0 : age;
}

function scoreHospital(hospital, triage, bloodGroup, now, weights) {
  const w = weights || APP_DEFAULT;
  const ageHours = staleHoursAt(hospital.lastConfirmedAt, now);
  const stale = ageHours > STALE_PENALTY_HOURS;
  const excluded = ageHours > STALE_EXCLUDE_HOURS;
  const units = Number((hospital.bloodStock && hospital.bloodStock[bloodGroup]) || 0);
  const bloodPoints = w.bloodMode === 'presence'
    ? (hospital.bloodBank ? w.bloodPresent : 0)
    : Math.min(w.bloodCap, units * w.bloodPerUnit);

  const parts = [];
  let capability = 0;
  if (hospital.traumaSurgeon) { capability += w.surgeon; parts.push(`surgeon +${w.surgeon}`); }
  if (hospital.ct) { capability += w.ct; parts.push(`CT +${w.ct}`); }
  if (hospital.icuBeds > 0) { capability += w.icu; parts.push(`ICU ${hospital.icuBeds} +${w.icu}`); }
  if (hospital.ventilators > 0) { capability += w.ventilator; parts.push(`ventilator +${w.ventilator}`); }
  if (bloodPoints > 0) {
    capability += bloodPoints;
    parts.push(w.bloodMode === 'presence' ? `blood bank +${bloodPoints}` : `${bloodGroup} blood ${units}u +${bloodPoints}`);
  }
  if (parts.length === 0) parts.push('no capability points');

  const severity = triage.severity;
  const missingSurgeon = !hospital.traumaSurgeon;
  const missingCt = !hospital.ct;

  if (severity === SERIOUS && (missingSurgeon || missingCt)) parts.push(`soft gate (missing surgeon/CT) -${w.seriousSoftGate}`);
  if (stale && !excluded) parts.push(`data stale ${ageHours.toFixed(1)}h -${w.stalePenalty}`);

  const etaMultiplier = severity === CRITICAL ? w.etaMultiplierCritical : w.etaMultiplierOther;
  const etaPenalty = hospital.etaMinutes * etaMultiplier;
  parts.push(`ETA ${hospital.etaMinutes}m -${round2(etaPenalty)}`);

  let score = capability;
  if (severity === SERIOUS && (missingSurgeon || missingCt)) score -= w.seriousSoftGate;
  if (stale && !excluded) score -= w.stalePenalty;
  score -= etaPenalty;
  score = round2(score);

  let eligible;
  let gate;
  let gateReason;
  if (severity === CRITICAL) {
    eligible = !missingSurgeon && !missingCt && !excluded;
    gate = eligible ? 'pass' : 'fail';
    if (excluded) gateReason = `Excluded: data stale >6h (${ageHours.toFixed(1)}h old)`;
    else if (missingSurgeon && missingCt) gateReason = 'Hard gate FAIL: no trauma surgeon, no CT';
    else if (missingCt) gateReason = 'Hard gate FAIL: no CT';
    else if (missingSurgeon) gateReason = 'Hard gate FAIL: no trauma surgeon';
    else gateReason = 'Eligible';
  } else {
    eligible = !excluded;
    gate = eligible ? 'pass' : 'fail';
    if (excluded) gateReason = `Excluded: data stale >6h (${ageHours.toFixed(1)}h old)`;
    else if (severity === SERIOUS && (missingSurgeon || missingCt)) gateReason = `Soft gate: ${missingCt ? 'no CT' : 'no trauma surgeon'} (-${w.seriousSoftGate} applied)`;
    else gateReason = 'Eligible';
  }

  return {
    hospitalId: hospital.id,
    name: hospital.name,
    etaMinutes: hospital.etaMinutes,
    score,
    gate,
    gateReason,
    eligible,
    excluded,
    staleHours: Math.round(ageHours * 10) / 10,
    breakdown: parts.join(', ')
  };
}

// Optional ETA ceiling, off by default. The app added one on 21 December 2026
// (45 minutes CRITICAL, 60 SERIOUS, 90 MINOR): past it the destination stays PENDING.
// The corridor comparison in docs/ is published WITHOUT the ceiling, because a ceiling
// turns a comparison of destinations into a count of refusals; the blocked count is
// reported alongside it. Turn it on with { etaCeiling: true }.
const ETA_CEILING = { CRITICAL: 45, SERIOUS: 60, MINOR: 90 };

function evaluateRouting(hospitals, triage, bloodGroup, now, weights, options) {
  const opts = options || {};
  const evaluated = hospitals.map((h) => scoreHospital(h, triage, bloodGroup, now, weights));
  const eligible = evaluated.filter((e) => e.eligible);
  eligible.sort((a, b) => (b.score - a.score) || (a.etaMinutes - b.etaMinutes));
  let destination = eligible.length ? eligible[0] : null;
  let ceilingBlocked = false;
  if (destination && opts.etaCeiling) {
    const ceiling = ETA_CEILING[triage.severity] || ETA_CEILING.MINOR;
    if (destination.etaMinutes > ceiling) { destination = null; ceilingBlocked = true; }
  }
  return {
    blocked: !destination,
    ceilingBlocked,
    destination: destination
      ? { hospitalId: destination.hospitalId, name: destination.name, etaMinutes: destination.etaMinutes, score: destination.score }
      : null,
    evaluated
  };
}

module.exports = { APP_DEFAULT, RUN_ASSUMED, scoreHospital, evaluateRouting, staleHoursAt, CRITICAL, SERIOUS, STALE_PENALTY_HOURS, STALE_EXCLUDE_HOURS };
