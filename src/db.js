'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');
const geo = require('./geo');

const HOUR = 3600 * 1000;

// Seed data. The four rows keep their fixture IDs (city, metro, arogya, district) so the
// tests and the corridor scripts still resolve, but the institutions are the three real
// facilities the evidence record covers, plus the district hospital that anchors the
// western end of the corridor.
//
// Capability is three-state and comes from the sourced status columns, never from the
// run-assumed booleans: 'evidenced' means a cited source supports the field, 'assumed'
// means no source either way, 'unverified' means the record was checked and does not
// evidence the capability. 'unverified' is not 'no': a notice that does not list a scanner
// does not say the hospital lacks one. Each row carries the basis per field and the source
// that supports it, so a reader can open the source.
//
// Freshness is a demonstration value, not a facility confirmation: no hospital on this
// corridor publishes a confirmation timestamp, so the row says so where a reader can see it.
const DEMO_FRESHNESS = 'demonstration freshness - not a facility confirmation';

// The four hospital ETAs are the measured drives in data/routing/demo-corridor.csv, read at
// seed time. There is no constant fallback: a missing or partial set stops the service
// rather than showing a made-up minute on the router table.
const DEMO_ETAS = geo.etasForSet(geo.DEMO_ORIGIN.routingSet) || {};
for (const id of ['city', 'metro', 'arogya', 'district']) {
  if (!DEMO_ETAS[id]) {
    throw new Error(`data/routing/${geo.DEMO_ORIGIN.routingSet}.csv has no measured drive for ${id}`);
  }
}

const ZERO_BLOOD = { 'O+': 0, 'O-': 0, 'A+': 0, 'A-': 0, 'B+': 0, 'B-': 0, 'AB+': 0, 'AB-': 0 };

// Capability ages are demonstration values, and they are set so that no decision on the
// router table turns on them: every row that could be the destination is inside the window.
// Walajah is set aside for the surgeon record, which is sourced, not for an age we made up.
// Kalaignar keeps a stale age so the freshness rule is visible on screen, and it fails the
// capability gate on its own record either way.
const SEED_HOSPITALS = [
  { id: 'city', name: 'Kalaignar Centenary Super Speciality Hospital', etaMinutes: DEMO_ETAS.city.minutes, x: 22, y: 30,
    traumaSurgeon: 'unverified', ct: 'yes', icuBeds: 50, ventilators: 1, ageHours: 7.5,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DMRHS and DIPR (S7, S8); PWD Policy Note 2024-25 (S24)', surgeonBasis: 'unverified', ctBasis: 'documented', bloodStockPublished: false,
    note: '1,000 beds and 15 operating theatres published; 50 ICU beds at the first anniversary. Block C is described in the PWD Policy Note 2024-25 as equipped with investigations including CT and MRI. No trauma service designation and no named trauma surgeon found, so the surgeon row stays unverified.' },
  { id: 'metro', name: 'Government Hospital Sriperumbudur', etaMinutes: DEMO_ETAS.metro.minutes, x: 68, y: 24,
    traumaSurgeon: 'unverified', ct: 'unverified', icuBeds: 50, ventilators: 0, ageHours: 1.0,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DIPR (S5), Dinakaran (S20)', surgeonBasis: 'unverified', ctBasis: 'unverified', bloodStockPublished: false,
    note: '50-bed critical care block opened 18 Nov 2026 with accident wards, an emergency OT, laboratory, blood storage and dialysis. A CT facility was sanctioned in Dec 2024, G.O.(Ms) No.396 dated 06.12.2024, Rs 3.22 crore; a sanction is not a scanner in service and the directorate facility page lists none, so CT stays unverified. No public record of a trauma surgeon was found.' },
  { id: 'arogya', name: 'CMC Vellore Ranipet Campus', etaMinutes: DEMO_ETAS.arogya.minutes, x: 80, y: 72,
    traumaSurgeon: 'yes', ct: 'yes', icuBeds: 1, ventilators: 1, ageHours: 0.2,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'CMC Vellore Year Book 2025-26 (S22); The Hindu 07.11.2022 (S23)', surgeonBasis: 'documented', ctBasis: 'documented', bloodStockPublished: false,
    corridorNote: 'about 11 km past the corridor\'s western end, not a corridor facility',
    note: 'Documented Level 1 trauma care: dedicated ambulance entry, six trauma operating theatres, 24-hour on-site trauma teams and a 128-slice CT scanner (CMC Year Book 2025-26). The trauma centre head, general surgeon Dr Sukria Nayak, is named in The Hindu, 7 November 2022.' },
  { id: 'district', name: 'Government Head Quarters Hospital Walajah', etaMinutes: DEMO_ETAS.district.minutes, x: 35, y: 82,
    traumaSurgeon: 'unverified', ct: 'yes', icuBeds: 1, ventilators: 2, ageHours: 0.9,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DMRHS facility page (S1; S25)', surgeonBasis: 'unverified', ctBasis: 'documented', bloodStockPublished: false,
    note: '330 beds; the DMRHS facility page lists CT SCAN, and CT is described there in 2025 and 2026 reporting. Blood bank, ventilator, laboratory and 108 ambulance published. The only staffing document found lists the general surgery post under specialty vacancy, which evidences nothing either way, so the surgeon row stays unverified.' }
];

const SEED_HOSPITAL_META = Object.fromEntries(SEED_HOSPITALS.map((h) => [h.id, {
  source: h.source, note: h.note, corridorNote: h.corridorNote || null,
  surgeonBasis: h.surgeonBasis, ctBasis: h.ctBasis, bloodStockPublished: h.bloodStockPublished !== false
}]));

const SEED_AMBULANCES = [
  { id: 'AMB-07', etaMinutes: 6, status: 'available', x: 45, y: 55 },
  { id: 'AMB-12', etaMinutes: 11, status: 'available', x: 15, y: 65 },
  { id: 'AMB-21', etaMinutes: 16, status: 'available', x: 88, y: 45 }
];

const SEED_USERS = [
  { id: 'u-dispatch', username: 'dispatch', password: 'GoldenHour!Dispatch1', role: 'dispatch', hospitalId: null },
  { id: 'u-hospital', username: 'hospital', password: 'GoldenHour!Hospital1', role: 'hospital', hospitalId: 'arogya' },
  { id: 'u-admin', username: 'admin', password: 'GoldenHour!Admin1', role: 'admin', hospitalId: null }
];

function openDb(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
  db.exec(schema);
  // Additive migration: a persisted database created before the extra-ambulance
  // columns existed still gets them, without losing its rows. This used to sit
  // outside openDb where `db` was undefined, so the try/catch swallowed a
  // ReferenceError and the migration never ran on a real file.
  for (const ddl of [
    'ALTER TABLE incidents ADD COLUMN extra_ambulance INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE incidents ADD COLUMN extra_ambulance_id TEXT',
    // A case can carry its own origin and a measured routing set. A demo incident
    // carries none of these, so the live path is byte-for-byte what it was.
    'ALTER TABLE incidents ADD COLUMN origin_lat REAL',
    'ALTER TABLE incidents ADD COLUMN origin_lon REAL',
    'ALTER TABLE incidents ADD COLUMN origin_label TEXT',
    'ALTER TABLE incidents ADD COLUMN routing_set TEXT',
    'ALTER TABLE incidents ADD COLUMN case_ref TEXT',
    'ALTER TABLE incidents ADD COLUMN freshness_basis TEXT'
  ]) {
    try { db.exec(ddl); } catch { /* column already there */ }
  }
  return db;
}

// Demo passwords are published in the README, so one scrypt hash per account is
// computed once and reused. That keeps a fresh per-visitor demo session cheap to
// seed; there is no secret here to protect beyond a documented demo login.
const DEMO_HASH_CACHE = new Map();
function demoHash(password) {
  if (!DEMO_HASH_CACHE.has(password)) DEMO_HASH_CACHE.set(password, hashPassword(password));
  return DEMO_HASH_CACHE.get(password);
}

function seed(db, now = Date.now()) {
  const insertHospital = db.prepare('INSERT INTO hospitals (id, name, eta_minutes, x, y) VALUES (?, ?, ?, ?, ?)');
  const insertCap = db.prepare(`INSERT INTO hospital_capability
    (hospital_id, trauma_surgeon, ct, icu_beds, ventilators, last_confirmed_at, last_confirmed_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const insertBlood = db.prepare('INSERT INTO blood_stock (hospital_id, blood_group, units) VALUES (?, ?, ?)');
  const insertAmb = db.prepare('INSERT INTO ambulances (id, eta_minutes, status, x, y) VALUES (?, ?, ?, ?, ?)');
  const insertUser = db.prepare('INSERT INTO users (id, username, password_hash, role, hospital_id) VALUES (?, ?, ?, ?, ?)');
  const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');

  for (const h of SEED_HOSPITALS) {
    insertHospital.run(h.id, h.name, h.etaMinutes, h.x, h.y);
    // Values are already three-state strings; a boolean is only accepted for the older
    // fixture shape and is mapped explicitly (never by truthiness, which would turn
    // 'unverified' into 'yes').
    const state = (v) => (v === true ? 'yes' : v === false ? 'no' : v === 'yes' || v === 'no' || v === 'unverified' ? v : 'unverified');
    insertCap.run(h.id, state(h.traumaSurgeon), state(h.ct), h.icuBeds, h.ventilators, now - Math.round(h.ageHours * HOUR), h.confirmedBy);
    for (const [group, units] of Object.entries(h.bloodStock)) insertBlood.run(h.id, group, units);
  }
  for (const a of SEED_AMBULANCES) insertAmb.run(a.id, a.etaMinutes, a.status, a.x, a.y);
  for (const u of SEED_USERS) insertUser.run(u.id, u.username, demoHash(u.password), u.role, u.hospitalId);
  insertMeta.run('supervisor_alarm', '0');
  insertMeta.run('seeded_at', String(now));
}

function reset(db, now = Date.now()) {
  // Children first: foreign keys are ON, so hospitals go last.
  db.exec(`DELETE FROM triage; DELETE FROM routing_decisions; DELETE FROM pre_alerts; DELETE FROM alerts;
           DELETE FROM escalations; DELETE FROM incidents; DELETE FROM blood_stock; DELETE FROM hospital_capability;
           DELETE FROM hospitals; DELETE FROM ambulances; DELETE FROM users; DELETE FROM audit_log; DELETE FROM meta;`);
  seed(db, now);
}

function ensureSeed(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM hospitals').get();
  if (!row || row.n === 0) seed(db);
}

module.exports = { openDb, seed, reset, ensureSeed, SEED_HOSPITALS, SEED_HOSPITAL_META, SEED_AMBULANCES, SEED_USERS, DEMO_FRESHNESS };
