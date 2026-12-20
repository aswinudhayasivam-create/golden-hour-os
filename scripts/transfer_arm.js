'use strict';
// What the gate is worth, in minutes: nearest-then-transfer against gate-and-route.
//
// The judge question this answers: EMS in practice takes the patient to the nearest
// hospital and transfers from there. At each sampled crash point, how long is that
// route to definitive treatment compared with going straight to the hospital the gate
// picks?
//
// METHOD
//   Arm A, nearest then transfer:  t(point -> nearest hospital)
//                                + handover wait
//                                + t(nearest hospital -> gate-passing hospital)
//   Arm B, gate and route:         t(point -> gate-passing hospital)
//   Difference: A - B. Positive means our routing reaches definitive treatment sooner.
//
//   Real OSRM road times: every leg, including the four facility-to-facility legs,
//   which this script requests from the same public OSRM demo server as the point
//   matrix.
//   Assumption: the handover wait at the first hospital. It is NOT folded into the
//   numbers. The report below is at zero wait, and the wait enters linearly (each
//   minute of wait adds one minute to arm A), so the table shows what a 5, 10, 15, 20
//   and 30 minute wait would do rather than hiding one inside a total.
//   Not modelled: whether the nearest hospital can actually stabilise a trauma
//   patient. That arm is given the benefit of the doubt: it is charged only the road
//   legs plus the stated wait, nothing for a hospital without a surgeon or a CT
//   failing to hold the patient.
//
// Run:  node scripts/transfer_arm.js
// Reads data/corridor_gate_comparison.csv, writes data/corridor_transfer_arm.csv.

const fs = require('node:fs');
const path = require('node:path');

const OSRM = 'https://router.project-osrm.org';
const DATA = path.join(__dirname, '..', 'data');
const IN_CSV = path.join(DATA, 'corridor_gate_comparison.csv');
const FAC_CSV = path.join(DATA, 'corridor_facilities.csv');
const OUT_CSV = path.join(DATA, 'corridor_transfer_arm.csv');
const WAITS = [0, 5, 10, 15, 20, 30];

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
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

async function facilityMatrix(facilities) {
  const coords = facilities.map((f) => `${f.lon},${f.lat}`).join(';');
  const url = `${OSRM}/table/v1/driving/${coords}?annotations=duration`;
  const res = await fetch(url, { headers: { 'user-agent': 'golden-hour-os-corridor-run/1.0' } });
  if (!res.ok) throw new Error(`OSRM table ${res.status} ${await res.text()}`);
  const body = await res.json();
  if (body.code !== 'Ok') throw new Error(`OSRM table returned ${body.code}`);
  const byId = {};
  facilities.forEach((f, i) => { byId[f.hospital_id] = body.durations[i]; });
  return byId; // byId[from][to] in seconds, index order = facilities order
}

async function main() {
  const points = readCsv(IN_CSV);
  const facilities = readCsv(FAC_CSV);
  const order = facilities.map((f) => f.hospital_id);
  const matrix = await facilityMatrix(facilities);

  const rows = points.map((p) => {
    const nearest = p.nearest_id;
    const gate = p.critical_destination;
    const tNear = Number(p.nearest_minutes);
    const tTransfer = matrix[nearest][order.indexOf(gate)] / 60;
    const tDirect = Number(p.critical_destination_minutes);
    return {
      id: p.point_id,
      chainage: Number(p.chainage_km),
      nearest,
      gate,
      tNear,
      tTransfer,
      tDirect,
      armA0: tNear + tTransfer,
      armB: tDirect,
      base: tNear + tTransfer - tDirect,
      affected: p.nearest_has_surgeon_and_ct === 'no'
    };
  });

  const out = ['point_id,chainage_km,nearest,gate,nearest_minutes,transfer_minutes,nearest_then_transfer_wait0_minutes,direct_to_gate_minutes,difference_wait0_minutes,nearest_lacks_surgeon_and_ct'];
  for (const r of rows) {
    out.push([r.id, r.chainage, r.nearest, r.gate, r.tNear.toFixed(1), r.tTransfer.toFixed(1),
      r.armA0.toFixed(1), r.armB.toFixed(1), r.base.toFixed(1), r.affected ? 'yes' : 'no'].join(','));
  }
  fs.writeFileSync(OUT_CSV, `${out.join('\n')}\n`);

  const report = (label, subset) => {
    console.log(`\n${label} (n=${subset.length})`);
    console.log('  wait  median  p10   p25   p75   p90   min   max   faster-than-nearest-transfer');
    for (const w of WAITS) {
      const d = subset.map((r) => r.base + w);
      const better = d.filter((x) => x > 0.05).length;
      const worse = d.filter((x) => x < -0.05).length;
      const same = d.length - better - worse;
      console.log(`  ${String(w).padStart(3)}m  ${quantile(d, 0.5).toFixed(1).padStart(6)}  ` +
        `${quantile(d, 0.1).toFixed(1).padStart(4)}  ${quantile(d, 0.25).toFixed(1).padStart(4)}  ` +
        `${quantile(d, 0.75).toFixed(1).padStart(4)}  ${quantile(d, 0.9).toFixed(1).padStart(4)}  ` +
        `${Math.min(...d).toFixed(1).padStart(4)}  ${Math.max(...d).toFixed(1).padStart(4)}   ` +
        `${better} better / ${worse} worse / ${same} identical`);
    }
  };

  report('all sampled points', rows);
  report('points where the nearest hospital has neither a surgeon nor a CT', rows.filter((r) => r.affected));

  for (const h of [...new Set(rows.map((r) => r.nearest))]) {
    const sub = rows.filter((r) => r.nearest === h);
    console.log(`nearest = ${h}: ${sub.length} points, median saving at zero wait ${quantile(sub.map((r) => r.base), 0.5).toFixed(1)} min, range ${Math.min(...sub.map((r) => r.base)).toFixed(1)} to ${Math.max(...sub.map((r) => r.base)).toFixed(1)}`);
  }
  console.log(`\nwrote ${OUT_CSV}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
