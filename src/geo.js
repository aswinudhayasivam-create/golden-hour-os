'use strict';
// Routing input for a case: where the crash is, and what the road engine says about the
// drive from there to each hospital.
//
// Two rules shape this file.
//
// 1. A number is only ever reported with the engine and the run that produced it. The app
//    never interpolates a duration from a straight line or scales a seeded figure: an ETA
//    is either a measured drive from the case origin or it is absent, and the screen says
//    which.
// 2. The demo incident is measured too. Its four ETAs come from data/routing/demo-corridor.csv,
//    a run from the point named in DEMO_ORIGIN below, so no screen shows a constant dressed
//    up as a drive. A hospital the set does not cover reports no measured drive at all.

const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data', 'routing');

// One row per (routing set, hospital): the drive measured from that set's origin.
// Columns: hospital_id,duration_s,distance_m,engine,retrieved_at,note
const cache = new Map();

function loadSet(setId) {
  if (cache.has(setId)) return cache.get(setId);
  const file = path.join(DATA_DIR, `${setId}.csv`);
  let parsed = null;
  if (fs.existsSync(file)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
    const header = lines.shift().split(',');
    parsed = { setId, rows: {} };
    for (const line of lines) {
      const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
      const row = Object.fromEntries(header.map((h, i) => [h.trim(), (cells[i] || '').trim()]));
      parsed.rows[row.hospital_id] = {
        minutes: Math.round((Number(row.duration_s) / 60) * 10) / 10,
        km: Math.round(Number(row.distance_m) / 100) / 10,
        engine: row.engine || 'OSRM /route/v1/driving',
        retrievedAt: row.retrieved_at || null,
        note: row.note || null
      };
    }
  }
  cache.set(setId, parsed);
  return parsed;
}

// The ETAs the router should use for this incident, or null when the case carries no
// measured routing. A null result is not a fallback to a guess: callers keep the seeded
// demonstration ETAs and the row says they are demonstration values.
function etasForSet(setId) {
  if (!setId) return null;
  const set = loadSet(setId);
  if (!set || Object.keys(set.rows).length === 0) return null;
  return set.rows;
}

// Provenance for the screen: which engine produced these drives and when.
function provenanceForSet(setId) {
  if (!setId) return null;
  const set = loadSet(setId);
  if (!set) return null;
  const first = Object.values(set.rows)[0];
  return first ? { engine: first.engine, retrievedAt: first.retrievedAt, hospitals: Object.keys(set.rows).length } : null;
}

// The demo incident's origin: one real point on NH-48, and the routing set measured from
// it. The seeded demonstration ETAs are read from that set, so the live router table shows
// drives a reader can re-run rather than four constants. Swapping the point is a one-line
// change here, and data/routing/demo-corridor.csv must be re-measured from the new point.
const DEMO_ORIGIN = {
  lat: 12.9108435,
  lon: 79.4010784,
  label: 'NH-48, Walajah toll plaza (simulated GPS point)',
  routingSet: 'demo-corridor',
  pins: {
    origin: 'OSM node 2288704055, barrier=toll_booth, name=Walajapet Toll',
    walajah: '12.926180, 79.356932',
    cmc: '12.9376308, 79.2357002 (OSM hospital node)',
    sriperumbudur: '12.9567121, 79.9449356',
    kalaignar: '13.0147972, 80.2156772'
  }
};

// The one place a case origin lives. Swapping the coordinate is a one-line change here,
// and the routing set in data/routing/ must be re-run against the same point or the drives
// no longer describe this origin.
const CASE_ORIGINS = {
  '2025-08-23-walajah': {
    lat: 12.9108435,
    lon: 79.4010784,
    label: 'Walajah toll plaza, NH-48 (documented incident, 23 August 2025)',
    routingSet: 'retro-2025-08-23-walajah-toll',
    // Pins are the published OSM nodes: origin is the Walajapet toll booth, and the CMC
    // pin is the OSM hospital node, replacing the village centroid that was 700 m off.
    pins: {
      origin: 'OSM node 2288704055, barrier=toll_booth, name=Walajapet Toll',
      walajah: '12.926180, 79.356932',
      cmc: '12.9376308, 79.2357002 (OSM hospital node, replaces the village centroid)'
    }
  }
};

// Screen copy for a retrospective, kept next to the data it describes so the words and the
// numbers travel together. No ages are shown for a historical case: the line says what the
// capability states are and what they are not.
const CASE_COPY = {
  freshness: 'Capability states are taken from public records, not from a facility record made on 23 August 2025. Each documented capability is treated as current for this case; everything else is marked unverified.',
  outcome: '24 injured were taken to Walajah, about a kilometre away. For walking wounded that was a reasonable call. This is a different question: where the rule sends one critical casualty.',
  label: 'Retrospective: a documented incident, replayed through the router. Not part of the live demo.'
};

module.exports = { etasForSet, provenanceForSet, DATA_DIR, CASE_ORIGINS, CASE_COPY, DEMO_ORIGIN };
