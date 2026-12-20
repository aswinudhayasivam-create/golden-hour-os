'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

const HOUR = 3600 * 1000;

// Seed data, Section 13 of the master spec. The four facilities, their capability
// rows and their blood stock are synthetic demo rows, not surveyed facility data: no
// real hospital confirmed them. confirmedBy says so on every row, so a reader of the
// capability board or the routing table cannot mistake the freshness timestamp for a
// report a real facility made.
const SEED_HOSPITALS = [
  { id: 'city', name: 'City General Hospital', etaMinutes: 5, x: 22, y: 30, traumaSurgeon: 0, ct: 0, icuBeds: 2, ventilators: 1, ageHours: 0.4, confirmedBy: 'demo seed (synthetic)',
    bloodStock: { 'O+': 2, 'O-': 0, 'A+': 1, 'A-': 0, 'B+': 1, 'B-': 0, 'AB+': 0, 'AB-': 0 } },
  { id: 'metro', name: 'Metro Multispeciality', etaMinutes: 8, x: 68, y: 24, traumaSurgeon: 1, ct: 0, icuBeds: 4, ventilators: 3, ageHours: 1.0, confirmedBy: 'demo seed (synthetic)',
    bloodStock: { 'O+': 4, 'O-': 1, 'A+': 3, 'A-': 0, 'B+': 2, 'B-': 0, 'AB+': 1, 'AB-': 0 } },
  { id: 'arogya', name: 'Arogya Trauma Centre', etaMinutes: 12, x: 80, y: 72, traumaSurgeon: 1, ct: 1, icuBeds: 3, ventilators: 4, ageHours: 0.2, confirmedBy: 'demo seed (synthetic)',
    bloodStock: { 'O+': 6, 'O-': 2, 'A+': 4, 'A-': 1, 'B+': 3, 'B-': 1, 'AB+': 1, 'AB-': 0 } },
  { id: 'district', name: 'District Govt Hospital', etaMinutes: 15, x: 35, y: 82, traumaSurgeon: 1, ct: 1, icuBeds: 5, ventilators: 2, ageHours: 7.5, confirmedBy: 'demo seed (synthetic)',
    bloodStock: { 'O+': 8, 'O-': 3, 'A+': 5, 'A-': 1, 'B+': 4, 'B-': 1, 'AB+': 2, 'AB-': 1 } }
];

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
    // The seed's booleans become explicit states; a row that was never confirmed would
    // be 'unverified', not 'no'.
    insertCap.run(h.id, h.traumaSurgeon ? 'yes' : 'no', h.ct ? 'yes' : 'no', h.icuBeds, h.ventilators, now - Math.round(h.ageHours * HOUR), h.confirmedBy);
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

module.exports = { openDb, seed, reset, ensureSeed, SEED_HOSPITALS, SEED_AMBULANCES, SEED_USERS };
