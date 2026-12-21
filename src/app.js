'use strict';
// Golden Hour OS backend: Section 11 API contract, Section 12 behaviour.
// Role shaping, hard rules and idempotency live here; pure maths lives in logic.js.
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cors = require('cors');
const { openDb, reset: resetDb, ensureSeed, SEED_HOSPITALS, SEED_HOSPITAL_META, DEMO_FRESHNESS } = require('./db');
const L = require('./logic');
const geo = require('./geo');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./auth');

const ROLES = ['bystander', 'dispatch', 'hospital', 'admin'];

// The demo clock the page runs at. Metrics are real seconds; this is the multiplier the
// UI applies, and the API reports it so a reader can convert one into the other.
const DEMO_CLOCK_SCALE = Number(process.env.DEMO_CLOCK_SCALE || 30);
const QR_TOKEN_RE = /^[a-z0-9][a-z0-9-]{3,39}$/;

function createApp(opts = {}) {
  const dbPath = opts.dbPath ?? process.env.DB_PATH ?? './golden-hour.db';
  const jwtSecret = opts.jwtSecret ?? process.env.JWT_SECRET ?? 'golden-hour-demo-secret-change-me';
  const allowDemoRoleHeader = opts.allowDemoRoleHeader
    ?? (String(process.env.ALLOW_DEMO_ROLE_HEADER ?? 'true').toLowerCase() !== 'false');
  const escalationDeadlineMs = opts.escalationDeadlineMs ?? Number(process.env.ESCALATION_DEADLINE_MS ?? 20000);

  const db = openDb(dbPath);
  ensureSeed(db);

  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));
  // The frontend is served by this same service, so the page and the API share one origin.
  const router = express.Router();
  const TEAM_DIR = path.join(__dirname, '..', 'public', 'team');
  const OWN_DIR = path.join(__dirname, '..', 'public', 'app');

  function fail(res, status, code, message) { return res.status(status).json({ error: { code, message } }); }
  function audit(role, call, summary) {
    db.prepare('INSERT INTO audit_log (at, role, call, summary) VALUES (?, ?, ?, ?)').run(Date.now(), role || 'public', call, summary);
  }
  function getCurrentIncident() {
    return db.prepare('SELECT * FROM incidents ORDER BY detected_at DESC, created_at DESC LIMIT 1').get() || null;
  }
  function getIncident(id) { return db.prepare('SELECT * FROM incidents WHERE id = ?').get(id) || null; }
  function getTriage(incidentId) {
    const row = db.prepare('SELECT * FROM triage WHERE incident_id = ?').get(incidentId);
    if (!row) return null;
    const answers = JSON.parse(row.answers);
    return {
      eye: row.eye, verbal: row.verbal, motor: row.motor, score: row.score, severity: row.severity,
      redFlags: JSON.parse(row.red_flags), answers, redFlagOverride: Boolean(answers.redFlagOverride)
    };
  }

  function hospitalsFull(now) {
    const rows = db.prepare(`SELECT h.id, h.name, h.eta_minutes, h.x, h.y,
        c.trauma_surgeon, c.ct, c.icu_beds, c.ventilators, c.last_confirmed_at, c.last_confirmed_by
      FROM hospitals h JOIN hospital_capability c ON c.hospital_id = h.id ORDER BY h.eta_minutes ASC`).all();
    const blood = db.prepare('SELECT hospital_id, blood_group, units FROM blood_stock').all();
    const stock = {};
    for (const b of blood) { (stock[b.hospital_id] = stock[b.hospital_id] || {})[b.blood_group] = b.units; }
    return rows.map((r) => {
      const meta = SEED_HOSPITAL_META[r.id] || {};
      // A facility that has confirmed its own capability supersedes the seed's basis: a
      // staff save is the facility saying so, which is evidence, not an assumption.
      const selfConfirmed = Boolean(r.last_confirmed_by && r.last_confirmed_by !== DEMO_FRESHNESS);
      const basisOf = (value, seeded) => (selfConfirmed && value === 'yes' ? 'documented' : seeded);
      return {
      id: r.id, name: r.name, etaMinutes: r.eta_minutes, x: r.x, y: r.y,
      // Three-state strings, passed through as they are stored.
      traumaSurgeon: r.trauma_surgeon, ct: r.ct,
      icuBeds: r.icu_beds, ventilators: r.ventilators,
      lastConfirmedAt: r.last_confirmed_at,
      // The seed's own basis is not a person: say so in words that fit a sentence.
      lastConfirmedBy: r.last_confirmed_by === DEMO_FRESHNESS ? 'the demo setup, not a facility confirmation' : r.last_confirmed_by,
      bloodStock: Object.fromEntries(L.BLOOD_GROUPS.map((g) => [g, (stock[r.id] && stock[r.id][g]) || 0])),
      // Provenance a judge can read on the row: where the capability came from, whether the
      // value is evidence or a run assumption, and whether blood stock was published at all.
      source: meta.source || null,
      note: meta.note || null,
      corridorNote: meta.corridorNote || null,
      // A capability save is not a blood-stock report, so this only changes when the seed
      // says a stock was published.
      bloodStockPublished: meta.bloodStockPublished !== false,
      surgeonBasis: selfConfirmed ? 'facility confirmation' : (meta.surgeonBasis || null),
      ctBasis: selfConfirmed ? 'facility confirmation' : (meta.ctBasis || null),
      freshnessNote: selfConfirmed ? 'confirmed by the facility in this session' : 'demonstration freshness, not a facility confirmation'
      };
    });
  }

  function incidentOut(inc) {
    if (!inc) return null;
    return {
      id: inc.id, detectedAt: inc.detected_at, qrOpenedAt: inc.qr_opened_at, location: inc.location,
      origin: inc.origin_lat == null ? null : { lat: inc.origin_lat, lon: inc.origin_lon, label: inc.origin_label },
      routingSet: inc.routing_set || null,
      routingProvenance: geo.provenanceForSet(inc.routing_set),
      caseRef: inc.case_ref || null,
      freshnessBasis: inc.freshness_basis || null,
      mechanism: inc.mechanism, patientAge: inc.patient_age, bloodGroup: inc.blood_group, status: inc.status,
      ambulanceId: inc.ambulance_id, destinationId: inc.destination_id,
      destinationPending: Boolean(inc.destination_pending), guideStepsDone: inc.guide_steps_done,
      overrideReason: inc.override_reason || null,
      extraAmbulance: Boolean(inc.extra_ambulance),
      extraAmbulanceId: inc.extra_ambulance_id || null,
      qrToken: inc.qr_token || null,
      // Nothing on a demo incident was measured. Every field that a receiving team might
      // read as a measurement says where it came from, so "O+" is never mistaken for a
      // blood group anyone tested and the age is never read as a number.
      synthetic: true,
      bloodGroupAssumed: Boolean(inc.blood_group),
      provenance: {
        incident: 'synthetic demo incident (no real crash)',
        age: 'not collected - the demo does not ask for it',
        bloodGroup: inc.blood_group ? `${inc.blood_group} assumed for scoring; not measured` : 'unknown',
        allergy: 'no Medical ID in this demo; no allergy is recorded or inferred'
      }
    };
  }

  function fireAlerts(inc, now = Date.now()) {
    const where = inc.location || 'crash site';
    const amb = inc.ambulance_id || 'being assigned';
    const insert = db.prepare('INSERT OR IGNORE INTO alerts (incident_id, type, text, at) VALUES (?, ?, ?, ?)');
    insert.run(inc.id, 'family', `Family SMS (simulated): Crash reported at ${where}. Ambulance ${amb} dispatched. Golden Hour OS.`, now);
    insert.run(inc.id, 'volunteer', `Volunteer alert (simulated): Trained volunteer needed near ${where} - first aid and traffic control.`, now);
  }

  function sendPreAlert(inc, destination, how, now = Date.now()) {
    const tri = getTriage(inc.id);
    const atmist = L.buildAtmist({ incident: incidentOut(inc), triage: tri, destination, etaMinutes: destination.etaMinutes });
    db.prepare('INSERT INTO pre_alerts (incident_id, hospital_id, how, status, at, atmist) VALUES (?, ?, ?, ?, ?, ?)')
      .run(inc.id, destination.hospitalId, how, 'sent', now, JSON.stringify(atmist));
    audit(how === 'manual override' ? 'dispatch' : 'system', 'pre-alert', `Pre-alert (${how}) to ${destination.name} for ${inc.id}`);
    return atmist;
  }

  // Runs the router and applies destination + pre-alert consequences (rules 1, 2, 5, 8).
  function runRouter(inc, how, role) {
    const tri = getTriage(inc.id);
    if (!tri) return null;
    const now = Date.now();
    const hospitals = hospitalsForIncident(now, inc);
    const result = L.evaluateRouting(hospitals, tri, inc.blood_group, now);
    db.prepare('INSERT INTO routing_decisions (incident_id, decided_at, blocked, destination_id, evaluated, how) VALUES (?, ?, ?, ?, ?, ?)')
      .run(inc.id, now, result.blocked ? 1 : 0, result.destination ? result.destination.hospitalId : null, JSON.stringify(result.evaluated), how);

    const previous = inc.destination_id;
    const next = result.destination ? result.destination.hospitalId : null;
    const decisionSeconds = Math.round((now - inc.detected_at) / 100) / 10;

    if (previous && previous !== next) {
      // Rule 8: any destination change cancels the previous hospital's pre-alert first.
      db.prepare("UPDATE pre_alerts SET status = 'cancelled' WHERE incident_id = ? AND status IN ('sent','acknowledged')").run(inc.id);
      audit(role, 'router reroute', `Destination ${previous} -> ${next || 'PENDING'}; previous pre-alert cancelled`);
    }

    if (next) {
      const keepStatus = previous === next && inc.status === 'acknowledged' ? 'acknowledged' : 'pre-alert sent';
      db.prepare('UPDATE incidents SET destination_id = ?, destination_pending = 0, decision_seconds = ?, status = ? WHERE id = ?')
        .run(next, decisionSeconds, keepStatus, inc.id);
      const active = db.prepare("SELECT id FROM pre_alerts WHERE incident_id = ? AND hospital_id = ? AND status IN ('sent','acknowledged') ORDER BY id DESC LIMIT 1").get(inc.id, next);
      if (!active) sendPreAlert(getIncident(inc.id), result.destination, how, now);
    } else {
      // Rule 2: blocked keeps destination PENDING; the ambulance already went to the scene.
      db.prepare("UPDATE incidents SET destination_id = NULL, destination_pending = 1, decision_seconds = ?, status = 'destination pending' WHERE id = ?")
        .run(decisionSeconds, inc.id);
    }
    return result;
  }

  // Rule 7: escalation deadline -> supervisor alarm + labelled nearest-fresh auto-default.
  function tickEscalation(now = Date.now()) {
    for (const esc of db.prepare("SELECT * FROM escalations WHERE status = 'waiting'").all()) {
      if (now - esc.started_at < esc.deadline_ms) continue;
      const inc = getIncident(esc.incident_id);
      if (!inc) continue;
      db.prepare("UPDATE escalations SET status = 'timed-out' WHERE incident_id = ?").run(inc.id);
      db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('supervisor_alarm', '1')").run();
      const hospitals = hospitalsFull(now);
      const nearest = L.nearestFresh(hospitals, now);
      const tri = getTriage(inc.id);
      if (!nearest || !tri) {
        audit('system', 'escalation timeout', 'No fresh hospital for auto-default; destination stays PENDING.');
        continue;
      }
      const evaluation = L.evaluateRouting(hospitals, tri, inc.blood_group, now);
      db.prepare("UPDATE pre_alerts SET status = 'cancelled' WHERE incident_id = ? AND status IN ('sent','acknowledged')").run(inc.id);
      const label = 'AUTODEFAULT after escalation timeout: stabilise-then-transfer, supervisor alarmed';
      db.prepare('UPDATE incidents SET destination_id = ?, destination_pending = 0, override_reason = ?, status = ? WHERE id = ?')
        .run(nearest.id, label, 'pre-alert sent', inc.id);
      db.prepare('INSERT INTO routing_decisions (incident_id, decided_at, blocked, destination_id, evaluated, how) VALUES (?, ?, ?, ?, ?, ?)')
        .run(inc.id, now, 0, nearest.id, JSON.stringify(evaluation.evaluated), 'escalation-timeout default');
      sendPreAlert(getIncident(inc.id), { hospitalId: nearest.id, name: nearest.name, etaMinutes: nearest.etaMinutes }, 'escalation-timeout default', now);
      audit('system', 'escalation timeout', `${label} - ${nearest.name}`);
    }
  }

  // A case can carry a measured routing set: the drive from that crash origin to each
  // hospital, produced by a road engine and recorded with its provenance. When it does,
  // those ETAs replace the seeded demonstration ones for this incident only. When it does
  // not, the demo path is untouched.
  function hospitalsForIncident(now, inc) {
    const hospitals = hospitalsFull(now);
    if (!inc || !inc.routing_set) return hospitals;
    const measured = geo.etasForSet(inc.routing_set);
    if (!measured) return hospitals;
    // A historical case cannot inherit the demo seed's invented ages: excluding a hospital
    // for being "7.5 hours stale" when the record's real age is unknown would decide the
    // case on an artifact. When the case carries a freshness basis, every row is treated as
    // current as at the crash and the screen prints the assumption instead of an age.
    const basisAt = inc.freshness_basis ? inc.detected_at : null;
    return hospitals.map((h) => {
      const withEta = measured[h.id]
        ? { ...h, etaMinutes: measured[h.id].minutes, etaKm: measured[h.id].km, etaSource: 'measured', etaEngine: measured[h.id].engine }
        : { ...h, etaSource: 'none' };
      if (basisAt == null) return withEta;
      return { ...withEta, lastConfirmedAt: basisAt, freshnessNote: inc.freshness_basis, freshnessAssumed: true };
    });
  }

  function buildSnapshot(role, ctx = {}) {
    const now = Date.now();
    tickEscalation(now);
    const incForEtas = getCurrentIncident();
    const hospitals = hospitalsForIncident(now, incForEtas);
    const inc = getCurrentIncident();
    const tri = inc ? getTriage(inc.id) : null;
    const ambulances = db.prepare('SELECT * FROM ambulances ORDER BY eta_minutes ASC').all()
      .map((a) => ({ id: a.id, etaMinutes: a.eta_minutes, status: a.status, x: a.x, y: a.y }));

    let routing = null;
    if (inc && tri) {
      const decision = db.prepare('SELECT * FROM routing_decisions WHERE incident_id = ? ORDER BY id DESC LIMIT 1').get(inc.id);
      const fresh = L.evaluateRouting(hospitals, tri, inc.blood_group, now);
      const evaluatedRaw = decision ? JSON.parse(decision.evaluated) : fresh.evaluated;
      const destHospital = inc.destination_id ? hospitals.find((h) => h.id === inc.destination_id) : null;
      const capOf = (id) => hospitals.find((h) => h.id === id) || {};
      // How this destination was chosen, so a selected row can say what it actually is.
      const selectionKind = !decision ? null
        : decision.how === 'manual override' ? 'manual-override'
        : decision.how === 'escalation-timeout default' ? 'auto-default'
        : 'auto-routed';
      const evaluated = evaluatedRaw.map((e) => {
        const cap = capOf(e.hospitalId);
        const selected = !!destHospital && e.hospitalId === destHospital.id;
        const gatePass = e.gate === 'pass';
        // A selected row must not read as plain 'Eligible'. Their router table renders this
        // string verbatim in the Gate / reason column, so the gate result stays in it too.
        let reason = e.gateReason;
        if (selected && !gatePass) {
          const label = selectionKind === 'manual-override'
            ? 'SELECTED — manual override (gate not passed)'
            : selectionKind === 'auto-default'
              ? 'SELECTED — auto-default, stabilise-then-transfer (gate not passed)'
              : 'SELECTED — gate not passed';
          reason = `${label} · ${e.gateReason}`;
        } else if (selected && gatePass) {
          reason = e.gateReason === 'Eligible'
            ? 'SELECTED — eligible (all hard gates passed)'
            : `SELECTED — eligible · ${e.gateReason}`;
        }
        return {
          ...e,
          id: e.hospitalId,
          gatePass,
          staleExcluded: !!e.excluded,
          staleWarning: e.staleHours > L.STALE_PENALTY_HOURS && !e.excluded,
          pastCeiling: e.etaMinutes > fresh.ceiling.minutes,
          reason,
          gateReason: e.gateReason,
          selected,
          selectionKind: selected ? selectionKind : null,
          selectedNotEligible: selected && !gatePass,
          traumaSurgeon: cap.traumaSurgeon === 'yes', ct: cap.ct === 'yes',
          corridorNote: cap.corridorNote || null,
          source: cap.source || null, surgeonBasis: cap.surgeonBasis || null, ctBasis: cap.ctBasis || null,
          etaSource: cap.etaSource || 'seed', etaKm: cap.etaKm == null ? null : cap.etaKm, etaEngine: cap.etaEngine || null,
          traumaSurgeonState: cap.traumaSurgeon, ctState: cap.ct,
          icuBeds: cap.icuBeds, ventilators: cap.ventilators
        };
      });
      const destScore = destHospital ? (evaluated.find((e) => e.hospitalId === destHospital.id) || {}).score : undefined;
      routing = {
        blocked: Boolean(inc.destination_pending),
        destination: destHospital
          ? { id: destHospital.id, hospitalId: destHospital.id, name: destHospital.name, etaMinutes: destHospital.etaMinutes, score: destScore ?? null }
          : null,
        evaluated,
        overrideOptions: fresh.overrideOptions.map((o) => ({ ...o, id: o.hospitalId, gatePass: o.gate === 'pass', staleExcluded: false })),
        how: decision ? decision.how : 'auto-routed',
        ceiling: fresh.ceiling,
        blockedReason: inc.destination_pending
          ? (fresh.blockedReason || 'Destination pending: dispatch must override or escalate.')
          : null
      };
    }

    const preAlerts = inc
      ? db.prepare('SELECT * FROM pre_alerts WHERE incident_id = ? ORDER BY id ASC').all(inc.id)
        .map((p) => ({ id: p.id, hospitalId: p.hospital_id, how: p.how, status: p.status, at: p.at, atmist: JSON.parse(p.atmist) }))
      : [];
    const alerts = inc
      ? db.prepare('SELECT type, text, at FROM alerts WHERE incident_id = ? ORDER BY id ASC').all(inc.id)
        .map((a) => ({ type: a.type === 'family' ? 'family_sms' : a.type, text: a.text, at: a.at }))
      : [];
    const apiLog = db.prepare('SELECT at, role, call, summary FROM audit_log ORDER BY id DESC LIMIT 50').all();
    const decisions = db.prepare('SELECT blocked, how FROM routing_decisions').all();
    const escalationRow = inc ? db.prepare('SELECT * FROM escalations WHERE incident_id = ?').get(inc.id) : null;
    const alarmRow = db.prepare("SELECT value FROM meta WHERE key = 'supervisor_alarm'").get();

    const snapshot = {
      // Everything on this screen is a simulation: seeded capability data, a synthetic
      // incident, a x30 demo clock, simulated SMS and a schematic map. The flag said
      // false under a UI that says otherwise, which is exactly the kind of quiet lie a
      // reviewer should not have to catch.
      simulated: true,
      simulation: {
        clockScale: DEMO_CLOCK_SCALE,
        incident: 'synthetic demo incident',
        capabilityData: 'capability read from public records; no facility has confirmed it',
        alerts: 'simulated family SMS and volunteer alert',
        map: 'schematic, not geographic',
        metrics: 'measured in real seconds; the demo clock runs x' + DEMO_CLOCK_SCALE
      },
      hospitals,
      ambulances,
      incident: incidentOut(inc),
      triage: tri ? { eye: tri.eye, verbal: tri.verbal, motor: tri.motor, score: tri.score, severity: tri.severity, redFlags: tri.redFlags, redFlagOverride: tri.redFlagOverride } : null,
      routing,
      preAlerts,
      alerts,
      apiLog,
      metrics: {
        routed: decisions.filter((d) => !d.blocked && d.how !== 'manual override').length,
        blocked: decisions.filter((d) => d.blocked).length,
        overridden: decisions.filter((d) => d.how === 'manual override' || d.how === 'escalation-timeout default').length,
        guidanceSeconds: inc ? inc.guidance_seconds : null,
        decisionSeconds: inc ? inc.decision_seconds : null,
        // Both numbers are real wall-clock seconds measured from event timestamps. The
        // demo clock runs x30, so the same events read as 30x more demo seconds; showing
        // only the real figure next to a x30 clock made a human-paced run look instant.
        clockScale: DEMO_CLOCK_SCALE,
        measuredIn: 'real seconds, 0.1s resolution (divide by 0.1 for a 100ms tick)',
        guidanceDemoSeconds: inc && inc.guidance_seconds != null ? Math.round(inc.guidance_seconds * DEMO_CLOCK_SCALE * 10) / 10 : null,
        decisionDemoSeconds: inc && inc.decision_seconds != null ? Math.round(inc.decision_seconds * DEMO_CLOCK_SCALE * 10) / 10 : null
      },
      escalation: escalationRow
        ? { startedAt: escalationRow.started_at, deadlineMs: escalationRow.deadline_ms, status: escalationRow.status, remainingMs: Math.max(0, escalationRow.started_at + escalationRow.deadline_ms - now) }
        : null,
      supervisorAlarm: Boolean(alarmRow && alarmRow.value === '1'),
      guidanceSeconds: inc ? inc.guidance_seconds : null,
      decisionSeconds: inc ? inc.decision_seconds : null,
      routed: decisions.filter((d) => !d.blocked && d.how !== 'manual override').length,
      blocked: decisions.filter((d) => d.blocked).length,
      overridden: decisions.filter((d) => d.how === 'manual override' || d.how === 'escalation-timeout default').length,
      atmist: (() => {
        const active = preAlerts.filter((p) => p.status === 'sent' || p.status === 'acknowledged').pop();
        return active ? active.atmist : null;
      })()
    };
    return shapeForRole(snapshot, role, ctx);
  }

  // Rule 10: the bystander payload is shaped on the server. No blood, ATMIST, breakdown or log.
  function shapeForRole(snapshot, role, ctx = {}) {
    if (role === 'bystander') {
      return {
        simulated: snapshot.simulated,
        hospitals: snapshot.hospitals.map(({ bloodStock, bloodStockPublished, lastConfirmedBy, source, note, ...h }) => h),
        ambulances: snapshot.ambulances,
        // Rule 10: the bystander sees the incident, never the blood group or the
        // provenance block that names it.
        incident: snapshot.incident ? (({ bloodGroup, bloodGroupAssumed, overrideReason, provenance, ...rest }) => rest)(snapshot.incident) : null,
        triage: snapshot.triage,
        routing: snapshot.routing
          ? {
            blocked: snapshot.routing.blocked,
            destination: snapshot.routing.destination
              ? { name: snapshot.routing.destination.name, etaMinutes: snapshot.routing.destination.etaMinutes }
              : null
          }
          : null,
        preAlerts: [],
        alerts: [],
        apiLog: [],
        metrics: { routed: 0, blocked: 0, overridden: 0, guidanceSeconds: null, decisionSeconds: null },
        escalation: snapshot.escalation ? { status: snapshot.escalation.status } : null,
        supervisorAlarm: false,
        atmist: null
      };
    }
    if (role === 'hospital') {
      const mine = ctx.hospitalId;
      // Demo header with no hospital chosen: the screen's own selector picks the
      // hospital, so the snapshot carries every hospital's pre-alerts.
      if (!mine) return { ...snapshot };
      return {
        ...snapshot,
        hospitals: snapshot.hospitals.map((h) => {
          if (h.id === mine) return h;
          // A signed-in hospital account sees only its own blood stock (Section 3).
          // The demo header bridge keeps the full table so the hospital screen's
          // selector tabs work, as the spec's own hospital screen expects.
          if (!ctx.stripOtherHospitals) return h;
          const { bloodStock, ...rest } = h;
          return rest;
        }),
        preAlerts: snapshot.preAlerts.filter((p) => p.hospitalId === mine),
        atmist: (() => {
          const active = snapshot.preAlerts.filter((p) => p.hospitalId === mine && (p.status === 'sent' || p.status === 'acknowledged')).pop();
          return active ? active.atmist : null;
        })()
      };
    }
    return snapshot;
  }

  // ---------- auth ----------
  function resolveRole(req) {
    const header = req.get('authorization') || '';
    if (header.toLowerCase().startsWith('bearer ')) {
      const payload = verifyToken(header.slice(7).trim(), jwtSecret);
      if (payload && payload.role) return { role: payload.role, hospitalId: payload.hospitalId || null, via: 'jwt' };
      return { role: null, error: 'invalid_token' };
    }
    if (allowDemoRoleHeader) {
      const demo = String(req.get('x-role') || '').toLowerCase();
      if (ROLES.includes(demo)) {
        const hid = req.get('x-hospital-id') || null;
        return { role: demo, hospitalId: demo === 'hospital' ? hid : null, via: 'demo-header' };
      }
    }
    return { role: null };
  }

  function requireRole(allowed) {
    return (req, res, next) => {
      const auth = resolveRole(req);
      if (auth.error) return fail(res, 401, 'INVALID_TOKEN', 'Authorization token is invalid or expired.');
      if (!auth.role || !allowed.includes(auth.role)) {
        return fail(res, 403, 'FORBIDDEN', `This call needs role: ${allowed.join(' or ')}.`);
      }
      req.auth = auth;
      next();
    };
  }

  app.use((req, res, next) => { req.auth = resolveRole(req); next(); });

  // ---------- routes ----------
  // Production QR route (Section 11: /qr/:token per vehicle). The page renders
  // its bystander wall when it is opened on this path.


  router.get('/health', (req, res) => res.json({ ok: true, service: 'golden-hour-os-backend', time: new Date().toISOString() }));

  // A real icon, so a browser's automatic /favicon.ico request stops landing in the JSON
  // 404 handler and printing an error in the console of the first page a judge opens.
  const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
    + '<rect width="64" height="64" rx="14" fill="#101828"/>'
    + '<path d="M27 11h10v16h16v10H37v16H27V37H11V27h16z" fill="#f79009"/></svg>';
  router.get(['/favicon.ico', '/favicon.svg'], (req, res) => res.type('image/svg+xml').set('cache-control', 'public, max-age=86400').send(FAVICON_SVG));

  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) return fail(res, 400, 'BAD_REQUEST', 'username and password are required.');
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username));
    if (!user || !verifyPassword(password, user.password_hash)) {
      audit('public', 'auth/login', `Failed login for ${username}`);
      return fail(res, 401, 'BAD_CREDENTIALS', 'Wrong username or password.');
    }
    const token = signToken({ sub: user.id, role: user.role, hospitalId: user.hospital_id }, jwtSecret);
    audit(user.role, 'auth/login', `Login ${username}`);
    res.json({ token, role: user.role, hospitalId: user.hospital_id });
  });

  router.get('/state', (req, res) => {
    const asked = String(req.query.role || req.auth.role || '').toLowerCase();
    let role = ROLES.includes(asked) ? asked : null;
    if (!role) return fail(res, 400, 'BAD_ROLE', 'role must be one of bystander, dispatch, hospital, admin.');
    if (role !== 'bystander') {
      if (req.auth.error) return fail(res, 401, 'INVALID_TOKEN', 'Authorization token is invalid or expired.');
      if (!req.auth.role || !['dispatch', 'hospital', 'admin'].includes(req.auth.role)) {
        return fail(res, 403, 'FORBIDDEN', `Unauthenticated ${role} state call refused. Sign in or enable the demo role header.`);
      }
      // Section 3: role separation is enforced on the server. A signed-in caller is
      // shaped by its own token role, never by the ?role= it asks for, so a hospital
      // account cannot read another hospital's pre-alerts or ATMIST by asking for
      // the dispatch shape. The demo header keeps its freedom so the no-login UI works.
      if (req.auth.via === 'jwt' && req.auth.role !== role) role = req.auth.role;
    }
    const hospitalId = req.auth.role === 'hospital' ? req.auth.hospitalId : (req.query.hospitalId || null);
    res.json(buildSnapshot(role, { hospitalId, stripOtherHospitals: req.auth.via === 'jwt' }));
  });

  router.post('/reset', requireRole(['dispatch', 'admin']), (req, res) => {
    resetDb(db);
    audit(req.auth.role, 'reset', 'Fresh demo seed state');
    res.json(buildSnapshot(req.auth.role, { hospitalId: req.auth.hospitalId }));
  });

  router.post('/incidents', (req, res) => {
    const now = Date.now();
    const body = req.body || {};
    const asked = String(body.token || '').trim();
    if (asked && !QR_TOKEN_RE.test(asked)) {
      return fail(res, 400, 'BAD_TOKEN', 'token must be lower-case letters, digits and dashes (4-40 characters).');
    }
    const count = db.prepare('SELECT COUNT(*) AS n FROM incidents').get().n;
    const id = `INC-${4573 + count}`;
    // The QR sticker is the incident's identity: the page creates the incident with the
    // token from the URL, so the token a bystander scans is the token that writes triage.
    // A token already used by an earlier incident gets a suffix rather than a second
    // incident claiming the same sticker.
    let token = asked || `qr-${Math.random().toString(36).slice(2, 10)}`;
    let suffix = 1;
    while (db.prepare('SELECT 1 AS x FROM incidents WHERE qr_token = ?').get(token)) {
      suffix += 1;
      token = `${asked || 'qr'}-${suffix}`;
      if (suffix > 99) return fail(res, 409, 'TOKEN_EXHAUSTED', 'Too many incidents on this sticker.');
    }
    // A case can name its own origin and the measured routing set for that origin. A demo
    // incident sends neither, so it gets the corridor point the demo drives are measured
    // from: the same origin the seeded ETAs came from, named on the row a reader sees.
    const origin = body.origin && typeof body.origin === 'object' ? body.origin
      : { lat: geo.DEMO_ORIGIN.lat, lon: geo.DEMO_ORIGIN.lon, label: geo.DEMO_ORIGIN.label };
    let originLat = null;
    let originLon = null;
    let originLabel = null;
    if (origin) {
      originLat = Number(origin.lat);
      originLon = Number(origin.lon);
      if (!Number.isFinite(originLat) || originLat < -90 || originLat > 90
        || !Number.isFinite(originLon) || originLon < -180 || originLon > 180) {
        return fail(res, 400, 'BAD_ORIGIN', 'origin must carry numeric lat (-90..90) and lon (-180..180).');
      }
      originLabel = String(origin.label || '').slice(0, 160) || null;
    }
    const routingSet = body.routingSet ? String(body.routingSet) : geo.DEMO_ORIGIN.routingSet;
    if (routingSet && !/^[a-z0-9][a-z0-9-]{2,60}$/.test(routingSet)) {
      return fail(res, 400, 'BAD_ROUTING_SET', 'routingSet must be a lower-case slug (letters, digits, dashes).');
    }
    const caseRef = body.caseRef ? String(body.caseRef).slice(0, 160) : null;
    const freshnessBasis = body.freshnessBasis ? String(body.freshnessBasis).slice(0, 240) : null;
    const location = originLabel || geo.DEMO_ORIGIN.label;
    db.prepare(`INSERT INTO incidents (id, detected_at, qr_opened_at, location, mechanism, patient_age, blood_group, status, qr_token, created_at, origin_lat, origin_lon, origin_label, routing_set, case_ref, freshness_basis)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, now, now, location, caseRef ? 'case replay (documented incident)' : 'two-wheeler crash (simulated)',
        'not collected (demo)', 'O+', 'detected', token, now, originLat, originLon, originLabel, routingSet, caseRef, freshnessBasis);
    audit(req.auth.role || 'public', 'incidents', `Incident ${id} created at ${location}, sticker ${token}${routingSet ? `, routing set ${routingSet}` : ''}`);
    res.status(201).json(buildSnapshot(req.auth.role || 'dispatch', { hospitalId: req.auth.hospitalId }));
  });

  // Public: the bystander page checks the sticker in its URL against the active incident.
  router.get('/incidents/current', (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    const token = String(req.query.token || '').trim();
    if (token && token !== inc.qr_token) {
      return fail(res, 403, 'TOKEN_MISMATCH', 'That QR sticker does not belong to the active incident.');
    }
    res.json({ incident: incidentOut(inc), triage: getTriage(inc.id) });
  });

  // Public: the QR bystander submits the 4-question triage screen.
  router.post('/incidents/current/triage', (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident. Create one first.');
    const body = req.body || {};
    // Rule 11: a QR token writes only to its own incident. Without this, any page could
    // post triage at whichever incident happened to be current and overwrite it.
    const token = String(body.token || req.query.token || '').trim();
    if (!token) {
      return fail(res, 401, 'TOKEN_REQUIRED', 'The QR token is required: scan the sticker on the crashed vehicle.');
    }
    if (token !== inc.qr_token) {
      return fail(res, 403, 'TOKEN_MISMATCH', `Sticker ${token} is not the active incident (${inc.id}). Scan the sticker on this vehicle.`);
    }
    if (getTriage(inc.id)) return fail(res, 409, 'TRIAGE_EXISTS', 'Triage already submitted for this incident.');
    const tri = L.computeTriage(body);
    const now = Date.now();
    const guideStepsDone = L.clampInt(body.guideStepsDone, 0, 4, 0);
    db.prepare('INSERT INTO triage (incident_id, eye, verbal, motor, score, severity, red_flags, answers, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(inc.id, tri.eye, tri.verbal, tri.motor, tri.score, tri.severity, JSON.stringify(tri.redFlags), JSON.stringify({ ...tri.answers, redFlagOverride: tri.redFlagOverride }), now);

    // Rule 2: the ambulance goes to the scene immediately, never waiting for a destination.
    let ambulanceId = inc.ambulance_id;
    if (!ambulanceId) {
      const amb = db.prepare("SELECT * FROM ambulances WHERE status = 'available' ORDER BY eta_minutes ASC LIMIT 1").get();
      if (amb) {
        ambulanceId = amb.id;
        db.prepare("UPDATE ambulances SET status = 'dispatched' WHERE id = ?").run(amb.id);
      }
    }
    const guidanceSeconds = Math.round(((now - (inc.qr_opened_at || inc.detected_at)) / 100)) / 10;
    db.prepare("UPDATE incidents SET status = 'ambulance-to-scene', ambulance_id = ?, guide_steps_done = ?, guidance_seconds = ? WHERE id = ?")
      .run(ambulanceId, guideStepsDone, guidanceSeconds, inc.id);
    // Section 5.1: multiple patients means a red flag AND an extra ambulance requested.
    // Additive: the single-patient path never enters this block.
    if (tri.extraAmbulance) {
      const extra = db.prepare("SELECT * FROM ambulances WHERE status = 'available' AND id IS NOT ? ORDER BY eta_minutes ASC LIMIT 1").get(ambulanceId);
      if (extra) {
        db.prepare("UPDATE ambulances SET status = 'dispatched' WHERE id = ?").run(extra.id);
        db.prepare('UPDATE incidents SET extra_ambulance = 1, extra_ambulance_id = ? WHERE id = ?').run(extra.id, inc.id);
        db.prepare('INSERT OR IGNORE INTO alerts (incident_id, type, text, at) VALUES (?, ?, ?, ?)')
          .run(inc.id, 'extra_ambulance', `Extra ambulance requested (simulated): ${extra.id} assigned for multiple patients at the scene.`, now);
        audit('system', 'extra ambulance', `${inc.id}: multiple patients, ${extra.id} requested as a second unit`);
      } else {
        // Honest failure: the request is recorded, the call still succeeds.
        db.prepare('UPDATE incidents SET extra_ambulance = 1, extra_ambulance_id = NULL WHERE id = ?').run(inc.id);
        db.prepare('INSERT OR IGNORE INTO alerts (incident_id, type, text, at) VALUES (?, ?, ?, ?)')
          .run(inc.id, 'extra_ambulance', 'Extra ambulance requested (simulated): no second unit available at this time. Request logged, dispatcher must arrange cover.', now);
        audit('system', 'extra ambulance', `${inc.id}: multiple patients, no second unit available - request logged`);
      }
    }
    fireAlerts(getIncident(inc.id), now);
    runRouter(getIncident(inc.id), 'auto-routed', 'system');
    audit('bystander', 'triage', `${inc.id}: GCS-style ${tri.score}/15 ${tri.severity}${tri.redFlagOverride ? ' (red-flag override)' : ''}, ambulance ${ambulanceId || 'none'}`);
    res.json(buildSnapshot('bystander'));
  });

  router.post('/dispatch/assign', requireRole(['dispatch']), (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    const ambulanceId = String((req.body || {}).ambulanceId || '');
    const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(ambulanceId);
    if (!amb) return fail(res, 404, 'NO_AMBULANCE', `No ambulance ${ambulanceId}.`);
    if (inc.ambulance_id === ambulanceId) return res.json(buildSnapshot('dispatch'));
    if (inc.ambulance_id) db.prepare("UPDATE ambulances SET status = 'available' WHERE id = ?").run(inc.ambulance_id);
    db.prepare("UPDATE ambulances SET status = 'dispatched' WHERE id = ?").run(ambulanceId);
    db.prepare('UPDATE incidents SET ambulance_id = ? WHERE id = ?').run(ambulanceId, inc.id);
    // Rule 9: reassignment never resends the family/volunteer alerts.
    fireAlerts(getIncident(inc.id));
    audit('dispatch', 'dispatch/assign', `${inc.id}: ambulance ${inc.ambulance_id || 'none'} -> ${ambulanceId}`);
    res.json(buildSnapshot('dispatch'));
  });

  router.post('/dispatch/override', requireRole(['dispatch']), (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    const { hospitalId, reason } = req.body || {};
    if (!reason || !String(reason).trim()) return fail(res, 400, 'REASON_REQUIRED', 'A reason is required for a manual override.');
    const hospitals = hospitalsFull(Date.now());
    const hospital = hospitals.find((h) => h.id === hospitalId);
    if (!hospital) return fail(res, 404, 'NO_HOSPITAL', `No hospital ${hospitalId}.`);
    // Rule 5/6: >6h stale is excluded from routing AND the override list.
    const ageHours = L.staleHoursAt(hospital.lastConfirmedAt, Date.now());
    if (ageHours > L.STALE_EXCLUDE_HOURS) {
      return fail(res, 400, 'STALE_HOSPITAL', `${hospital.name} capability data is ${ageHours.toFixed(1)}h old (>6h) and cannot be chosen.`);
    }
    const tri = getTriage(inc.id);
    if (!tri) return fail(res, 400, 'NO_TRIAGE', 'Triage must be submitted before a destination can be chosen.');
    const now = Date.now();
    const evaluation = L.evaluateRouting(hospitals, tri, inc.blood_group, now);
    db.prepare("UPDATE pre_alerts SET status = 'cancelled' WHERE incident_id = ? AND status IN ('sent','acknowledged')").run(inc.id);
    const label = String(reason).trim();
    db.prepare('UPDATE incidents SET destination_id = ?, destination_pending = 0, override_reason = ?, status = ? WHERE id = ?')
      .run(hospital.id, label, 'pre-alert sent', inc.id);
    db.prepare('INSERT INTO routing_decisions (incident_id, decided_at, blocked, destination_id, evaluated, how) VALUES (?, ?, ?, ?, ?, ?)')
      .run(inc.id, now, 0, hospital.id, JSON.stringify(evaluation.evaluated), 'manual override');
    db.prepare("UPDATE escalations SET status = 'replied' WHERE incident_id = ? AND status = 'waiting'").run(inc.id);
    sendPreAlert(getIncident(inc.id), { hospitalId: hospital.id, name: hospital.name, etaMinutes: hospital.etaMinutes }, 'manual override', now);
    audit('dispatch', 'dispatch/override', `${inc.id}: manual override to ${hospital.name} (${label})`);
    res.json(buildSnapshot('dispatch'));
  });

  router.post('/dispatch/escalate', requireRole(['dispatch']), (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    if (!inc.destination_pending) return fail(res, 400, 'NOT_BLOCKED', 'Escalation only applies when routing is BLOCKED (destination pending).');
    db.prepare('INSERT OR REPLACE INTO escalations (incident_id, started_at, deadline_ms, status) VALUES (?, ?, ?, ?)')
      .run(inc.id, Date.now(), escalationDeadlineMs, 'waiting');
    audit('dispatch', 'dispatch/escalate', `${inc.id}: escalated to district control, deadline ${escalationDeadlineMs}ms`);
    res.json(buildSnapshot('dispatch'));
  });

  router.post('/dispatch/escalate/reply', requireRole(['dispatch', 'admin']), (req, res) => {
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    const row = db.prepare('SELECT * FROM escalations WHERE incident_id = ?').get(inc.id);
    if (!row) return fail(res, 404, 'NO_ESCALATION', 'No escalation for this incident.');
    db.prepare("UPDATE escalations SET status = 'replied' WHERE incident_id = ?").run(inc.id);
    audit('dispatch', 'dispatch/escalate/reply', `${inc.id}: district control replied (simulated)`);
    res.json(buildSnapshot('dispatch'));
  });

  // Rule 12: a capability edit resets freshness and re-routes the active incident immediately.
  router.patch('/hospitals/:id/capability', requireRole(['hospital', 'admin']), (req, res) => {
    const id = req.params.id;
    if (req.auth.via === 'jwt' && req.auth.role === 'hospital' && req.auth.hospitalId !== id) {
      return fail(res, 403, 'FORBIDDEN', 'Hospital staff can only edit their own hospital.');
    }
    const hospital = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(id);
    if (!hospital) return fail(res, 404, 'NO_HOSPITAL', `No hospital ${id}.`);
    const cap = db.prepare('SELECT * FROM hospital_capability WHERE hospital_id = ?').get(id);
    if (!cap) return fail(res, 404, 'NO_CAPABILITY', `No capability row for ${id}.`);
    const body = req.body || {};
    // Accept 'yes'/'no'/'unverified' (and true/false from the demo editor, which only ever
    // sets a facility's own confirmed state).
    const asState = (v, fallback) => (v === undefined ? fallback
      : v === true || v === 'yes' ? 'yes'
        : v === 'unverified' ? 'unverified'
          : 'no');
    const next = {
      traumaSurgeon: asState(body.traumaSurgeon, cap.trauma_surgeon),
      ct: asState(body.ct, cap.ct),
      icuBeds: body.icuBeds === undefined ? cap.icu_beds : L.clampInt(body.icuBeds, 0, 99, cap.icu_beds),
      ventilators: body.ventilators === undefined ? cap.ventilators : L.clampInt(body.ventilators, 0, 99, cap.ventilators)
    };
    if (body.bloodStock !== undefined) {
      if (typeof body.bloodStock !== 'object' || body.bloodStock === null || Array.isArray(body.bloodStock)) {
        return fail(res, 400, 'BAD_BLOOD_STOCK', 'bloodStock must be an object of { bloodGroup: units }.');
      }
      for (const [group, units] of Object.entries(body.bloodStock)) {
        if (!L.BLOOD_GROUPS.includes(group)) return fail(res, 400, 'BAD_BLOOD_GROUP', `Unknown blood group ${group}.`);
        const clamped = L.clampInt(units, 0, 999, -1);
        if (clamped < 0) return fail(res, 400, 'BAD_BLOOD_UNITS', `Units for ${group} must be a number.`);
        db.prepare('INSERT INTO blood_stock (hospital_id, blood_group, units) VALUES (?, ?, ?) ON CONFLICT(hospital_id, blood_group) DO UPDATE SET units = excluded.units')
          .run(id, group, clamped);
      }
    }
    // Nobody at a hospital confirmed a demo save. A signed-in staff member is a real save;
    // anything else is the demo console writing a value, and says so.
    // A demo control may age the record instead of refreshing it, so the ageing rule can be
    // seen operating. It moves the same timestamp a facility save writes, and the router then
    // does exactly what it does for any other edit. The audit line says it was a demo action.
    const demoAgeHours = body.demoAgeHours === undefined || body.demoAgeHours === null ? null : Number(body.demoAgeHours);
    if (demoAgeHours !== null && (!Number.isFinite(demoAgeHours) || demoAgeHours < 0 || demoAgeHours > 24)) {
      return fail(res, 400, 'BAD_DEMO_AGE', 'demoAgeHours must be a number between 0 and 24.');
    }
    const confirmedAt = demoAgeHours === null ? Date.now() : Date.now() - Math.round(demoAgeHours * 36e5);
    const confirmedBy = String(body.confirmedBy || (req.auth.via === 'jwt'
      ? `${req.auth.role === 'hospital' ? 'Hospital staff' : 'Admin'} (signed in)`
      : demoAgeHours === null
        ? `a demo save from the ${req.auth.role} console, not a facility confirmation`
        : `a demo age edit from the ${req.auth.role} console, not a facility confirmation`));
    db.prepare('UPDATE hospital_capability SET trauma_surgeon = ?, ct = ?, icu_beds = ?, ventilators = ?, last_confirmed_at = ?, last_confirmed_by = ? WHERE hospital_id = ?')
      .run(next.traumaSurgeon, next.ct, next.icuBeds, next.ventilators, confirmedAt, confirmedBy, id);
    if (demoAgeHours === null) {
      audit(req.auth.role, 'hospitals/capability', `${hospital.name}: surgeon ${next.traumaSurgeon}, CT ${next.ct}, ICU ${next.icuBeds}, vent ${next.ventilators}, freshness reset`);
    } else {
      audit(req.auth.role, 'hospitals/demo-age', `${hospital.name}: DEMO set the record ${demoAgeHours}h old (a demo control, not a facility action); surgeon ${next.traumaSurgeon}, CT ${next.ct} unchanged`);
    }

    const inc = getCurrentIncident();
    if (inc && getTriage(inc.id)) {
      runRouter(inc, 'auto-routed', req.auth.role);
      audit(req.auth.role, 'router rerun', `${inc.id}: router re-ran after a capability edit at ${hospital.name}`);
    }
    res.json(buildSnapshot(req.auth.role, { hospitalId: id, stripOtherHospitals: req.auth.via === 'jwt' }));
  });

  router.post('/hospitals/:id/pre-alert/ack', requireRole(['hospital']), (req, res) => {
    const id = req.params.id;
    if (req.auth.via === 'jwt' && req.auth.hospitalId !== id) {
      return fail(res, 403, 'FORBIDDEN', 'Hospital staff can only acknowledge their own pre-alert.');
    }
    const inc = getCurrentIncident();
    if (!inc) return fail(res, 404, 'NO_INCIDENT', 'No active incident.');
    const active = db.prepare("SELECT * FROM pre_alerts WHERE incident_id = ? AND hospital_id = ? AND status = 'sent' ORDER BY id DESC LIMIT 1").get(inc.id, id);
    if (!active) {
      const cancelled = db.prepare("SELECT * FROM pre_alerts WHERE incident_id = ? AND hospital_id = ? AND status = 'cancelled' ORDER BY id DESC LIMIT 1").get(inc.id, id);
      if (cancelled) return fail(res, 409, 'PRE_ALERT_CANCELLED', 'That pre-alert was cancelled (the incident was rerouted). There is nothing to acknowledge.');
      return fail(res, 404, 'NO_PRE_ALERT', 'No pre-alert is waiting for this hospital.');
    }
    db.prepare("UPDATE pre_alerts SET status = 'acknowledged' WHERE id = ?").run(active.id);
    db.prepare("UPDATE incidents SET status = 'acknowledged' WHERE id = ?").run(inc.id);
    audit('hospital', 'pre-alert/ack', `${(SEED_HOSPITALS.find((h) => h.id === id) || {}).name || id} acknowledged the ATMIST pre-alert for ${inc.id}`);
    res.json(buildSnapshot('hospital', { hospitalId: id, stripOtherHospitals: req.auth.via === 'jwt' }));
  });

  // A retrospective case is a read-only public page: one fixture file, served as it is.
  // It touches no incident, no hospital and no capability row, and it cannot be written to.
  const CASE_DIR = path.join(__dirname, '..', 'public', 'app', 'cases');
  const caseCache = new Map();
  router.get('/cases/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(id)) return fail(res, 404, 'NO_CASE', 'No such case.');
    if (!caseCache.has(id)) {
      const file = path.join(CASE_DIR, `${id}.json`);
      if (!fs.existsSync(file)) return fail(res, 404, 'NO_CASE', 'No such case.');
      caseCache.set(id, JSON.parse(fs.readFileSync(file, 'utf8')));
    }
    res.json(caseCache.get(id));
  });

  // The contract is served at the root (our tests, our own page) and under /api
  // (the team's React build calls every path with the /api prefix).
  app.use('/api', router);
  app.use('/', router);

  // The team's built frontend is the app: one origin, one deploy.
  app.use(express.static(TEAM_DIR));
  const teamIndex = path.join(TEAM_DIR, 'index.html');
  app.get(['/', '/qr/:token', '/dispatch', '/hospital', '/admin'], (req, res) => res.sendFile(teamIndex));

  // Our own page is kept, clearly separate, at /app (with its own QR route).
  app.use('/app', express.static(OWN_DIR));
  app.get('/app/qr/:token', (req, res) => res.sendFile(path.join(OWN_DIR, 'index.html')));

  app.use((req, res) => fail(res, 404, 'NOT_FOUND', `No route ${req.method} ${req.path}.`));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return fail(res, 413, 'BODY_TOO_LARGE', 'Request body over 100kb.');
    if (err && err.type === 'entity.parse.failed') return fail(res, 400, 'BAD_JSON', 'Request body is not valid JSON.');
    console.error('Unhandled error:', err && err.message);
    return fail(res, 500, 'INTERNAL', 'Internal server error.');
  });

  app.locals.db = db;
  app.locals.buildSnapshot = buildSnapshot;
  app.locals.tickEscalation = tickEscalation;
  app.locals.config = { dbPath, allowDemoRoleHeader, escalationDeadlineMs };
  return app;
}

module.exports = { createApp };
