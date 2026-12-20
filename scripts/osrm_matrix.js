'use strict';
// Road durations from every sampled crash point to every corridor facility, from the
// public OSRM demo server (router.project-osrm.org), written to data/ so a judge can
// read the result without running anything.
//
// METHOD
//   Input    data/crash_points.csv (scripts/sample_crash_points.js) and
//            data/corridor_facilities.csv.
//   Service  OSRM /table, profile "driving", annotations=duration,distance. One
//            request carries up to 20 crash points plus the 4 facilities, which keeps
//            each request inside the demo server's per-request coordinate limit.
//   Pacing   2 s between requests, because the demo server is shared and rate-limits.
//            On 429 or 5xx it waits (honouring Retry-After when present) and retries,
//            with exponential backoff up to 6 attempts. It never substitutes a
//            straight-line estimate: a point that cannot be routed is reported as
//            unroutable rather than guessed.
//   Output   data/osrm_duration_matrix.csv, one row per crash point, duration in
//            seconds and distance in metres to each facility.
//
// Run:  node scripts/osrm_matrix.js
// Plain node (>=22, global fetch), no dependencies, no paid service.

const fs = require('node:fs');
const path = require('node:path');

const OSRM = 'https://router.project-osrm.org';
const USER_AGENT = 'golden-hour-os-corridor-run/1.0 (hackathon routing run)';
const BATCH = 20;
const DELAY_MS = 2000;
const MAX_ATTEMPTS = 6;

const DATA = path.join(__dirname, '..', 'data');
const POINTS_CSV = path.join(DATA, 'crash_points.csv');
const FACILITIES_CSV = path.join(DATA, 'corridor_facilities.csv');
const OUT_CSV = path.join(DATA, 'osrm_duration_matrix.csv');

function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').trim();
  const lines = text.split(/\r?\n/);
  const header = lines[0].split(',').map((h) => h.trim());
  const rows = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    // The facility file has quoted fields with commas in them.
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
    rows.push(row);
  }
  return rows;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tableRequest(points, facilities) {
  const coords = [...points.map((p) => `${p.lon},${p.lat}`), ...facilities.map((f) => `${f.lon},${f.lat}`)];
  const sources = points.map((_, i) => i).join(';');
  const destinations = facilities.map((_, i) => points.length + i).join(';');
  const url = `${OSRM}/table/v1/driving/${coords.join(';')}` +
    `?sources=${sources}&destinations=${destinations}&annotations=duration,distance`;

  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let res;
    try {
      res = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
    } catch (err) {
      lastErr = new Error(`network: ${err.message}`);
      await sleep(2000 * attempt);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * attempt;
      lastErr = new Error(`HTTP ${res.status}, waiting ${waitMs} ms (attempt ${attempt}/${MAX_ATTEMPTS})`);
      console.warn(`  ${lastErr.message}`);
      await sleep(waitMs);
      continue;
    }
    if (!res.ok) {
      throw new Error(`OSRM table ${res.status} ${await res.text()}`);
    }
    const body = await res.json();
    if (body.code !== 'Ok') throw new Error(`OSRM table returned ${body.code}: ${body.message || ''}`);
    return body;
  }
  throw lastErr || new Error('OSRM table failed');
}

async function main() {
  const points = readCsv(POINTS_CSV);
  const facilities = readCsv(FACILITIES_CSV);
  if (!points.length) throw new Error(`no crash points in ${POINTS_CSV}`);
  if (!facilities.length) throw new Error(`no facilities in ${FACILITIES_CSV}`);

  console.log(`points ${points.length}, facilities ${facilities.length} (${facilities.map((f) => f.hospital_id).join(', ')})`);

  const results = new Map(); // point_id -> {durations: {id: s}, distances: {id: m}}
  for (let start = 0; start < points.length; start += BATCH) {
    const batch = points.slice(start, start + BATCH);
    const n = start / BATCH + 1;
    const total = Math.ceil(points.length / BATCH);
    const body = await tableRequest(batch, facilities);
    batch.forEach((p, i) => {
      const durations = {};
      const distances = {};
      facilities.forEach((f, j) => {
        const d = body.durations[i][j];
        const m = body.distances ? body.distances[i][j] : null;
        durations[f.hospital_id] = d == null ? null : Math.round(d);
        distances[f.hospital_id] = m == null ? null : Math.round(m);
      });
      results.set(p.point_id, { durations, distances });
    });
    console.log(`  batch ${n}/${total}: ${batch.length} points routed`);
    if (start + BATCH < points.length) await sleep(DELAY_MS);
  }

  const header = ['point_id', 'chainage_km', 'lat', 'lon'];
  for (const f of facilities) header.push(`${f.hospital_id}_duration_s`, `${f.hospital_id}_distance_m`);
  const lines = [header.join(',')];
  let unroutable = 0;
  for (const p of points) {
    const r = results.get(p.point_id);
    if (!r) continue;
    const row = [p.point_id, p.chainage_km, p.lat, p.lon];
    for (const f of facilities) {
      const d = r.durations[f.hospital_id];
      const m = r.distances[f.hospital_id];
      if (d == null) unroutable += 1;
      row.push(d == null ? '' : d, m == null ? '' : m);
    }
    lines.push(row.join(','));
  }
  fs.writeFileSync(OUT_CSV, `${lines.join('\n')}\n`);

  const allMinutes = [];
  for (const r of results.values()) {
    for (const v of Object.values(r.durations)) if (v != null) allMinutes.push(v / 60);
  }
  allMinutes.sort((a, b) => a - b);
  console.log(`routed ${results.size} points, ${unroutable} unroutable origin-destination pairs`);
  console.log(`duration range ${allMinutes[0].toFixed(1)} to ${allMinutes[allMinutes.length - 1].toFixed(1)} min`);
  console.log(`wrote ${OUT_CSV}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
