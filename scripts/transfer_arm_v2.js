'use strict';
// What the gate is worth, in minutes, on real facilities: nearest-then-transfer against
// gate-and-route, with the ambulance-to-scene leg included and traffic bounded.
//
// METHOD
//   Arm A, nearest then transfer:  scene + t(point -> nearest) + handover wait
//                                        + t(nearest -> gate)
//   Arm B, gate and route:         scene + t(point -> gate)
//   Difference: A - B. Positive means gate-and-route reaches definitive treatment sooner.
//
//   Scene leg    9.48 minutes: the 108 EMRI average response time to a road traffic
//                accident in Tamil Nadu, 2026-27 to April (source S9). It is common to
//                both arms, so it cancels in the difference; it is carried here because
//                the absolute time to definitive care is what the deck quotes.
//   Traffic      every road leg is a free-flow OSRM duration. No free, no-account
//                traffic-aware routing service exists for this corridor, so instead of
//                inventing one the run is repeated under three multipliers:
//                  1.000  free flow, the OSRM duration
//                  1.250  a stated mid case, half the Chennai congestion figure
//                  1.586  Chennai's average 2025 congestion of 58.6 per cent (S13),
//                         applied corridor-wide, which is an upper bound
//                A uniform multiplier is a bound, not a link-level traffic model, and
//                the difference between the arms scales with it.
//   Handover     kept out of the numbers and shown as a table, as before.
//
// Run:  node scripts/transfer_arm_v2.js
// Writes: data/corridor_transfer_arm_v2.csv

const fs = require('node:fs');
const path = require('node:path');

const OSRM = 'https://router.project-osrm.org';
const USER_AGENT = 'golden-hour-os-corridor-real/1.0 (hackathon routing run)';
const DATA = path.join(__dirname, '..', 'data');
const GATE_CSV = path.join(DATA, 'corridor_gate_real.csv');
const FACILITIES_CSV = path.join(DATA, 'corridor_facilities_real.csv');
const OUT_CSV = path.join(DATA, 'corridor_transfer_arm_v2.csv');

const SCENE_MINUTES = 9.48;
const WAITS = [0, 5, 10, 15, 20, 30];
const TRAFFIC = [
  { key: 'free_flow', multiplier: 1.0 },
  { key: 'mid', multiplier: 1.25 },
  { key: 'chennai_average', multiplier: 1.586 }
];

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

function quantile(values, q) {
  const s = values.slice().sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i); const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

async function facilityMatrix(facilities) {
  const coords = facilities.map((f) => `${f.lon},${f.lat}`).join(';');
  const url = `${OSRM}/table/v1/driving/${coords}?annotations=duration`;
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
  if (!res.ok) throw new Error(`OSRM table ${res.status} ${await res.text()}`);
  const body = await res.json();
  if (body.code !== 'Ok') throw new Error(`OSRM table returned ${body.code}`);
  const byId = {};
  facilities.forEach((f, i) => { byId[f.hospital_id] = body.durations[i]; });
  return byId;
}

async function main() {
  const points = readCsv(GATE_CSV);
  const facilities = readCsv(FACILITIES_CSV);
  const order = facilities.map((f) => f.hospital_id);
  const matrix = await facilityMatrix(facilities);

  const rows = points.map((p) => {
    const nearest = p.nearest_id;
    const gate = p.proposed_destination === 'BLOCKED' ? nearest : p.proposed_destination;
    const tNear = Number(p.nearest_minutes);
    const tDirect = Number(p.proposed_minutes) || tNear;
    const tTransfer = matrix[nearest][order.indexOf(gate)] / 60;
    const base = tNear + tTransfer - tDirect;
    return {
      id: p.point_id,
      chainage: Number(p.chainage_km),
      nearest,
      gate,
      tNear,
      tTransfer,
      tDirect,
      base,
      affected: p.nearest_unverified_surgeon_or_ct === 'yes'
    };
  });

  const header = ['point_id', 'chainage_km', 'nearest', 'gate', 'scene_minutes',
    'nearest_minutes', 'transfer_minutes', 'direct_to_gate_minutes',
    'arm_a_wait0_free_flow_minutes', 'arm_b_free_flow_minutes', 'difference_wait0_free_flow_minutes',
    'difference_wait0_mid_minutes', 'difference_wait0_chennai_average_minutes',
    'nearest_unverified_surgeon_and_ct'];
  const out = [header.join(',')];
  for (const r of rows) {
    const t = TRAFFIC;
    out.push([
      r.id, r.chainage, r.nearest, r.gate, SCENE_MINUTES.toFixed(2),
      r.tNear.toFixed(1), r.tTransfer.toFixed(1), r.tDirect.toFixed(1),
      (SCENE_MINUTES + r.tNear + r.tTransfer).toFixed(1),
      (SCENE_MINUTES + r.tDirect).toFixed(1),
      r.base.toFixed(1),
      (r.base * t[1].multiplier).toFixed(1),
      (r.base * t[2].multiplier).toFixed(1),
      r.affected ? 'yes' : 'no'
    ].join(','));
  }
  fs.writeFileSync(OUT_CSV, `${out.join('\n')}\n`);

  const report = (label, subset) => {
    console.log(`\n${label} (n=${subset.length})`);
    console.log('  traffic        wait  median  p25   p75   min   max   faster  slower  same');
    for (const t of TRAFFIC) {
      for (const w of WAITS) {
        const d = subset.map((r) => r.base * t.multiplier + w);
        const faster = d.filter((x) => x > 0.05).length;
        const slower = d.filter((x) => x < -0.05).length;
        const same = d.length - faster - slower;
        console.log(`  ${t.key.padEnd(14)} ${String(w).padStart(3)}m  ${quantile(d, 0.5).toFixed(1).padStart(6)}  ` +
          `${quantile(d, 0.25).toFixed(1).padStart(4)}  ${quantile(d, 0.75).toFixed(1).padStart(4)}  ` +
          `${Math.min(...d).toFixed(1).padStart(5)}  ${Math.max(...d).toFixed(1).padStart(5)}   ` +
          `${String(faster).padStart(4)}  ${String(slower).padStart(5)}  ${String(same).padStart(4)}`);
      }
    }
  };

  report('all sampled points', rows);
  report('points where the nearest hospital has neither a surgeon nor a CT', rows.filter((r) => r.affected));
  report('points where the gate agrees with the nearest hospital', rows.filter((r) => !r.affected));

  const abs = rows.map((r) => SCENE_MINUTES + r.tDirect);
  console.log(`\ntime to definitive care, gate arm, free flow: median ${quantile(abs, 0.5).toFixed(1)} min, ` +
    `p90 ${quantile(abs, 0.9).toFixed(1)} min, max ${Math.max(...abs).toFixed(1)} min ` +
    `(includes the ${SCENE_MINUTES} min scene leg)`);
  const absTraffic = rows.map((r) => SCENE_MINUTES + r.tDirect * TRAFFIC[2].multiplier);
  console.log(`same, at the Chennai-average traffic multiplier: median ${quantile(absTraffic, 0.5).toFixed(1)} min, ` +
    `max ${Math.max(...absTraffic).toFixed(1)} min`);
  console.log(`\nwrote ${OUT_CSV}`);
}

main().catch((err) => { console.error(err.message || err); process.exit(1); });
