'use strict';
// Pure domain logic: GCS-style triage, Right Hospital Router, ATMIST derivation.
// Section 5 and Section 4 of the master specification. Mirrors the frontend's pure modules.

const HOUR_MS = 3600 * 1000;
const STALE_PENALTY_HOURS = 2;
const STALE_EXCLUDE_HOURS = 6;

// The freshness window against the confirmation interval. A facility confirms its own
// capability at shift change and again at a mid-shift check, so no two confirmations are
// more than four hours apart and a row can never age past this window while the facility is
// open. That is what keeps the six-hour rule from emptying the table: without the mid-shift
// check, an eight-hour shift leaves two hours where every row is excluded and a CRITICAL
// patient routes to nothing. The window is the rule; the confirmation protocol is what
// makes it safe.

// 5.2b ETA ceiling: a hard limit on the transport leg, not a preference.
// Basis: the golden hour is the accepted window for definitive care after major trauma
// (ATLS treats the first hour after injury as the decisive one). Scene time and hospital
// handover come out of that hour, so a CRITICAL patient whose only eligible destination is
// more than 45 minutes away by road cannot reach definitive care inside it. Past the
// ceiling the router stops choosing and hands the decision to a human: the destination
// stays PENDING, dispatch must override with a recorded reason (the override path already
// requires one) or escalate, and the escalation default is the labelled
// stabilise-then-transfer choice. SERIOUS and MINOR are not governed by the same hour, so
// they get wider ceilings rather than none.
const ETA_CEILING_MINUTES = { CRITICAL: 45, SERIOUS: 60, MINOR: 90 };

function etaCeilingFor(severity) {
  return ETA_CEILING_MINUTES[severity] == null ? ETA_CEILING_MINUTES.SERIOUS : ETA_CEILING_MINUTES[severity];
}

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

// 5.2a Capability values are three-state: 'yes', 'no' and 'unverified'.
// 'unverified' means no public confirmation was found either way, which is not the same as
// 'no': a notice that does not list a scanner does not say the hospital lacks one. The gate
// treats unverified as not-passed for a CRITICAL patient - we cannot vouch for the one thing
// the injury needs - but every reason string says "unverified", never "absent", and the
// facility stays in the table with its score so a dispatcher can override with a reason.
const CAPABILITY_STATES = ['yes', 'no', 'unverified'];

function capabilityState(value) {
  if (value === true || value === 1 || value === 'yes') return 'yes';
  if (value === 'unverified') return 'unverified';
  return 'no';
}

// 5.2 capability + penalties for one hospital. Returns score, gate result and breakdown.
function scoreHospital(hospital, triage, bloodGroup, now) {
  const surgeonState = capabilityState(hospital.traumaSurgeon);
  const ctState = capabilityState(hospital.ct);
  const ageHours = staleHoursAt(hospital.lastConfirmedAt, now);
  const stale = ageHours > STALE_PENALTY_HOURS;
  const excluded = ageHours > STALE_EXCLUDE_HOURS;
  const units = Number((hospital.bloodStock && hospital.bloodStock[bloodGroup]) || 0);
  const bloodPoints = Math.min(24, units * 4);

  const parts = [];
  let capability = 0;
  // A capability is evidence only when the record says where it came from: the value 'yes'
  // with a basis of 'documented' (a cited public source) or 'facility confirmation' (the
  // facility itself confirmed it in this session). There is no assumed path. A run
  // assumption earns no points and cannot pass the gate, because an assumption is exactly
  // what the gate exists to stop; a 'yes' with no stated basis is treated the same way. If
  // someone reintroduces an assumed value, it fails in the safe direction instead of
  // silently outranking an unverified row.
  const EVIDENCE_BASES = ['documented', 'facility confirmation'];
  const evidencedSurgeon = surgeonState === 'yes' && EVIDENCE_BASES.includes(hospital.surgeonBasis);
  const evidencedCt = ctState === 'yes' && EVIDENCE_BASES.includes(hospital.ctBasis);
  const unevidencedSurgeon = surgeonState === 'yes' && !evidencedSurgeon;
  const unevidencedCt = ctState === 'yes' && !evidencedCt;
  if (evidencedSurgeon) { capability += 40; parts.push('surgeon +40 (evidenced)'); }
  else if (unevidencedSurgeon) parts.push('surgeon marked yes, no evidence basis: not scored');
  if (evidencedCt) { capability += 30; parts.push('CT +30 (evidenced)'); }
  else if (unevidencedCt) parts.push('CT marked yes, no evidence basis: not scored');
  if (hospital.icuBeds > 0) { capability += 15; parts.push(`ICU ${hospital.icuBeds} +15`); }
  if (hospital.ventilators > 0) { capability += 5; parts.push(`ventilator +5`); }
  if (bloodPoints > 0) { capability += bloodPoints; parts.push(`${bloodGroup} blood ${units}u +${bloodPoints}`); }
  else if (hospital.bloodStockPublished === false) parts.push('blood stock not published');
  if (parts.length === 0) parts.push('no capability points');

  const severity = triage.severity;
  // "missing" is anything the gate cannot vouch for: unverified, no, or a yes with no
  // evidence basis behind it.
  const missingSurgeon = !evidencedSurgeon;
  const missingCt = !evidencedCt;
  const unverifiedSurgeon = surgeonState === 'unverified' || unevidencedSurgeon;
  const unverifiedCt = ctState === 'unverified' || unevidencedCt;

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
    else if (missingSurgeon && missingCt) {
      gateReason = `Hard gate FAIL: ${unverifiedSurgeon ? 'trauma surgeon unverified' : 'no trauma surgeon'}, ${unverifiedCt ? 'CT unverified' : 'no CT'}`;
    } else if (missingCt) gateReason = `Hard gate FAIL: ${unverifiedCt ? 'CT unverified - no public confirmation' : 'no CT'}`;
    else if (missingSurgeon) gateReason = `Hard gate FAIL: ${unverifiedSurgeon ? 'trauma surgeon unverified - no public confirmation' : 'no trauma surgeon'}`;
    else gateReason = 'Eligible - capability evidenced by public record';
  } else {
    eligible = !excluded;
    gate = eligible ? 'pass' : 'fail';
    if (excluded) gateReason = `Excluded: data stale >6h (${ageHours.toFixed(1)}h old)`;
    else if (severity === SERIOUS && (missingSurgeon || missingCt)) {
      const which = missingCt
        ? (unverifiedCt ? 'CT unverified - no public confirmation' : 'no CT')
        : (unverifiedSurgeon ? 'trauma surgeon unverified - no public confirmation' : 'no trauma surgeon');
      gateReason = `Soft gate: ${which} (-35 applied)`;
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
    ctState,
    surgeonState,
    excluded,
    staleHours: Math.round(ageHours * 10) / 10,
    breakdown: parts.join(', '),
    x: hospital.x,
    y: hospital.y
  };
}

// 5.2 router: filter, then rank. Returns destination, blocked, evaluated and override options.
function evaluateRouting(hospitals, triage, bloodGroup, now = Date.now(), opts = {}) {
  const evaluated = hospitals.map((h) => scoreHospital(h, triage, bloodGroup, now));
  const eligible = evaluated.filter((e) => e.eligible);
  // Rank by score, then by the shorter ETA on a tie.
  eligible.sort((a, b) => (b.score - a.score) || (a.etaMinutes - b.etaMinutes));
  const nearestEligible = eligible.length
    ? eligible.slice().sort((a, b) => (a.etaMinutes - b.etaMinutes) || (b.score - a.score))[0]
    : null;

  // Rule 1b: the ETA ceiling filters the candidates BEFORE ranking. A hospital past the
  // ceiling cannot be the destination, but one inside it still can, even when the
  // top-scoring hospital is outside: the ceiling removes a candidate, it does not veto the
  // whole table. Only when every eligible hospital is past the ceiling does the router stop
  // and hand the choice to a human with the reason on screen.
  const ceilingMinutes = etaCeilingFor(triage.severity);
  const ceilingApplies = opts.etaCeiling !== false;
  const withinCeiling = ceilingApplies ? eligible.filter((e) => e.etaMinutes <= ceilingMinutes) : eligible;
  const topRanked = eligible.length ? eligible[0] : null;
  const best = withinCeiling.length ? withinCeiling[0] : null;
  const ceilingExceeded = Boolean(ceilingApplies && !best && topRanked);
  const destination = best;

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
    if (ceilingExceeded) {
      blockedReason = `ETA ceiling: the best eligible hospital (${topRanked.name}) is ${topRanked.etaMinutes} min away, `
        + `over the ${ceilingMinutes}-minute ceiling for ${triage.severity}.`
        + (nearestEligible && nearestEligible.hospitalId !== topRanked.hospitalId
          ? ` The nearest eligible hospital is ${nearestEligible.name} at ${nearestEligible.etaMinutes} min.`
          : '')
        + ' Stabilise-then-transfer needs a dispatcher override with a recorded reason, or escalation.';
    } else if (triage.severity === CRITICAL) {
      blockedReason = 'No hospital passes the CRITICAL hard gate (trauma surgeon + CT) with data younger than 6h.';
    } else {
      blockedReason = 'No hospital has capability data younger than 6h.';
    }
  }

  return {
    blocked,
    destination: destination
      ? { hospitalId: destination.hospitalId, name: destination.name, etaMinutes: destination.etaMinutes, score: destination.score }
      : null,
    evaluated,
    overrideOptions,
    blockedReason,
    ceiling: {
      minutes: ceilingMinutes,
      applied: ceilingApplies,
      exceeded: ceilingExceeded,
      // The chosen candidate when one is inside the ceiling, otherwise the top-ranked
      // hospital that the ceiling removed.
      bestCandidate: (best || topRanked)
        ? { hospitalId: (best || topRanked).hospitalId, name: (best || topRanked).name, etaMinutes: (best || topRanked).etaMinutes, score: (best || topRanked).score, gate: (best || topRanked).gate }
        : null,
      nearestEligible: nearestEligible
        ? { hospitalId: nearestEligible.hospitalId, name: nearestEligible.name, etaMinutes: nearestEligible.etaMinutes }
        : null
    }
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

  // T is only what the bystander actually ticked. The guide steps are self-reported
  // checkboxes, so the card reports the count and nothing inferred from it: no
  // "direct pressure applied" claim unless the bystander said so.
  const guideSteps = Number(incident.guideStepsDone || 0);
  const treatment = guideSteps > 0
    ? `Bystander ticked ${guideSteps} of 4 first-aid guide steps (self-reported)`
    : 'Not reported (bystander ticked no guide steps)';

  return {
    A_age: incident.patientAge || 'Not reported',
    T_timeOfInjury: incident.detectedAt ? formatTimeIST(incident.detectedAt) : 'Not known',
    M_mechanism: incident.mechanism || 'Not known',
    I_injuries: injuries.join('; '),
    S_signs: triage
      ? `GCS-style ${triage.score}/15 (E${triage.eye} V${triage.verbal} M${triage.motor}); ${redFlags.length ? redFlags.join(', ') : 'no red flags'}`
      : 'Not known',
    T_treatment: treatment,
    destination: destination ? destination.name : 'PENDING',
    etaMinutes: etaMinutes == null ? null : etaMinutes,
    bloodGroup: incident.bloodGroup
      ? `${incident.bloodGroup} (assumed for this demo, not measured)`
      : 'Not known',
    allergyWarning: 'None recorded (this demo has no Medical ID)',
    // Every field above that is not a measurement says so here, so a receiving team
    // reading the card cannot mistake a seeded or assumed value for a reported one.
    provenance: {
      incident: 'synthetic demo incident',
      age: 'not collected',
      bloodGroup: incident.bloodGroup ? 'assumed, not measured' : 'unknown',
      allergy: 'no source (no Medical ID in this demo)',
      treatment: 'bystander self-report',
      times: 'demo clock, x30'
    }
  };
}

module.exports = {
  CRITICAL, SERIOUS, MINOR, BLOOD_GROUPS, CAPABILITY_STATES, capabilityState,
  STALE_PENALTY_HOURS, STALE_EXCLUDE_HOURS, ETA_CEILING_MINUTES, etaCeilingFor,
  computeTriage, bandFor, scoreHospital, evaluateRouting, nearestFresh,
  staleHoursAt, buildAtmist, formatTimeIST, clampInt
};
