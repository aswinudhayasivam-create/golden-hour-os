'use strict';
// Pure domain logic: GCS-style triage, Right Hospital Router, ATMIST derivation.
// Section 5 and Section 4 of the master specification. Mirrors the frontend's pure modules.

const HOUR_MS = 3600 * 1000;
const STALE_PENALTY_HOURS = 2;
const STALE_EXCLUDE_HOURS = 6;

const CRITICAL = 'CRITICAL';
const SERIOUS = 'SERIOUS';
const MINOR = 'MINOR';

const BLOOD_GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

function clampInt(value, lo, hi, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

function bandFor(score) {
  if (score <= 8) return CRITICAL;
  if (score <= 12) return SERIOUS;
  return MINOR;
}

// 5.1 GCS-style triage. Inputs clamped server-side to valid ranges.
function computeTriage(input = {}) {
  const eye = clampInt(input.eye, 1, 4, 1);
  const verbal = clampInt(input.verbal, 1, 5, 1);
  const motor = clampInt(input.motor, 1, 6, 1);
  const severeBleeding = Boolean(input.severeBleeding);
  const breathingDifficulty = Boolean(input.breathingDifficulty);
  const multiplePatients = Boolean(input.multiplePatients);
  const noHelmetOrSeatbelt = Boolean(input.noHelmetOrSeatbelt);

  const score = eye + verbal + motor;
  const redFlags = [];
  if (severeBleeding) redFlags.push('severe bleeding');
  if (breathingDifficulty) redFlags.push('breathing difficulty');
  if (multiplePatients) redFlags.push('multiple patients');
  if (noHelmetOrSeatbelt) redFlags.push('no helmet/seatbelt');

  // Rule 3: severe bleeding OR breathing difficulty forces CRITICAL whatever the GCS number says.
  const redFlagOverride = severeBleeding || breathingDifficulty;
  const severity = redFlagOverride ? CRITICAL : bandFor(score);

  return {
    eye, verbal, motor, score, severity, redFlags, redFlagOverride,
    extraAmbulance: multiplePatients,
    answers: {
      eye, verbal, motor, severeBleeding, breathingDifficulty, multiplePatients, noHelmetOrSeatbelt
    }
  };
}

function staleHoursAt(lastConfirmedAt, now) {
  const age = (now - Number(lastConfirmedAt)) / HOUR_MS;
  return age < 0 ? 0 : age;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// 5.2 capability + penalties for one hospital. Returns score, gate result and breakdown.
function scoreHospital(hospital, triage, bloodGroup, now) {
  const ageHours = staleHoursAt(hospital.lastConfirmedAt, now);
  const stale = ageHours > STALE_PENALTY_HOURS;
  const excluded = ageHours > STALE_EXCLUDE_HOURS;
  const units = Number((hospital.bloodStock && hospital.bloodStock[bloodGroup]) || 0);
  const bloodPoints = Math.min(24, units * 4);

  const parts = [];
  let capability = 0;
  if (hospital.traumaSurgeon) { capability += 40; parts.push('surgeon +40'); }
  if (hospital.ct) { capability += 30; parts.push('CT +30'); }
  if (hospital.icuBeds > 0) { capability += 15; parts.push(`ICU ${hospital.icuBeds} +15`); }
  if (hospital.ventilators > 0) { capability += 5; parts.push(`ventilator +5`); }
  if (bloodPoints > 0) { capability += bloodPoints; parts.push(`${bloodGroup} blood ${units}u +${bloodPoints}`); }
  if (parts.length === 0) parts.push('no capability points');

  const severity = triage.severity;
  const missingSurgeon = !hospital.traumaSurgeon;
  const missingCt = !hospital.ct;

  // Rule 4: SERIOUS soft gate is a -35 penalty, never exclusion.
  if (severity === SERIOUS && (missingSurgeon || missingCt)) {
    parts.push('soft gate (missing surgeon/CT) -35');
  }
  // Rule 5: data older than 2h and not older than 6h gets -25.
  if (stale && !excluded) {
    parts.push(`data stale ${ageHours.toFixed(1)}h -25`);
  }

  const etaMultiplier = severity === CRITICAL ? 2.5 : 1.5;
  const etaPenalty = hospital.etaMinutes * etaMultiplier;
  parts.push(`ETA ${hospital.etaMinutes}m -${round2(etaPenalty)}`);

  let score = capability;
  if (severity === SERIOUS && (missingSurgeon || missingCt)) score -= 35;
  if (stale && !excluded) score -= 25;
  score -= etaPenalty;
  score = round2(score);

  // Gate result. CRITICAL: surgeon + CT is a filter (rule 1). Others: only the stale exclusion.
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
    else if (severity === SERIOUS && (missingSurgeon || missingCt)) {
      gateReason = `Soft gate: ${missingCt ? 'no CT' : 'no trauma surgeon'} (-35 applied)`;
    } else gateReason = 'Eligible';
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
    breakdown: parts.join(', '),
    x: hospital.x,
    y: hospital.y
  };
}

// 5.2 router: filter, then rank. Returns destination, blocked, evaluated and override options.
function evaluateRouting(hospitals, triage, bloodGroup, now = Date.now()) {
  const evaluated = hospitals.map((h) => scoreHospital(h, triage, bloodGroup, now));
  const eligible = evaluated.filter((e) => e.eligible);
  // Rank by score, then by the shorter ETA on a tie.
  eligible.sort((a, b) => (b.score - a.score) || (a.etaMinutes - b.etaMinutes));
  const destination = eligible.length ? eligible[0] : null;

  // Rule 6: the override list is every FRESH hospital, including gate-failing ones. >6h stale never appears.
  const overrideOptions = evaluated
    .filter((e) => !e.excluded)
    .sort((a, b) => (a.etaMinutes - b.etaMinutes))
    .map((e) => ({
      hospitalId: e.hospitalId,
      name: e.name,
      etaMinutes: e.etaMinutes,
      score: e.score,
      gate: e.gate,
      gateReason: e.gateReason
    }));

  const blocked = !destination;
  let blockedReason = null;
  if (blocked) {
    blockedReason = triage.severity === CRITICAL
      ? 'No hospital passes the CRITICAL hard gate (trauma surgeon + CT) with data younger than 6h.'
      : 'No hospital has capability data younger than 6h.';
  }

  return {
    blocked,
    destination: destination
      ? { hospitalId: destination.hospitalId, name: destination.name, etaMinutes: destination.etaMinutes, score: destination.score }
      : null,
    evaluated,
    overrideOptions,
    blockedReason
  };
}

// Nearest fresh (<=6h) hospital, used by the escalation auto-default. Rule 7.
function nearestFresh(hospitals, now = Date.now()) {
  const fresh = hospitals
    .filter((h) => staleHoursAt(h.lastConfirmedAt, now) <= STALE_EXCLUDE_HOURS)
    .sort((a, b) => a.etaMinutes - b.etaMinutes);
  return fresh.length ? fresh[0] : null;
}

function formatTimeIST(epochMs) {
  const d = new Date(epochMs + 5.5 * HOUR_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} IST`;
}

// ATMIST fields derived from triage answers, never hard-coded (Section 10).
function buildAtmist({ incident, triage, destination, etaMinutes, now = Date.now() }) {
  const redFlags = (triage && triage.redFlags) || [];
  const injuries = [];
  if (redFlags.includes('severe bleeding')) injuries.push('Severe external bleeding');
  if (redFlags.includes('breathing difficulty')) injuries.push('Breathing difficulty');
  if (redFlags.includes('no helmet/seatbelt')) injuries.push('Possible head injury (no helmet/seatbelt)');
  if (redFlags.includes('multiple patients')) injuries.push('Multiple patients at scene');
  if (injuries.length === 0) injuries.push('No red flag reported');

  const guideSteps = Number(incident.guideStepsDone || 0);
  const treatment = guideSteps > 0
    ? `First-aid guide ${guideSteps}/4 steps completed; direct pressure on bleeding (bystander)`
    : 'Not known (guide steps not reported)';

  return {
    A_age: incident.patientAge || 'Not known',
    T_timeOfInjury: incident.detectedAt ? formatTimeIST(incident.detectedAt) : 'Not known',
    M_mechanism: incident.mechanism || 'Not known',
    I_injuries: injuries.join('; '),
    S_signs: triage
      ? `GCS-style ${triage.score}/15 (E${triage.eye} V${triage.verbal} M${triage.motor}); ${redFlags.length ? redFlags.join(', ') : 'no red flags'}`
      : 'Not known',
    T_treatment: treatment,
    destination: destination ? destination.name : 'PENDING',
    etaMinutes: etaMinutes == null ? null : etaMinutes,
    bloodGroup: incident.bloodGroup || 'Not known',
    allergyWarning: incident.allergyWarning || 'None recorded'
  };
}

module.exports = {
  CRITICAL, SERIOUS, MINOR, BLOOD_GROUPS,
  STALE_PENALTY_HOURS, STALE_EXCLUDE_HOURS,
  computeTriage, bandFor, scoreHospital, evaluateRouting, nearestFresh,
  staleHoursAt, buildAtmist, formatTimeIST, clampInt
};
