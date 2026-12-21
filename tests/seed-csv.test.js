'use strict';
// The shipped CSV is generated from the seed, so it must never drift from what the service
// loads. This is the check that keeps a hand-edit from surviving a seed change.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SEED_HOSPITALS } = require('../src/db');

const file = path.join(__dirname, '..', 'data', 'capability_seed_sourced.csv');

function parseLine(line) {
  const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  while (cells.length && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

test('data/capability_seed_sourced.csv carries the live seed, one row per facility', () => {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  const header = parseLine(lines.shift());
  const rows = lines.map(parseLine);
  for (const r of rows) assert.equal(r.length, header.length, 'every row has the header field count');
  assert.equal(rows.length, SEED_HOSPITALS.length, 'one row per seeded facility');
  const byId = Object.fromEntries(rows.map((r) => [r[0], Object.fromEntries(header.map((h, i) => [h, r[i]]))]));
  for (const h of SEED_HOSPITALS) {
    const row = byId[h.id];
    assert.ok(row, `${h.id} is in the CSV`);
    assert.equal(Number(row.eta_minutes), h.etaMinutes, `${h.id} ETA is the seeded measured drive`);
    assert.equal(Number(row.data_age_hours_before_seed), h.ageHours, `${h.id} age is the seeded age`);
    assert.equal(row.eta_status, 'measured_osrm', `${h.id} says where its minutes came from`);
  }
});
