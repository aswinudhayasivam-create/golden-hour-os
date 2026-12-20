'use strict';
// Does the destination survive the weights? A sensitivity analysis for the router.
//
// METHOD
//   1. Check the parameterised scorer in scripts/scoring.js against the app's own
//      scoreHospital in src/logic.js, at the app's default weights, for every corridor
//      point and every facility. If any score or gate result differs, this script stops.
//   2. One weight at a time: move it across the range docs/scoring-weights.md defends,
//      and count how many of the 120 corridor points change destination.
//   3. All weights together: 2000 draws, each weight sampled uniformly from its range,
//      counting how often the destination changes, and how often it lands on a hospital
//      that fails the CRITICAL gate (which the gate makes impossible, so the count is a
//      check on the analysis itself).
//
// Run:  node scripts/weight_sensitivity.js
// Writes: data/weight_sensitivity.csv
// Prints: the table the deck quotes.

const fs = require('node:fs');
const path = require('node:path');
const { scoreHospital, evaluateRouting, APP_DEFAULT, RUN_ASSUMED } = require('./scoring');
const appLogic = require('../src/logic');

const DATA = path.join(__dirname, '..', 'data');
const GATE_CSV = path.join(DATA, 'corridor_gate_real.csv');
const MATRIX_CSV = path.join(DATA, 'osrm_matrix_real.csv');
const CAPABILITY_CSV = path.join(DATA, 'capability_sourced.csv');
const OUT_CSV = path.join(DATA, 'weight_sensitivity.csv');
const NOW = Date.parse('2026-12-21T00:00:00+05:30');
const DRAWS = 2000;
const SEED = 20261221;

// Defensible ranges, with the reason each range is where it is. docs/scoring-weights.md
// carries the sources.
const RANGES = {
  surgeon: [15, 40],
  ct: [12, 30],
  icu: [4, 15],
  ventilator: [2, 6],
  bloodPerUnit: [2, 8],
  etaMultiplierCritical: [1.0, 3.0],
  stalePenalty: [5, 25],
  seriousSoftGate: [15, 40]
};

function readCsv(file) {
  const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const header = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).filter((l) => l.trim()).map((line) => {
    const cells = [];
    let cur = '';
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') { quoted = !quoted; continue; }
      if (ch === ',' && !quoted) { cells.push(cur); cur = ''; continue; }
      cur += ch;
    }
    cells.push(cur);
    const row = {};
    header.forEach((k, i) => { row[k] = (cells[i] || '').trim(); });
    return row;
  });
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function facilitiesFor(point, matrixById) {
  const rows = readCsv(CAPABILITY_CSV);
  const m = matrixById[point.point_id];
  return rows.map((r) => {
    const hasBloodBank = r.blood_bank === 'yes';
    const assumed = RUN_ASSUMED[r.hospital_id] || {};
    return {
      id: r.hospital_id,
      name: r.name,
      etaMinutes: m[`${r.hospital_id}_duration_s`] / 60,
      traumaSurgeon: assumed.traumaSurgeon === true,
      ct: assumed.ct === true,
      icuBeds: r.icu_beds === 'unknown' ? 1 : Number(r.icu_beds),
      ventilators: r.ventilators === 'unknown' ? 1 : Number(r.ventilators),
      bloodStock: { 'O+': hasBloodBank ? 6 : 0 },
      bloodBank: hasBloodBank,
      lastConfirmedAt: NOW,
      x: 0,
      y: 0
    };
  });
}

function main() {
  const points = readCsv(GATE_CSV);
  const matrix = readCsv(MATRIX_CSV);
  const matrixById = {};
  matrix.forEach((r) => { matrixById[r.point_id] = r; });
  const triage = { severity: 'CRITICAL' };

  // 1. The check that makes every number below usable: same inputs, same answers.
  let mismatches = 0;
  for (const p of points) {
    const hs = facilitiesFor(p, matrixById);
    for (const h of hs) {
      const mine = scoreHospital(h, triage, 'O+', NOW, APP_DEFAULT);
      const theirs = appLogic.scoreHospital(h, triage, 'O+', NOW);
      if (mine.score !== theirs.score || mine.gate !== theirs.gate) {
        mismatches += 1;
        console.log(`MISMATCH ${p.point_id} ${h.id}: mine ${mine.score}/${mine.gate} app ${theirs.score}/${theirs.gate}`);
      }
    }
  }
  if (mismatches) {
    console.error(`stopped: ${mismatches} scoring mismatches against src/logic.js`);
    process.exit(1);
  }
  console.log(`scorer check: ${points.length * 3} hospital scores reproduce src/logic.js exactly at default weights`);

  const baseline = points.map((p) => {
    const r = evaluateRouting(facilitiesFor(p, matrixById), triage, 'O+', NOW, APP_DEFAULT);
    return r.destination ? r.destination.hospitalId : 'BLOCKED';
  });

  // The proposal in docs/scoring-weights.md, so the same analysis can be run against it.
  const PROPOSED = Object.freeze({
    surgeon: 25, ct: 20, icu: 8, ventilator: 4,
    bloodPerUnit: 4, bloodCap: 24, bloodMode: 'presence', bloodPresent: 6,
    etaMultiplierCritical: 1, etaMultiplierOther: 1,
    stalePenalty: 10, seriousSoftGate: 20
  });
  const proposedBaseline = points.map((p) => {
    const r = evaluateRouting(facilitiesFor(p, matrixById), triage, 'O+', NOW, PROPOSED);
    return r.destination ? r.destination.hospitalId : 'BLOCKED';
  });

  const changed = (weights, base) => points.reduce((n, p, i) => {
    const r = evaluateRouting(facilitiesFor(p, matrixById), triage, 'O+', NOW, weights);
    const d = r.destination ? r.destination.hospitalId : 'BLOCKED';
    return n + (d === (base || baseline)[i] ? 0 : 1);
  }, 0);

  const rows = [];
  for (const [key, [lo, hi]] of Object.entries(RANGES)) {
    const steps = 4;
    const detail = [];
    let worst = 0;
    let worstProposed = 0;
    for (let s = 0; s <= steps; s += 1) {
      const v = lo + ((hi - lo) * s) / steps;
      const w = { ...APP_DEFAULT, [key]: v };
      if (key === 'bloodPerUnit') w.bloodCap = Math.max(w.bloodCap, v * 6);
      const n = changed(w);
      const np = changed({ ...PROPOSED, [key]: v }, proposedBaseline);
      detail.push(`${v.toFixed(2)}:${n}`);
      worst = Math.max(worst, n);
      worstProposed = Math.max(worstProposed, np);
    }
    rows.push({ weight: key, low: lo, high: hi, max_points_changed: worst, detail: detail.join(' ') });
    console.log(`${key.padEnd(22)} range ${String(lo).padStart(5)}-${String(hi).padEnd(5)} points changed: app weights ${String(worst).padStart(3)}, proposed ${String(worstProposed).padStart(3)}  [${detail.join(' ')}]`);
  }

  // 3. All weights together.
  const rnd = mulberry32(SEED);
  let anyChange = 0;
  let gateViolations = 0;
  const destinations = {};
  for (let i = 0; i < DRAWS; i += 1) {
    const w = { ...APP_DEFAULT };
    for (const [key, [lo, hi]] of Object.entries(RANGES)) {
      w[key] = lo + rnd() * (hi - lo);
    }
    w.bloodCap = 24;
    let differs = 0;
    for (let j = 0; j < points.length; j += 1) {
      const r = evaluateRouting(facilitiesFor(points[j], matrixById), triage, 'O+', NOW, w);
      const d = r.destination ? r.destination.hospitalId : 'BLOCKED';
      destinations[d] = (destinations[d] || 0) + 1;
      if (d !== baseline[j]) differs += 1;
      if (r.destination) {
        const chosen = r.evaluated.find((e) => e.hospitalId === r.destination.hospitalId);
        if (!chosen.eligible) gateViolations += 1;
      }
    }
    if (differs > 0) anyChange += 1;
  }
  console.log(`\n${DRAWS} joint draws: destination changed at least once at ${anyChange} draws ` +
    `(${(100 * anyChange / DRAWS).toFixed(1)}%)`);
  console.log(`gate violations: ${gateViolations} (a destination that fails the CRITICAL gate; must be 0)`);
  const share = Object.entries(destinations)
    .map(([k, v]) => [k, v / (DRAWS * points.length)])
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`);
  console.log(`destination share across all draws and points: ${share.join(', ')}`);

  const proposedShare = {};
  let proposedAny = 0;
  const rnd2 = mulberry32(SEED + 1);
  for (let i = 0; i < DRAWS; i += 1) {
    const w = { ...PROPOSED };
    for (const [key, [lo, hi]] of Object.entries(RANGES)) w[key] = lo + rnd2() * (hi - lo);
    w.bloodCap = 24;
    let differs = 0;
    for (let j = 0; j < points.length; j += 1) {
      const r = evaluateRouting(facilitiesFor(points[j], matrixById), triage, 'O+', NOW, w);
      const d = r.destination ? r.destination.hospitalId : 'BLOCKED';
      proposedShare[d] = (proposedShare[d] || 0) + 1;
      if (d !== proposedBaseline[j]) differs += 1;
    }
    if (differs > 0) proposedAny += 1;
  }
  console.log(`\nproposed weights, ${DRAWS} joint draws: destination changed at least once at ${proposedAny} draws ` +
    `(${(100 * proposedAny / DRAWS).toFixed(1)}%)`);
  const pShare = Object.entries(proposedShare)
    .map(([k, v]) => [k, v / (DRAWS * points.length)])
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`);
  console.log(`proposed destination share: ${pShare.join(', ')}`);

  fs.writeFileSync(OUT_CSV, ['weight,low,high,max_points_changed,detail']
    .concat(rows.map((r) => [r.weight, r.low, r.high, r.max_points_changed, `"${r.detail}"`].join(',')))
    .join('\n') + '\n');
  console.log(`\nwrote ${OUT_CSV}`);
}

main();
