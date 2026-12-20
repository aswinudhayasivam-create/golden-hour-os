'use strict';
// Compares, at every sampled crash point, the nearest facility by real road time
// against the facility the app's own router picks. The scoring and the gate are the
// app's (src/logic.js), not a re-implementation; only the ETA input changes, from the
// seed's demo minutes to the OSRM road minutes in data/osrm_duration_matrix.csv.
//
// What is real here: the road durations, the corridor geometry, the crash-point
// positions. What is seeded: every capability field (surgeon, CT, ICU, ventilators,
// blood, data age), exactly as data/capability_seed.csv records them.
//
// Run:  node scripts/analyze_corridor.js
// Writes: data/corridor_gate_comparison.csv
// Prints: the headline counts that the README quotes.

const fs = require('node:fs');
const path = require('node:path');
const { evaluateRouting } = require('../src/logic');

const DATA = path.join(__dirname, '..', 'data');
const MATRIX_CSV = path.join(DATA, 'osrm_duration_matrix.csv');
const CAPABILITY_CSV = path.join(DATA, 'capability_seed.csv');
const FACILITIES_CSV = path.join(DATA, 'corridor_facilities.csv');
const OUT_CSV = path.join(DATA, 'corridor_gate_comparison.csv');

const HOUR_MS = 3600 * 1000;
// The seed stamps capability ages relative to when it was written; this is that moment,
// so the freshness rule sees exactly the ages the seed records.
const SEEDED_AT = Date.parse('2026-12-20T19:30:04+05:30');
const BLOOD_GROUP = 'O+';

function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').trim();
  const lines = text.split(/\r?\n/);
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
    header.forEach((key, i) => { row[key] = (cells[i] || '').trim(); });
    return row;
  });
}

function loadHospitals(matrixRow) {
  return readCsv(CAPABILITY_CSV).map((row) => {
    const seconds = Number(matrixRow[`${row.hospital_id}_duration_s`]);
    return {
      id: row.hospital_id,
      name: row.name,
      etaMinutes: seconds / 60,
      traumaSurgeon: row.trauma_surgeon === 'yes' ? 1 : 0,
      ct: row.ct === 'yes' ? 1 : 0,
      icuBeds: Number(row.icu_beds),
      ventilators: Number(row.ventilators),
      bloodStock: {
        'O+': Number(row['blood_O+']), 'O-': Number(row['blood_O-']),
        'A+': Number(row['blood_A+']), 'A-': Number(row['blood_A-']),
        'B+': Number(row['blood_B+']), 'B-': Number(row['blood_B-']),
        'AB+': Number(row['blood_AB+']), 'AB-': Number(row['blood_AB-'])
      },
      lastConfirmedAt: SEEDED_AT - Number(row.data_age_hours_before_seed) * HOUR_MS
    };
  });
}

function main() {
  const points = readCsv(MATRIX_CSV);
  const facilities = readCsv(FACILITIES_CSV);
  if (!points.length) throw new Error(`no rows in ${MATRIX_CSV}; run scripts/osrm_matrix.js first`);

  const rows = [];
  const stats = {
    points: 0,
    critical: { mismatch: 0, nearestUnfit: 0, blocked: 0 },
    serious: { mismatch: 0, nearestUnfit: 0, blocked: 0 },
    nearestCounts: {},
    gateCounts: {}
  };

  for (const p of points) {
    const hospitals = loadHospitals(p);
    const minutes = (id) => Number(p[`${id}_duration_s`]) / 60;

    // Distance-only rule: whatever the road says is closest, no capability filter.
    const nearest = facilities
      .map((f) => ({ id: f.hospital_id, minutes: minutes(f.hospital_id) }))
      .sort((a, b) => a.minutes - b.minutes)[0];
    const nearestHospital = hospitals.find((h) => h.id === nearest.id);
    const nearestFit = Boolean(nearestHospital.traumaSurgeon && nearestHospital.ct);

    const critical = evaluateRouting(hospitals, { severity: 'CRITICAL' }, BLOOD_GROUP, SEEDED_AT);
    const serious = evaluateRouting(hospitals, { severity: 'SERIOUS' }, BLOOD_GROUP, SEEDED_AT);

    const criticalId = critical.destination ? critical.destination.hospitalId : null;
    const seriousId = serious.destination ? serious.destination.hospitalId : null;

    stats.points += 1;
    stats.nearestCounts[nearest.id] = (stats.nearestCounts[nearest.id] || 0) + 1;
    stats.gateCounts[criticalId || 'BLOCKED'] = (stats.gateCounts[criticalId || 'BLOCKED'] || 0) + 1;
    if (criticalId === null) stats.critical.blocked += 1;
    else if (criticalId !== nearest.id) stats.critical.mismatch += 1;
    if (!nearestFit) stats.critical.nearestUnfit += 1;
    if (seriousId === null) stats.serious.blocked += 1;
    else if (seriousId !== nearest.id) stats.serious.mismatch += 1;
    if (!nearestFit) stats.serious.nearestUnfit += 1;

    rows.push([
      p.point_id, p.chainage_km, p.lat, p.lon,
      nearest.id, nearest.minutes.toFixed(1), nearestFit ? 'yes' : 'no',
      criticalId || 'BLOCKED', critical.destination ? critical.destination.etaMinutes.toFixed(1) : '',
      criticalId && criticalId !== nearest.id ? 'yes' : 'no',
      seriousId || 'BLOCKED', serious.destination ? serious.destination.etaMinutes.toFixed(1) : '',
      seriousId && seriousId !== nearest.id ? 'yes' : 'no'
    ].join(','));
  }

  const header = 'point_id,chainage_km,lat,lon,nearest_id,nearest_minutes,nearest_has_surgeon_and_ct,' +
    'critical_destination, critical_destination_minutes,critical_differs_from_nearest,' +
    'serious_destination,serious_destination_minutes,serious_differs_from_nearest';
  fs.writeFileSync(OUT_CSV, `${header.replace(/, /g, ',')}\n${rows.join('\n')}\n`);

  const pct = (n) => `${((n / stats.points) * 100).toFixed(1)}%`;
  console.log(`crash points ${stats.points}`);
  console.log(`nearest by road time: ${JSON.stringify(stats.nearestCounts)}`);
  console.log(`CRITICAL gate destination: ${JSON.stringify(stats.gateCounts)}`);
  console.log(`CRITICAL: gate differs from nearest at ${stats.critical.mismatch}/${stats.points} points (${pct(stats.critical.mismatch)}), blocked ${stats.critical.blocked}`);
  console.log(`CRITICAL: nearest has neither surgeon nor CT at ${stats.critical.nearestUnfit}/${stats.points} points (${pct(stats.critical.nearestUnfit)})`);
  console.log(`SERIOUS: gate differs from nearest at ${stats.serious.mismatch}/${stats.points} points (${pct(stats.serious.mismatch)}), blocked ${stats.serious.blocked}`);
  console.log(`wrote ${OUT_CSV}`);
}

main();
