'use strict';
// Regenerates data/capability_seed_sourced.csv from the live seed in src/db.js, so the
// shipped CSV can never drift from what the service actually loads. The status vocabulary
// and the source_document text are the ledger's, so they are carried over from the existing
// file; everything that comes from the seed is rewritten. Run: node scripts/record-seed-csv.js
const fs = require('node:fs');
const path = require('node:path');
const { SEED_HOSPITALS, SEED_HOSPITAL_META } = require('../src/db');

const FILE = path.join(__dirname, '..', 'data', 'capability_seed_sourced.csv');

function parseLine(line) {
  const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  // The pattern yields one empty tail cell for a line that does not end in a comma.
  while (cells.length && cells[cells.length - 1] === '') cells.pop();
  return cells;
}
function quote(v) {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const lines = fs.readFileSync(FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim());
const header = parseLine(lines.shift());
const existing = Object.fromEntries(lines.map((l) => {
  const cells = parseLine(l);
  return [cells[0], Object.fromEntries(header.map((h, i) => [h, cells[i] || '']))];
}));

const generatedAt = new Date().toISOString();
const rows = SEED_HOSPITALS.map((h) => {
  const was = existing[h.id] || {};
  const meta = SEED_HOSPITAL_META[h.id] || {};
  const out = {};
  for (const col of header) {
    switch (col) {
      case 'hospital_id': out[col] = h.id; break;
      case 'name': out[col] = h.name; break;
      case 'eta_minutes': out[col] = h.etaMinutes; break;
      case 'trauma_surgeon': out[col] = h.traumaSurgeon; break;
      case 'ct': out[col] = h.ct; break;
      case 'icu_beds': out[col] = h.icuBeds; break;
      case 'ventilators': out[col] = h.ventilators; break;
      case 'data_age_hours_before_seed': out[col] = Number(h.ageHours).toFixed(1); break;
      case 'last_confirmed_by': out[col] = h.confirmedBy; break;
      case 'source': out[col] = meta.source || ''; break;
      case 'generated_at': out[col] = generatedAt; break;
      case 'eta_status': out[col] = 'measured_osrm'; break;
      default:
        out[col] = was[col] !== undefined ? was[col] : (h.bloodStock && col.startsWith('blood_') ? h.bloodStock[col.slice(6)] : '');
    }
  }
  return header.map((c) => quote(out[c])).join(',');
});

const body = [header.join(','), ...rows].join('\n') + '\n';
fs.writeFileSync(FILE, body);
console.log('wrote data/capability_seed_sourced.csv', rows.length, 'rows,', header.length, 'columns');
