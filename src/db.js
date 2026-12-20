'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

const HOUR = 3600 * 1000;

// Seed data. The four rows keep their fixture IDs (city, metro, arogya, district) so the
// tests and the corridor scripts still resolve, but the institutions are the three real
// facilities the evidence record covers, plus the district hospital that anchors the
// western end of the corridor.
//
// Capability is three-state and comes from data/capability_evidence.csv's status columns,
// never from data/capability_seed_sourced.csv's run-assumed booleans: 'unverified' means no
// public confirmation was found either way, which is not 'no'. Where a field is 'yes'
// because the run assumes it rather than because a source evidences it, basis says
// 'assumption' and the router table says so on the row.
//
// Freshness is a demonstration value, not a facility confirmation: no hospital on this
// corridor publishes a confirmation timestamp, so the row says so where a reader can see it.
const DEMO_FRESHNESS = 'demonstration freshness - not a facility confirmation';

const ZERO_BLOOD = { 'O+': 0, 'O-': 0, 'A+': 0, 'A-': 0, 'B+': 0, 'B-': 0, 'AB+': 0, 'AB-': 0 };

const SEED_HOSPITALS = [
  { id: 'city', name: 'Kalaignar Centenary Super Speciality Hospital', etaMinutes: 12, x: 22, y: 30,
    traumaSurgeon: 'unverified', ct: 'unverified', icuBeds: 50, ventilators: 1, ageHours: 0.4,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DMRHS and DIPR (S7, S8)', surgeonBasis: 'unverified', ctBasis: 'unverified', bloodStockPublished: false,
    note: '1,000 beds and 15 operating theatres published; 50 ICU beds reported at the first anniversary. No equipment list or duty roster published.' },
  { id: 'metro', name: 'Government Hospital Sriperumbudur', etaMinutes: 8, x: 68, y: 24,
    traumaSurgeon: 'unverified', ct: 'unverified', icuBeds: 50, ventilators: 0, ageHours: 1.0,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DIPR (S5), Dinakaran (S20)', surgeonBasis: 'unverified', ctBasis: 'unverified', bloodStockPublished: false,
    note: '50-bed critical care block opened 18 Nov 2026 with accident wards, an emergency OT, laboratory, blood storage and dialysis. CT was sanctioned in Dec 2024 (Rs 3.22 crore); installation is not evidenced either way.' },
  { id: 'arogya', name: 'CMC Vellore Ranipet Campus', etaMinutes: 14, x: 80, y: 72,
    traumaSurgeon: 'yes', ct: 'yes', icuBeds: 1, ventilators: 1, ageHours: 0.2,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'CMC Vellore campus page (S12)', surgeonBasis: 'assumption', ctBasis: 'assumption', bloodStockPublished: false,
    corridorNote: 'about 11 km past the corridor\'s western end, not a corridor facility',
    note: 'Level 1 trauma care since Nov 2022: dedicated ambulance entry, 6 trauma operating theatres, radiology suite, 112 ward and ICU beds. Surgeon cover and CT are run assumptions for this demo, not evidence.' },
  { id: 'district', name: 'Government Head Quarters Hospital Walajah', etaMinutes: 15, x: 35, y: 82,
    traumaSurgeon: 'unverified', ct: 'yes', icuBeds: 1, ventilators: 2, ageHours: 7.5,
    confirmedBy: DEMO_FRESHNESS, bloodStock: { ...ZERO_BLOOD },
    source: 'DMRHS facility list (S1)', surgeonBasis: 'unverified', ctBasis: 'sourced', bloodStockPublished: false,
    note: '330 beds; CT, blood bank, ventilator, full laboratory and 108 ambulance published; on the GOI-funded trauma care list. No duty roster published.' }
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
    'ALTER TABLE incidents ADD COLUMN extra_ambulance_id TEXT'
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
