'use strict';
// Corridor run on real facilities: NH-48 Guindy (Chennai) to Walajapet.
//
// Difference from scripts/analyze_corridor.js: the four seed institutions are replaced
// by the three general hospitals the Tamil Nadu government's own lists place on this
// stretch, at their OpenStreetMap coordinates, with every capability field carrying an
// evidence status (data/capability_sourced.csv, data/sources.csv).
//
// METHOD
//   Points     the same 120 crash points as the seeded run (data/crash_points.csv),
//              so the two runs are comparable point for point.
//   Facilities KCSSH Guindy, GH Sriperumbudur, GHQH Walajah, from
//              data/corridor_facilities_real.csv.
//   Times      OSRM /table on the public demo server, driving profile, durations and
//              distances, requested in batches of 20 points plus the 3 facilities.
//   Router     scripts/scoring.js, which reproduces src/logic.js exactly at its default
//              weights. Two weight sets are run: the app's defaults, and the
//              documented-weights proposal in docs/scoring-weights.md.
//   Freshness  the state publishes a facility list, not a per-field timestamp, so every
//              row is treated as confirmed at run time. That is an assumption, and it is
//              the gap the pilot's confirmation habit exists to close.
//
// Run:  node scripts/corridor_real.js
// Writes: data/osrm_matrix_real.csv, data/corridor_gate_real.csv

const fs = require('node:fs');
const path = require('node:path');
const { evaluateRouting, APP_DEFAULT, RUN_ASSUMED } = require('./scoring');

const OSRM = 'https://router.project-osrm.org';
const USER_AGENT = 'golden-hour-os-corridor-real/1.0 (hackathon routing run)';
const DATA = path.join(__dirname, '..', 'data');
const POINTS_CSV = path.join(DATA, 'crash_points.csv');
const FACILITIES_CSV = path.join(DATA, 'corridor_facilities_real.csv');
const CAPABILITY_CSV = path.join(DATA, 'capability_sourced.csv');
const OUT_MATRIX = path.join(DATA, 'osrm_matrix_real.csv');
const OUT_GATE = path.join(DATA, 'corridor_gate_real.csv');
const BATCH = 20;
const DELAY_MS = 2000;
const MAX_ATTEMPTS = 6;

// Proposed weights, in minutes of travel the router is willing to trade for a
// capability. Basis and ranges: docs/scoring-weights.md.
const PROPOSED = Object.freeze({
  surgeon: 25,
  ct: 20,
  icu: 8,
  ventilator: 4,
  bloodPerUnit: 4,
  bloodCap: 24,
  bloodMode: 'presence',
  bloodPresent: 6,
  etaMultiplierCritical: 1,
  etaMultiplierOther: 1,
  stalePenalty: 10,
  seriousSoftGate: 20
});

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

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function table(coords, sources, destinations) {
  const url = `${OSRM}/table/v1/driving/${coords}?annotations=duration,distance` +
    `&sources=${sources.join(';')}&destinations=${destinations.join(';')}`;
  let attempt = 0;
  for (;;) {
    attempt += 1;
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
    if (res.ok) {
      const body = await res.json();
      if (body.code !== 'Ok') throw new Error(`OSRM returned ${body.code}`);
      return body;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(30000, 2000 * 2 ** attempt);
      await sleep(wait);
      continue;
    }
    throw new Error(`OSRM ${res.status} ${await res.text()}`);
  }
}

// The router needs a boolean. The sources do not give one: for most fields they evidence
// nothing either way. These are the RUN ASSUMPTIONS, stated as assumptions. A hospital whose
// record does not evidence a capability is scored as not having it, which is the conservative
// reading and the one the gate exists to make visible. Not evidenced is not absent; it is
// unknown, and the pilot's confirmation is what turns it into a fact.
// Capability rows, from data/capability_sourced.csv.
function hospitalsFor(now, scenarioB) {
  const rows = readCsv(CAPABILITY_CSV);
  return rows.map((r) => {
    const isMetro = r.hospital_id === 'metro';
    const ctInstalled = isMetro && scenarioB;
    // The app's default blood term needs units, not a flag. Where the state publishes a
    // blood bank but no stock, six units saturates the app's 24-point cap, so it encodes
    // "a blood bank exists" rather than a stock count.
    const hasBloodBank = r.blood_bank === 'yes';
    const assumed = RUN_ASSUMED[r.hospital_id] || {};
    return {
      id: r.hospital_id,
      name: r.name,
      traumaSurgeon: assumed.traumaSurgeon === true || ctInstalled,
      ct: assumed.ct === true || ctInstalled,
      icuBeds: r.icu_beds === 'unknown' ? 1 : Number(r.icu_beds),
      ventilators: r.ventilators === 'unknown' ? 1 : Number(r.ventilators),
      bloodStock: { 'O+': hasBloodBank ? 6 : 0 },
      bloodBank: hasBloodBank,
      lastConfirmedAt: now,
      x: 0,
      y: 0
    };
  });
}

async function main() {
  const points = readCsv(POINTS_CSV);
  const facilities = readCsv(FACILITIES_CSV);
  const now = Date.parse('2026-12-21T00:00:00+05:30');

  const matrixRows = [];
  for (let i = 0; i < points.length; i += BATCH) {
    const batch = points.slice(i, i + BATCH);
    const coords = [
      ...batch.map((p) => `${p.lon},${p.lat}`),
      ...facilities.map((f) => `${f.lon},${f.lat}`)
    ].join(';');
    const sources = batch.map((_, k) => k);
    const destinations = facilities.map((_, k) => batch.length + k);
    const body = await table(coords, sources, destinations);
    batch.forEach((p, k) => {
      const row = { point_id: p.point_id, chainage_km: p.chainage_km, lat: p.lat, lon: p.lon };
      facilities.forEach((f, j) => {
        row[`${f.hospital_id}_duration_s`] = Math.round(body.durations[k][j]);
        row[`${f.hospital_id}_distance_m`] = Math.round(body.distances[k][j]);
      });
      matrixRows.push(row);
    });
    process.stderr.write(`routed ${Math.min(i + BATCH, points.length)}/${points.length} points\n`);
    if (i + BATCH < points.length) await sleep(DELAY_MS);
  }

  const matrixHeader = ['point_id', 'chainage_km', 'lat', 'lon'];
  facilities.forEach((f) => { matrixHeader.push(`${f.hospital_id}_duration_s`, `${f.hospital_id}_distance_m`); });
  fs.writeFileSync(OUT_MATRIX, [matrixHeader.join(',')]
    .concat(matrixRows.map((r) => matrixHeader.map((h) => r[h]).join(','))).join('\n') + '\n');

  const triage = { severity: 'CRITICAL' };
  const runs = [
    { key: 'app_default', weights: APP_DEFAULT, scenarioB: false },
    { key: 'proposed', weights: PROPOSED, scenarioB: false },
    { key: 'proposed_ct_installed', weights: PROPOSED, scenarioB: true },
    { key: 'proposed_with_ceiling', weights: PROPOSED, scenarioB: false, ceiling: true }
  ];

  const outRows = [];
  for (const m of matrixRows) {
    const base = hospitalsFor(now, false);
    const nearest = base
      .map((h) => ({ id: h.id, minutes: m[`${h.id}_duration_s`] / 60 }))
      .sort((a, b) => a.minutes - b.minutes)[0];
    const nearestRow = base.find((h) => h.id === nearest.id);
    const row = {
      point_id: m.point_id,
      chainage_km: m.chainage_km,
      lat: m.lat,
      lon: m.lon,
      nearest_id: nearest.id,
      nearest_minutes: nearest.minutes.toFixed(1),
      nearest_unverified_surgeon_or_ct: nearestRow.traumaSurgeon && nearestRow.ct ? 'no' : 'yes'
    };
    for (const run of runs) {
      const hospitals = hospitalsFor(now, run.scenarioB).map((h) => ({ ...h, etaMinutes: m[`${h.id}_duration_s`] / 60 }));
      const r = evaluateRouting(hospitals, triage, 'O+', now, run.weights, { etaCeiling: run.ceiling });
      row[`${run.key}_destination`] = r.destination ? r.destination.hospitalId : 'BLOCKED';
      row[`${run.key}_minutes`] = r.destination ? r.destination.etaMinutes.toFixed(1) : '';
      row[`${run.key}_score`] = r.destination ? r.destination.score : '';
      row[`${run.key}_differs_from_nearest`] = r.destination && r.destination.hospitalId !== nearest.id ? 'yes' : 'no';
    }
    outRows.push(row);
  }

  const header = Object.keys(outRows[0]);
  fs.writeFileSync(OUT_GATE, [header.join(',')]
    .concat(outRows.map((r) => header.map((h) => r[h]).join(','))).join('\n') + '\n');

  const q = (vals, p) => {
    const s = vals.slice().sort((a, b) => a - b);
    const i = (s.length - 1) * p;
    const lo = Math.floor(i); const hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  };
  const count = (k, v) => outRows.filter((r) => r[k] === v).length;

  console.log(`\npoints: ${outRows.length}`);
  for (const f of facilities) {
    console.log(`  nearest = ${f.hospital_id}: ${outRows.filter((r) => r.nearest_id === f.hospital_id).length} points`);
  }
  const gap = outRows.filter((r) => r.nearest_unverified_surgeon_or_ct === 'yes');
  console.log(`  nearest lacks surgeon or CT: ${gap.length} points (${(100 * gap.length / outRows.length).toFixed(0)}%)`);
  for (const run of runs) {
    const dest = {};
    outRows.forEach((r) => { dest[r[`${run.key}_destination`]] = (dest[r[`${run.key}_destination`]] || 0) + 1; });
    const detour = outRows
      .filter((r) => r[`${run.key}_differs_from_nearest`] === 'yes')
      .map((r) => Number(r[`${run.key}_minutes`]) - Number(r.nearest_minutes));
    console.log(`\n${run.key}: destinations ${JSON.stringify(dest)}`);
    console.log(`  differs from nearest at ${count(`${run.key}_differs_from_nearest`, 'yes')} points` +
      (detour.length ? `; detour median ${q(detour, 0.5).toFixed(1)} min, max ${Math.max(...detour).toFixed(1)} min` : ''));
  }
  const ceil = outRows.filter((r) => r.proposed_with_ceiling_destination === 'BLOCKED').length;
  console.log(`\nwith the 45-minute CRITICAL ETA ceiling on, ${ceil} of ${outRows.length} points would be PENDING ` +
    `(no destination within the ceiling); the comparison above is published without the ceiling`);
  const agree = outRows.filter((r) => r.app_default_destination === r.proposed_destination).length;
  console.log(`\napp default and proposed weights pick the same destination at ${agree} of ${outRows.length} points`);
  console.log(`wrote ${OUT_MATRIX} and ${OUT_GATE}`);
}

main().catch((err) => { console.error(err.message || err); process.exit(1); });
