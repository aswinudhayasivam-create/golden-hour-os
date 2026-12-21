// Golden Hour OS — the app, as source.
//
// Recovered from the minified bundle the team shipped (public/team/assets/index-*.js) so the
// frontend can be read and rebuilt instead of scored as a black box: jsx()/jsxs() calls are
// back as JSX, the React namespaces are real imports, and the top-level components carry
// their names again. Component bodies still use short local identifiers from minification;
// they are being renamed as the file is worked on. Behaviour is unchanged.
//
// Build: `npm install && npm run build` in this folder writes ../public/team.
import * as React from 'react';
import { Fragment } from 'react';
import * as ReactDOM from 'react-dom/client';

const capState = (v, basis) => (v === `no` || v === false ? `no` : v === `yes` || v === true ? (basis === `assumption` ? `assumed` : `evidenced`) : `unverified`);
const capLabel = (v, basis) => ({ evidenced: `EVIDENCED`, assumed: `ASSUMED`, unverified: `UNVERIFIED`, no: `NO` }[capState(v, basis)]);
const capCls = (v, basis) => ({ evidenced: `bg-[#ecfdf3] border-[#12805c] text-[#0b5d42]`, assumed: `bg-[#eff8ff] border-[#175cd3] text-[#175cd3]`, unverified: `bg-[#fffaeb] border-[#f79009] text-[#b54708]`, no: `bg-[#fef3f2] border-[#d92d20] text-[#b42318]` }[capState(v, basis)]);
const capStyle = (v, basis) => ({ evidenced: null, assumed: { backgroundColor: `#eff8ff`, borderColor: `#175cd3`, color: `#175cd3` }, unverified: { backgroundColor: `#fffaeb`, borderColor: `#f79009`, color: `#b54708` }, no: null }[capState(v, basis)]);
const cycCap = (v) => (v === `yes` || v === true ? `no` : v === `no` || v === false ? `unverified` : `yes`);

var d = [`O+`, `O-`, `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`];
function clampInt(e, t, n, r) {
  let i = Number(e);
  return Number.isFinite(i) ? Math.max(t, Math.min(n, Math.round(i))) : r;
}
function computeTriage(e) {
  let t = clampInt(e.eye, 1, 4, 4),
    n = clampInt(e.verbal, 1, 5, 5),
    r = clampInt(e.motor, 1, 6, 6),
    i = clampInt(e.guideStepsDone, 0, 4, 0),
    a = t + n + r,
    o = a <= 8 ? `CRITICAL` : a <= 12 ? `SERIOUS` : `MINOR`,
    s = !!e.severeBleeding,
    c = !!e.breathingDifficulty,
    l = !!e.multiplePatients,
    u = !!e.noHelmetOrSeatbelt,
    d = [];
  s && d.push(`Severe bleeding`), c && d.push(`Breathing difficulty`), l && d.push(`More than one patient`), u && d.push(`No helmet/seatbelt`);
  let p = s || c;
  return {
    eye: t,
    verbal: n,
    motor: r,
    score: a,
    rawSeverity: o,
    severity: p ? `CRITICAL` : o,
    redFlagOverride: p,
    redFlags: d,
    extraAmbulanceRequested: l,
    headInjuryRisk: u,
    guideStepsDone: i
  };
}
function round1(e) {
  return Math.round(e * 10) / 10;
}
function staleHoursAt(e, t) {
  let n = Math.max(0, t - e);
  return Math.round(n / 36e5 * 10) / 10;
}
function scoreHospital(e, t, n, r) {
  let i = staleHoursAt(e.lastConfirmedAt, r),
    a = i > 6,
    o = i > 2 && i <= 6,
    s = e.bloodStock ? Number(e.bloodStock[n] ?? 0) : 0,
    c = Math.min(24, Math.max(0, s) * 4),
    l = e.traumaSurgeon ? 40 : 0,
    u = e.ct ? 30 : 0,
    d = e.icuBeds > 0 ? 15 : 0,
    f = e.ventilators > 0 ? 5 : 0,
    p = l + u + d + f + c,
    g = !e.traumaSurgeon || !e.ct,
    _ = t === `SERIOUS` && g ? 35 : 0,
    v = t === `CRITICAL` ? 2.5 : 1.5,
    y = round1(e.etaMinutes * v),
    b = o ? 25 : 0,
    x = round1(p - _ - y - b),
    S = e.traumaSurgeon && e.ct,
    C = [];
  e.traumaSurgeon && C.push(`surgeon +40`), e.ct && C.push(`CT +30`), e.icuBeds > 0 && C.push(`ICU ${e.icuBeds} +15`), e.ventilators > 0 && C.push(`ventilator +5`), C.push(`${n} blood ${s}u +${c}`);
  let w = [];
  _ > 0 && w.push(`soft gate -${_}`), b > 0 && w.push(`stale >2h -${b}`), w.push(`ETA ${e.etaMinutes}m -${y}`);
  let ee = `${C.join(`, `)} | ${w.join(`, `)}`,
    T = `Eligible`;
  if (a) T = `Excluded: data stale >6h (${i.toFixed(1)}h old)`;else if (t === `CRITICAL` && !S) {
    let t = [];
    e.traumaSurgeon || t.push(`no trauma surgeon`), e.ct || t.push(`no CT`), T = `Hard gate FAIL: ${t.join(`, `)}`;
  } else if (t === `SERIOUS` && !S) {
    let t = [];
    e.traumaSurgeon || t.push(`no trauma surgeon`), e.ct || t.push(`no CT`), T = `Eligible with -35 soft penalty (${t.join(`, `)})`;
  } else o && (T = `Eligible with -25 stale penalty (${i.toFixed(1)}h old)`);
  return {
    id: e.id,
    name: e.name,
    etaMinutes: e.etaMinutes,
    score: x,
    eligible: !a && (t !== `CRITICAL` || S),
    selected: !1,
    gatePass: S,
    staleExcluded: a,
    staleWarning: o,
    staleHours: i,
    reason: T,
    breakdown: ee,
    traumaSurgeon: e.traumaSurgeon,
    ct: e.ct,
    icuBeds: e.icuBeds,
    ventilators: e.ventilators
  };
}
function evaluateRouting(e, t, n, r) {
  let i = e.map(e => scoreHospital(e, t, n, r)),
    a = i.filter(e => !e.staleExcluded).sort((e, t) => e.etaMinutes - t.etaMinutes),
    o = i.filter(e => e.staleExcluded ? !1 : t !== `CRITICAL` || e.gatePass);
  o.sort((e, t) => t.score === e.score ? e.etaMinutes - t.etaMinutes : t.score - e.score);
  let s = o[0] ?? null,
    c = [...i].sort((e, t) => {
      if (s) {
        if (e.id === s.id) return -1;
        if (t.id === s.id) return 1;
      }
      return e.staleExcluded === t.staleExcluded ? t.score - e.score : e.staleExcluded ? -1 : 1;
    });
  if (s) {
    let e = c.map(e => e.id === s.id ? {
      ...e,
      selected: !0,
      reason: e.staleWarning ? `Eligible — SELECTED (${e.staleHours.toFixed(1)}h old, -25)` : `Eligible — SELECTED`
    } : e);
    return {
      blocked: !1,
      destination: {
        id: s.id,
        name: s.name,
        etaMinutes: s.etaMinutes
      },
      evaluated: e,
      overrideOptions: a,
      blockedReason: null,
      how: `auto-routed`
    };
  }
  return {
    blocked: !0,
    destination: null,
    evaluated: c,
    overrideOptions: a,
    blockedReason: `No fresh hospital (<=6h data) passes the CRITICAL hard gate (trauma surgeon + CT). Ambulance continues to scene; dispatcher must manually override or escalate.`,
    how: null
  };
}
function buildAtmist(e, t, n, r) {
  if (!e) return null;
  let i = e.patientAge?.trim() || `Not known`,
    a = e.detectedAt ? `${function (e) {
      try {
        return new Date(e).toLocaleTimeString(`en-IN`, {
          hour: `2-digit`,
          minute: `2-digit`,
          hour12: !1
        });
      } catch {
        return `Unknown`;
      }
    }(e.detectedAt)} (simulated clock)` : `Not known`,
    o = e.mechanism?.trim() || `Not known`,
    s = `Not known`;
  if (t) {
    let e = [];
    t.redFlags.includes(`Severe bleeding`) && e.push(`Severe bleeding reported`), t.redFlags.includes(`Breathing difficulty`) && e.push(`Breathing difficulty reported`), t.headInjuryRisk && e.push(`Head-injury risk (no helmet/seatbelt)`), t.redFlags.includes(`More than one patient`) && e.push(`Multiple patients at scene`), s = e.length > 0 ? e.join(`; `) : `No major danger signs reported by bystander`;
  }
  let c = t ? `GCS-style triage screen ${t.score}/15 (E${t.eye} V${t.verbal} M${t.motor}) — ${t.severity}${t.redFlagOverride ? ` (red-flag override)` : ``}` : `Triage pending — awaiting bystander assessment`,
    l = [];
  return e.guideStepsDone > 0 ? l.push(`Bystander completed ${e.guideStepsDone}/4 first-aid guide steps`) : l.push(`First-aid guide steps pending confirmation`), t?.extraAmbulanceRequested && l.push(`Extra ambulance requested for multiple patients`), r && l.push(r), {
    A_age: i,
    T_timeOfInjury: a,
    M_mechanism: o,
    I_injuries: s,
    S_signs: c,
    T_treatment: l.join(`. `),
    destination: n ? n.name : `PENDING (routing blocked)`,
    etaMinutes: n ? n.etaMinutes : 0,
    bloodGroup: e.bloodGroup ?? `Not known`,
    allergyWarning: e.allergyWarning ?? `None recorded`
  };
}
var demoClockScale = 30,
  escalationDeadlineMs = 2e4;
function seedHospitals(e) {
  return [{
    id: `city`,
    name: `Meridian General Hospital`,
    etaMinutes: 5,
    x: 22,
    y: 30,
    traumaSurgeon: !1,
    ct: !1,
    icuBeds: 2,
    ventilators: 1,
    lastConfirmedAt: e - 144e4,
    lastConfirmedBy: `Nurse Priya`,
    bloodStock: {
      "O+": 2,
      "O-": 0,
      "A+": 1,
      "A-": 0,
      "B+": 1,
      "B-": 0,
      "AB+": 0,
      "AB-": 0
    }
  }, {
    id: `metro`,
    name: `Metro Multispeciality`,
    etaMinutes: 8,
    x: 68,
    y: 24,
    traumaSurgeon: !0,
    ct: !1,
    icuBeds: 4,
    ventilators: 3,
    lastConfirmedAt: e - 36e5,
    lastConfirmedBy: `Dr. Rao`,
    bloodStock: {
      "O+": 4,
      "O-": 1,
      "A+": 3,
      "A-": 0,
      "B+": 2,
      "B-": 0,
      "AB+": 1,
      "AB-": 0
    }
  }, {
    id: `arogya`,
    name: `Riverside Trauma Centre`,
    etaMinutes: 12,
    x: 80,
    y: 72,
    traumaSurgeon: !0,
    ct: !0,
    icuBeds: 3,
    ventilators: 4,
    lastConfirmedAt: e - 72e4,
    lastConfirmedBy: `Dr. Meena`,
    bloodStock: {
      "O+": 6,
      "O-": 2,
      "A+": 4,
      "A-": 1,
      "B+": 3,
      "B-": 1,
      "AB+": 1,
      "AB-": 0
    }
  }, {
    id: `district`,
    name: `Hillview District Hospital`,
    etaMinutes: 15,
    x: 35,
    y: 82,
    traumaSurgeon: !0,
    ct: !0,
    icuBeds: 5,
    ventilators: 2,
    lastConfirmedAt: e - 27e6,
    lastConfirmedBy: `Staff Kumar`,
    bloodStock: {
      "O+": 8,
      "O-": 3,
      "A+": 5,
      "A-": 1,
      "B+": 4,
      "B-": 1,
      "AB+": 2,
      "AB-": 1
    }
  }];
}
function initialState(e = Date.now()) {
  return {
    hospitals: seedHospitals(e),
    ambulances: [{
      id: `AMB-07`,
      etaMinutes: 6,
      status: `available`,
      x: 45,
      y: 55
    }, {
      id: `AMB-12`,
      etaMinutes: 11,
      status: `available`,
      x: 15,
      y: 65
    }, {
      id: `AMB-21`,
      etaMinutes: 16,
      status: `available`,
      x: 88,
      y: 45
    }],
    incident: null,
    triage: null,
    routingDecisions: [],
    preAlerts: [],
    alerts: [],
    apiLog: [],
    escalation: null,
    supervisorAlarm: !1,
    guidanceSeconds: null,
    decisionSeconds: null
  };
}
var store = initialState();
function logApiCall(e, t, n, r = Date.now()) {
  store.apiLog.unshift({
    at: r,
    role: e,
    call: `${t} (simulated)`,
    summary: n
  }), store.apiLog.length > 100 && (store.apiLog.length = 100);
}
function cancelActivePreAlerts() {
  for (let e of store.preAlerts) (e.status === `sent` || e.status === `acknowledged`) && (e.status = `cancelled`, e.acknowledgedAt = null);
}
function fireAlerts(e, t) {
  store.alerts.some(e => e.type === `family_sms`) || store.alerts.push({
    type: `family_sms`,
    text: `Family SMS sent once: Crash alert at ${e}. Emergency team mobilising (simulated).`,
    at: t
  }), store.alerts.some(e => e.type === `volunteer`) || store.alerts.push({
    type: `volunteer`,
    text: `Nearby trained volunteer alert sent once: First-aid support requested near ${e} (simulated).`,
    at: t
  });
}
function tickEscalation(e = Date.now()) {
  if (!store.escalation || store.escalation.status !== `waiting` || !store.incident || e - store.escalation.startedAt < store.escalation.deadlineMs) return;
  store.escalation = {
    ...store.escalation,
    status: `timed-out`
  }, store.supervisorAlarm = !0;
  let t = function (e, t) {
    let n = e.map(e => scoreHospital(e, `CRITICAL`, `O+`, t)).filter(e => !e.staleExcluded);
    return n.length === 0 ? null : (n.sort((e, t) => e.etaMinutes - t.etaMinutes || t.score - e.score), n[0]);
  }(store.hospitals, e);
  if (t) {
    let n = store.hospitals.find(e => e.id === t.id),
      r = `AUTO-DEFAULT after escalation timeout: stabilise-then-transfer, supervisor alarmed`;
    store.incident = {
      ...store.incident,
      destinationId: n.id,
      destinationPending: !1,
      overrideReason: r,
      status: `pre_alert_sent`
    }, store.routingDecisions.push({
      decidedAt: e,
      blocked: !1,
      destinationId: n.id,
      how: `escalation-timeout`
    });
    let i = buildAtmist(store.incident, store.triage, n, r);
    cancelActivePreAlerts(), store.preAlerts.unshift({
      id: Date.now(),
      hospitalId: n.id,
      how: `escalation-timeout`,
      status: `sent`,
      at: e,
      atmist: i
    }), logApiCall(`system`, `ESCALATION_TIMEOUT`, `Supervisor alarmed. Auto-defaulted to ${n.name} (stabilise-then-transfer).`, e);
  }
}
function deriveRouting(e) {
  if (!store.incident || !store.triage) return null;
  let t = store.incident.bloodGroup ?? `O+`,
    n = evaluateRouting(store.hospitals, store.triage.severity, t, e),
    r = store.incident.destinationId,
    i = n.blocked ? null : n.destination?.id ?? null;
  if (store.routingDecisions.push({
    decidedAt: e,
    blocked: n.blocked,
    destinationId: i,
    how: n.blocked ? `blocked` : `auto-routed`
  }), store.decisionSeconds === null && (store.decisionSeconds = Math.max(0.1, Math.round((e - store.incident.detectedAt) / 1e3 * 10) / 10)), n.blocked) r && cancelActivePreAlerts(), store.incident = {
    ...store.incident,
    destinationId: null,
    destinationPending: !0,
    overrideReason: null,
    status: `destination_pending`
  };else if (i) {
    let t = store.hospitals.find(e => e.id === i),
      n = r !== i;
    if (store.incident = {
      ...store.incident,
      destinationId: i,
      destinationPending: !1,
      overrideReason: null,
      status: n ? `pre_alert_sent` : store.incident.status === `acknowledged` ? `acknowledged` : `pre_alert_sent`
    }, n) {
      let n = buildAtmist(store.incident, store.triage, t, null);
      cancelActivePreAlerts(), store.preAlerts.unshift({
        id: Date.now() + Math.floor(Math.random() * 1e3),
        hospitalId: i,
        how: `auto-routed`,
        status: `sent`,
        at: e,
        atmist: n
      });
    }
  }
  return n;
}
function refreshState(e, t = Date.now()) {
  tickEscalation(t);
  let n = null,
    r = null;
  if (store.incident && store.triage) {
    let e = store.incident.bloodGroup ?? `O+`,
      i = evaluateRouting(store.hospitals, store.triage.severity, e, t),
      a = store.routingDecisions[store.routingDecisions.length - 1],
      o = store.incident.destinationId ? store.hospitals.find(e => e.id === store.incident.destinationId) ?? null : null;
    n = a && (a.how === `override` || a.how === `escalation-timeout`) && o ? {
      blocked: !1,
      destination: {
        id: o.id,
        name: o.name,
        etaMinutes: o.etaMinutes
      },
      evaluated: (i.evaluated ?? []).map(e => ({
        ...e,
        selected: e.id === o.id,
        reason: e.id === o.id ? a.how === `escalation-timeout` ? `AUTO-DEFAULT (stabilise-then-transfer)` : `MANUAL OVERRIDE (stabilise-then-transfer)` : e.reason
      })),
      overrideOptions: i.overrideOptions,
      blockedReason: null,
      how: a.how
    } : i, r = buildAtmist(store.incident, store.triage, o, store.incident.overrideReason);
  }
  let i = store.routingDecisions.filter(e => e.how === `auto-routed`).length,
    a = store.routingDecisions.filter(e => e.blocked).length,
    o = store.routingDecisions.filter(e => e.how === `override` || e.how === `escalation-timeout`).length,
    s = store.preAlerts.map(e => {
      let t = store.hospitals.find(t => t.id === e.hospitalId)?.name ?? e.hospitalId;
      return {
        ...e,
        hospitalName: t,
        acknowledgedAt: e.acknowledgedAt ?? null
      };
    }),
    c = store.incident?.destinationId ? s.find(e => e.status === `acknowledged` && e.hospitalId === store.incident?.destinationId) : void 0,
    l = {
      simulated: !0,
      demoScale: demoClockScale,
      serverTime: t,
      hospitals: store.hospitals.map(e => ({
        ...e,
        bloodStock: e.bloodStock ? {
          ...e.bloodStock
        } : void 0
      })),
      ambulances: store.ambulances.map(e => ({
        ...e
      })),
      incident: store.incident ? {
        ...store.incident,
        preAlertAck: c && c.acknowledgedAt ? {
          hospitalId: c.hospitalId,
          hospitalName: c.hospitalName ?? c.hospitalId,
          acknowledgedAt: c.acknowledgedAt
        } : null
      } : null,
      triage: store.triage ? {
        ...store.triage,
        redFlags: [...store.triage.redFlags]
      } : null,
      routing: n,
      preAlerts: s,
      alerts: store.alerts.map(e => ({
        ...e
      })),
      apiLog: store.apiLog.map(e => ({
        ...e
      })),
      metrics: {
        routed: i,
        blocked: a,
        overridden: o,
        guidanceSeconds: store.guidanceSeconds,
        decisionSeconds: store.decisionSeconds
      },
      escalation: store.escalation ? {
        ...store.escalation
      } : null,
      supervisorAlarm: store.supervisorAlarm,
      atmist: r
    };
  return e === `bystander` ? {
    simulated: !0,
    demoScale: demoClockScale,
    serverTime: t,
    hospitals: l.hospitals.map(({
      bloodStock: e,
      ...t
    }) => ({
      ...t,
      lastConfirmedBy: ``
    })),
    ambulances: l.ambulances,
    incident: l.incident ? {
      id: l.incident.id,
      detectedAt: l.incident.detectedAt,
      qrOpenedAt: l.incident.qrOpenedAt,
      location: l.incident.location,
      mechanism: l.incident.mechanism,
      patientAge: l.incident.patientAge,
      allergyWarning: l.incident.allergyWarning,
      status: l.incident.status,
      ambulanceId: l.incident.ambulanceId,
      ambulanceDispatchedAt: l.incident.ambulanceDispatchedAt,
      destinationId: l.incident.destinationId,
      destinationPending: l.incident.destinationPending,
      guideStepsDone: l.incident.guideStepsDone
    } : null,
    triage: l.triage,
    routing: l.routing ? {
      blocked: l.routing.blocked,
      destination: l.routing.destination ? {
        name: l.routing.destination.name,
        etaMinutes: l.routing.destination.etaMinutes
      } : null
    } : null,
    preAlerts: [],
    alerts: [],
    apiLog: [],
    metrics: {
      routed: 0,
      blocked: 0,
      overridden: 0,
      guidanceSeconds: null,
      decisionSeconds: null
    },
    escalation: null,
    supervisorAlarm: !1,
    atmist: null
  } : l;
}
var mockAdapter = {
    async getState(e) {
      return refreshState(e);
    },
    async reset(e) {
      let t = Date.now();
      return store = initialState(t), logApiCall(e, `POST /reset`, `Mock state reset to Section 13 demo seed data.`, t), refreshState(e, t);
    },
    async createIncident(e, t) {
      let n = Date.now();
      return store.ambulances = store.ambulances.map(e => ({
        ...e,
        status: `available`
      })), store.escalation = null, store.supervisorAlarm = !1, store.alerts = [], store.preAlerts = [], store.triage = null, store.guidanceSeconds = null, store.decisionSeconds = null, store.incident = {
        id: `INC-${String(Math.floor(1e3 + n % 9e3))}`,
        detectedAt: n,
        qrOpenedAt: n,
        location: `Mock corridor (fictional, no real road)`,
        mechanism: `Two-wheeler crash (simulated)`,
        patientAge: `Approx. 30s`,
        bloodGroup: `O+`,
        allergyWarning: `private and not shown here; this demo records no condition, drug or blood type`,
        status: `detected`,
        ambulanceId: null,
        ambulanceDispatchedAt: null,
        destinationId: null,
        destinationPending: !1,
        guideStepsDone: 0,
        overrideReason: null
      }, logApiCall(t, `POST /incidents`, `Created ${store.incident.id} via QR (${e || `demo-tn-048`}).`, n), refreshState(t, n);
    },
    async submitTriage(e, t) {
      let n = Date.now();
      store.incident || (await mockAdapter.createIncident(`demo-tn-048`, t));
      let r = computeTriage(e);
      if (store.triage = r, store.guidanceSeconds = Math.max(0.1, Math.round((n - store.incident.qrOpenedAt) / 1e3 * 10) / 10), store.incident = {
        ...store.incident,
        guideStepsDone: r.guideStepsDone,
        status: `triage_submitted`
      }, !store.incident.ambulanceId) {
        let e = [...store.ambulances].filter(e => e.status === `available`).sort((e, t) => e.etaMinutes - t.etaMinutes)[0];
        e && (e.status = `dispatched`, store.incident = {
          ...store.incident,
          ambulanceId: e.id,
          ambulanceDispatchedAt: n,
          status: `ambulance_to_scene`
        });
      }
      fireAlerts(store.incident.location, n);
      let i = deriveRouting(n);
      return logApiCall(t, `POST /incidents/current/triage`, `GCS-style ${r.score}/15 (${r.severity}). Route: ${i?.blocked ? `BLOCKED` : i?.destination?.name ?? `none`}.`, n), refreshState(t, n);
    },
    async assignAmbulance(e, t) {
      let n = Date.now();
      if (!store.incident) throw Error(`No active incident.`);
      let r = store.incident.ambulanceId;
      if (r && r !== e) {
        let e = store.ambulances.find(e => e.id === r);
        e && (e.status = `available`);
      }
      let i = store.ambulances.find(t => t.id === e);
      if (!i) throw Error(`Ambulance ${e} not found.`);
      return i.status = `dispatched`, store.incident = {
        ...store.incident,
        ambulanceId: e,
        ambulanceDispatchedAt: n
      }, logApiCall(t, `POST /dispatch/assign`, `Assigned ${e}. Alerts not duplicated.`, n), refreshState(t, n);
    },
    async overrideDestination(e, t, n) {
      let r = Date.now();
      if (!store.incident) throw Error(`No active incident.`);
      if (!t.trim()) throw Error(`Override reason is required.`);
      let i = store.hospitals.find(t => t.id === e);
      if (!i) throw Error(`Hospital not found.`);
      let a = (r - i.lastConfirmedAt) / 36e5;
      if (a > 6) throw Error(`Override rejected: ${i.name} data is >6h stale (${a.toFixed(1)}h).`);
      let o = `${t.trim()} — Dispatcher manual override (stabilise-then-transfer)`;
      store.incident = {
        ...store.incident,
        destinationId: i.id,
        destinationPending: !1,
        overrideReason: o,
        status: `pre_alert_sent`
      }, store.escalation?.status === `waiting` && (store.escalation = {
        ...store.escalation,
        status: `replied`
      }), store.routingDecisions.push({
        decidedAt: r,
        blocked: !1,
        destinationId: i.id,
        how: `override`
      });
      let s = buildAtmist(store.incident, store.triage, i, o);
      return cancelActivePreAlerts(), store.preAlerts.unshift({
        id: r,
        hospitalId: i.id,
        how: `override`,
        status: `sent`,
        at: r,
        atmist: s
      }), logApiCall(n, `POST /dispatch/override`, `Manual override to ${i.name}.`, r), refreshState(n, r);
    },
    async escalate(e) {
      let t = Date.now();
      if (!store.incident) throw Error(`No active incident.`);
      return store.escalation = {
        startedAt: t,
        deadlineMs: escalationDeadlineMs,
        status: `waiting`
      }, store.supervisorAlarm = !1, logApiCall(e, `POST /dispatch/escalate`, `Escalated to district control (10:00 demo-time deadline).`, t), refreshState(e, t);
    },
    async replyEscalation(e) {
      let t = Date.now();
      if (!store.escalation) throw Error(`No active escalation.`);
      return store.escalation = {
        ...store.escalation,
        status: `replied`
      }, logApiCall(e, `POST /dispatch/escalate/reply`, `District control replied (simulated).`, t), refreshState(e, t);
    },
    async updateHospitalCapability(e, t, n) {
      let r = Date.now(),
        i = store.hospitals.find(t => t.id === e);
      if (!i) throw Error(`Hospital not found.`);
      if (t.traumaSurgeon !== void 0 && (i.traumaSurgeon = t.traumaSurgeon), t.ct !== void 0 && (i.ct = t.ct), t.icuBeds !== void 0 && (i.icuBeds = Math.max(0, t.icuBeds)), t.ventilators !== void 0 && (i.ventilators = Math.max(0, t.ventilators)), t.confirmedBy && (i.lastConfirmedBy = t.confirmedBy), i.lastConfirmedAt = r, t.bloodStock && i.bloodStock) for (let e of d) t.bloodStock[e] !== void 0 && (i.bloodStock[e] = Math.max(0, Number(t.bloodStock[e])));
      return store.incident && store.triage && deriveRouting(r), logApiCall(n, `PATCH /hospitals/${e}/capability`, `${i.name} capability updated and re-routed.`, r), refreshState(n, r);
    },
    async acknowledgePreAlert(e, t) {
      let n = Date.now(),
        r = store.preAlerts.find(t => t.hospitalId === e && t.status === `sent`);
      if (!r) throw Error(`No pending pre-alert for this hospital.`);
      let i = store.hospitals.find(t => t.id === e)?.name ?? e;
      return r.status = `acknowledged`, r.acknowledgedAt = n, r.hospitalName = i, store.incident && (store.incident = {
        ...store.incident,
        status: `acknowledged`
      }), logApiCall(t, `POST /hospitals/${e}/pre-alert/ack`, `${i} acknowledged pre-alert.`, n), refreshState(t, n);
    }
  },
  adapterMode = `real`,
  session = null;
function getAdapterMode() {
  return adapterMode;
}
function getSession() {
  return session;
}
async function apiFetch(e, t = {}) {
  let n = `${e}`,
    r = {
      "Content-Type": `application/json`
    };
  session?.token && t.role !== `bystander` ? r.Authorization = `Bearer ${session.token}` : t.role && (r[`X-Role`] = t.role, t.hospitalId && (r[`X-Hospital-Id`] = t.hospitalId));
  let i = await fetch(n, {
      method: t.method ?? `GET`,
      headers: r,
      body: t.body === void 0 ? void 0 : JSON.stringify(t.body)
    }),
    a = await i.json().catch(() => ({}));
  if (!i.ok) {
    let e = a?.error?.message || `Request failed (${i.status})`;
    throw Error(e);
  }
  return a;
}
var api = {
    async health() {
      return adapterMode === `mock` ? {
        ok: !0,
        service: `golden-hour-os-mock`,
        time: new Date().toISOString()
      } : apiFetch(`/api/health`);
    },
    async login(e, t) {
      if (adapterMode === `mock`) throw Error(`Switch to Real Backend mode to verify JWT login against SQLite.`);
      let n = await apiFetch(`/api/auth/login`, {
        method: `POST`,
        body: {
          username: e,
          password: t
        }
      });
      return session = n, n;
    },
    async getState(e) {
      return adapterMode === `mock` ? mockAdapter.getState(e) : apiFetch(`/api/state?role=${encodeURIComponent(e)}`, {
        method: `GET`,
        role: e
      });
    },
    async reset(e) {
      return adapterMode === `mock` ? mockAdapter.reset(e) : apiFetch(`/api/reset`, {
        method: `POST`,
        role: e
      });
    },
    async createIncident(e, t = `bystander`) {
      return adapterMode === `mock` ? mockAdapter.createIncident(e, t) : apiFetch(`/api/incidents`, {
        method: `POST`,
        role: t,
        body: {
          token: e
        }
      });
    },
    async submitTriage(e, t = `bystander`) {
      return adapterMode === `mock` ? mockAdapter.submitTriage(e, t) : apiFetch(`/api/incidents/current/triage`, {
        method: `POST`,
        role: t,
        body: e
      });
    },
    async assignAmbulance(e, t = `dispatch`) {
      return adapterMode === `mock` ? mockAdapter.assignAmbulance(e, t) : apiFetch(`/api/dispatch/assign`, {
        method: `POST`,
        role: t,
        body: {
          ambulanceId: e
        }
      });
    },
    async overrideDestination(e, t, n = `dispatch`) {
      return adapterMode === `mock` ? mockAdapter.overrideDestination(e, t, n) : apiFetch(`/api/dispatch/override`, {
        method: `POST`,
        role: n,
        body: {
          hospitalId: e,
          reason: t
        }
      });
    },
    async escalate(e = `dispatch`) {
      return adapterMode === `mock` ? mockAdapter.escalate(e) : apiFetch(`/api/dispatch/escalate`, {
        method: `POST`,
        role: e
      });
    },
    async replyEscalation(e = `dispatch`) {
      return adapterMode === `mock` ? mockAdapter.replyEscalation(e) : apiFetch(`/api/dispatch/escalate/reply`, {
        method: `POST`,
        role: e
      });
    },
    async updateHospitalCapability(e, t, n = `hospital`) {
      return adapterMode === `mock` ? mockAdapter.updateHospitalCapability(e, t, n) : apiFetch(`/api/hospitals/${encodeURIComponent(e)}/capability`, {
        method: `PATCH`,
        role: n,
        hospitalId: e,
        body: t
      });
    },
    async acknowledgePreAlert(e, t = `hospital`) {
      return adapterMode === `mock` ? mockAdapter.acknowledgePreAlert(e, t) : apiFetch(`/api/hospitals/${encodeURIComponent(e)}/pre-alert/ack`, {
        method: `POST`,
        role: t,
        hospitalId: e
      });
    }
  },
  hourMs = 36e5;
function formatMMSS(e) {
  let t = Math.max(0, Math.floor(e / 1e3)),
    n = Math.floor(t / 60),
    r = t % 60;
  return `${String(n).padStart(2, `0`)}:${String(r).padStart(2, `0`)}`;
}
function Countdown({
  detectedAt: e,
  demoScale: t = 30,
  variant: n = `navy`
}) {
  let [r, i] = React.useState(() => Date.now());
  React.useEffect(() => {
    let e = window.setInterval(() => i(Date.now()), 250);
    return () => window.clearInterval(e);
  }, []);
  let a = typeof e == `number` && e > 0,
    o = hourMs - (a ? Math.max(0, (r - e) * t) : 0),
    s = a && o <= 0;
  return n === `light` ? <div className="flex items-center justify-between gap-3 py-2 border-b border-[#e4e7ec]">{<span className="text-xs font-medium text-[#475467]">Golden Hour · demo ×{t}</span>}{s ? <span className="font-mono tabular-nums text-sm font-semibold text-[#d92d20]">ELAPSED {formatMMSS(-o)}</span> : <span className="font-mono tabular-nums text-sm font-semibold text-[#101828]">{formatMMSS(a ? o : hourMs)}</span>}</div> : <div className="flex flex-col items-end leading-none shrink-0">{<div className={`font-mono tabular-nums text-lg font-semibold tracking-tight whitespace-nowrap ${s ? `text-[#ff8a80]` : `text-white`}`}>{s ? `ELAPSED ${formatMMSS(-o)}` : formatMMSS(a ? o : hourMs)}</div>}{<span className="text-[11px] text-white/75 mt-1 whitespace-nowrap">Golden Hour · demo ×{t}</span>}</div>;
}
var kebabCase = e => e.replace(/([a-z0-9])([A-Z])/g, `$1-$2`).toLowerCase(),
  me = e => e.replace(/^([A-Z])|[\s-_]+(\w)/g, (e, t, n) => n ? n.toUpperCase() : t.toLowerCase()),
  he = e => {
    let t = me(e);
    return t.charAt(0).toUpperCase() + t.slice(1);
  },
  ge = (...e) => e.filter((e, t, n) => !!e && e.trim() !== `` && n.indexOf(e) === t).join(` `).trim(),
  _e = e => {
    for (let t in e) if (t.startsWith(`aria-`) || t === `role` || t === `title`) return !0;
  },
  ve = {
    xmlns: `http://www.w3.org/2000/svg`,
    width: 24,
    height: 24,
    viewBox: `0 0 24 24`,
    fill: `none`,
    stroke: `currentColor`,
    strokeWidth: 2,
    strokeLinecap: `round`,
    strokeLinejoin: `round`
  },
  ye = React.forwardRef(({
    color: e = `currentColor`,
    size: t = 24,
    strokeWidth: n = 2,
    absoluteStrokeWidth: r,
    className: i = ``,
    children: a,
    iconNode: o,
    ...s
  }, c) => React.createElement(`svg`, {
    ref: c,
    ...ve,
    width: t,
    height: t,
    stroke: e,
    strokeWidth: r ? Number(n) * 24 / Number(t) : n,
    className: ge(`lucide`, i),
    ...(!a && !_e(s) && {
      "aria-hidden": `true`
    }),
    ...s
  }, [...o.map(([e, t]) => React.createElement(e, t)), ...(Array.isArray(a) ? a : [a])])),
  k = (e, t) => {
    let n = React.forwardRef(({
      className: n,
      ...r
    }, i) => React.createElement(ye, {
      ref: i,
      iconNode: t,
      className: ge(`lucide-${kebabCase(he(e))}`, `lucide-${e}`, n),
      ...r
    }));
    return n.displayName = he(e), n;
  },
  A = k(`arrow-left`, [[`path`, {
    d: `m12 19-7-7 7-7`,
    key: `1l729n`
  }], [`path`, {
    d: `M19 12H5`,
    key: `x3x0zl`
  }]]),
  J = k(`arrow-right`, [[`path`, {
    d: `M5 12h14`,
    key: `1ays0h`
  }], [`path`, {
    d: `m12 5 7 7-7 7`,
    key: `xquz4c`
  }]]),
  Be = k(`bell-ring`, [[`path`, {
    d: `M10.268 21a2 2 0 0 0 3.464 0`,
    key: `vwvbt9`
  }], [`path`, {
    d: `M22 8c0-2.3-.8-4.3-2-6`,
    key: `5bb3ad`
  }], [`path`, {
    d: `M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326`,
    key: `11g9vi`
  }], [`path`, {
    d: `M4 2C2.8 3.7 2 5.7 2 8`,
    key: `tap9e0`
  }]]),
  Xe = k(`check`, [[`path`, {
    d: `M20 6 9 17l-5-5`,
    key: `1gmf2c`
  }]]),
  Se = k(`circle-check`, [[`circle`, {
    cx: `12`,
    cy: `12`,
    r: `10`,
    key: `1mglay`
  }], [`path`, {
    d: `m9 12 2 2 4-4`,
    key: `dzmm74`
  }]]),
  Ce = k(`clock`, [[`path`, {
    d: `M12 6v6l4 2`,
    key: `mmk7yg`
  }], [`circle`, {
    cx: `12`,
    cy: `12`,
    r: `10`,
    key: `1mglay`
  }]]),
  we = k(`hospital`, [[`path`, {
    d: `M12 7v4`,
    key: `xawao1`
  }], [`path`, {
    d: `M14 21v-3a2 2 0 0 0-4 0v3`,
    key: `1rgiei`
  }], [`path`, {
    d: `M14 9h-4`,
    key: `1w2s2s`
  }], [`path`, {
    d: `M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2`,
    key: `1tthqt`
  }], [`path`, {
    d: `M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16`,
    key: `dw4p4i`
  }]]),
  M = k(`minus`, [[`path`, {
    d: `M5 12h14`,
    key: `1ays0h`
  }]]),
  Te = k(`phone`, [[`path`, {
    d: `M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384`,
    key: `9njp5v`
  }]]),
  Ee = k(`plus`, [[`path`, {
    d: `M5 12h14`,
    key: `1ays0h`
  }], [`path`, {
    d: `M12 5v14`,
    key: `s699le`
  }]]),
  et = k(`qr-code`, [[`rect`, {
    width: `5`,
    height: `5`,
    x: `3`,
    y: `3`,
    rx: `1`,
    key: `1tu5fj`
  }], [`rect`, {
    width: `5`,
    height: `5`,
    x: `16`,
    y: `3`,
    rx: `1`,
    key: `1v8r4q`
  }], [`rect`, {
    width: `5`,
    height: `5`,
    x: `3`,
    y: `16`,
    rx: `1`,
    key: `1x03jg`
  }], [`path`, {
    d: `M21 16h-3a2 2 0 0 0-2 2v3`,
    key: `177gqh`
  }], [`path`, {
    d: `M21 21v.01`,
    key: `ents32`
  }], [`path`, {
    d: `M12 7v3a2 2 0 0 1-2 2H7`,
    key: `8crl2c`
  }], [`path`, {
    d: `M3 12h.01`,
    key: `nlz23k`
  }], [`path`, {
    d: `M12 3h.01`,
    key: `n36tog`
  }], [`path`, {
    d: `M12 16v.01`,
    key: `133mhm`
  }], [`path`, {
    d: `M16 12h1`,
    key: `1slzba`
  }], [`path`, {
    d: `M21 12v.01`,
    key: `1lwtk9`
  }], [`path`, {
    d: `M12 21v-1`,
    key: `1880an`
  }]]),
  Tt = k(`radio`, [[`path`, {
    d: `M16.247 7.761a6 6 0 0 1 0 8.478`,
    key: `1fwjs5`
  }], [`path`, {
    d: `M19.075 4.933a10 10 0 0 1 0 14.134`,
    key: `ehdyv1`
  }], [`path`, {
    d: `M4.925 19.067a10 10 0 0 1 0-14.134`,
    key: `1q22gi`
  }], [`path`, {
    d: `M7.753 16.239a6 6 0 0 1 0-8.478`,
    key: `r2q7qm`
  }], [`circle`, {
    cx: `12`,
    cy: `12`,
    r: `2`,
    key: `1c9p78`
  }]]),
  nt = k(`shield-check`, [[`path`, {
    d: `M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z`,
    key: `oel41y`
  }], [`path`, {
    d: `m9 12 2 2 4-4`,
    key: `dzmm74`
  }]]),
  Rt = k(`triangle-alert`, [[`path`, {
    d: `m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3`,
    key: `wmoenq`
  }], [`path`, {
    d: `M12 9v4`,
    key: `juzpu7`
  }], [`path`, {
    d: `M12 17h.01`,
    key: `p32p05`
  }]]),
  It = k(`volume-2`, [[`path`, {
    d: `M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z`,
    key: `uqj9uw`
  }], [`path`, {
    d: `M16 9a5 5 0 0 1 0 6`,
    key: `1q6k2b`
  }], [`path`, {
    d: `M19.364 18.364a9 9 0 0 0 0-12.728`,
    key: `ijwkga`
  }]]),
  At = k(`x`, [[`path`, {
    d: `M18 6 6 18`,
    key: `1bl5f8`
  }], [`path`, {
    d: `m6 6 12 12`,
    key: `d8bk6v`
  }]]);
function SignInDialog({
  open: e,
  onClose: t,
  onSessionChange: n
}) {
  let [r, i] = React.useState(``),
    [a, o] = React.useState(``),
    [s, c] = React.useState(!1),
    [u, d] = React.useState(null),
    f = getSession(),
    p = getAdapterMode() === `mock`;
  return e ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="login-modal-title">{<div className="w-full max-w-md bg-white border border-[#e4e7ec] rounded-[14px] shadow-xl p-6">{<div className="flex items-center justify-between mb-4">{<h2 id="login-modal-title" className="text-lg font-semibold text-[#101828]">Staff sign-in (JWT)</h2>}{<button type="button" onClick={t} className="p-2 text-[#475467] hover:text-[#101828] rounded-lg" aria-label="Close sign-in dialog">{<At className="w-5 h-5" />}</button>}</div>}{f ? <div className="space-y-4">{<div className="p-4 rounded-lg bg-[#f6f7f9] border border-[#e4e7ec] text-sm space-y-1">{<div className="font-semibold text-[#101828]">Signed in as {f.username}</div>}{<div className="text-[#475467]">Role: {f.role}{f.hospitalId ? ` · Hospital: ${f.hospitalId}` : ``}</div>}{<div className="text-xs text-[#667085]">Token held in memory only (cleared on reload).</div>}</div>}{<button type="button" onClick={function () {
          session = null, n(null), t();
        }} className="w-full py-2.5 px-4 rounded-lg bg-[#d92d20] text-white text-sm font-semibold hover:bg-[#b42318]">Sign out</button>}</div> : <form onSubmit={async function (e) {
        e.preventDefault(), d(null), c(!0);
        try {
          n(await api.login(r.trim(), a)), i(``), o(``), t();
        } catch (e) {
          d(e instanceof Error ? e.message : `Sign-in failed.`);
        } finally {
          c(!1);
        }
      }} className="space-y-4">{<p className="text-sm text-[#475467]">Sign in with a SQLite staff account for a verified JWT Bearer token. Demo usernames and passwords are listed in README.md. When demo header mode is enabled, staff screens also work directly without login.</p>}{p && <div className="p-3 rounded-lg bg-[#fef3c7] border border-[#f59e0b]/40 text-xs text-[#92400e]">SIMULATED mock adapter is active. Switch to Real Backend in Admin to test JWT login.</div>}{u && <div className="p-3 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-sm text-[#b42318]">{u}</div>}{<div className="space-y-1.5">{<label htmlFor="gh-username" className="block text-sm font-medium text-[#344054]">Username</label>}{<input id="gh-username" type="text" autoComplete="username" value={r} onChange={e => i(e.target.value)} placeholder="dispatch, arogya, or admin" className="w-full px-3 py-2.5 rounded-lg border border-[#d0d5dd] text-sm text-[#101828]" required={!0} />}</div>}{<div className="space-y-1.5">{<label htmlFor="gh-password" className="block text-sm font-medium text-[#344054]">Password</label>}{<input id="gh-password" type="password" autoComplete="current-password" value={a} onChange={e => o(e.target.value)} placeholder="Enter password" className="w-full px-3 py-2.5 rounded-lg border border-[#d0d5dd] text-sm text-[#101828]" required={!0} />}</div>}{<button type="submit" disabled={s || p} className="w-full py-2.5 px-4 rounded-lg bg-[#175cd3] text-white text-sm font-semibold hover:bg-[#154eb3] disabled:opacity-50">{s ? `Working...` : `Sign in`}</button>}</form>}</div>}</div> : null;
}
function SeverityPill({
  severity: e,
  compact: t = !1
}) {
  return <span className={`inline-flex items-center font-semibold tracking-wide rounded-md whitespace-nowrap shrink-0 ${t ? `px-2 py-0.5 text-[11px]` : `px-2.5 py-1 text-xs`} ${{
    CRITICAL: `bg-[#d92d20] text-white`,
    SERIOUS: `bg-[#dc8a03] text-white`,
    MINOR: `bg-[#12805c] text-white`
  }[e]}`}>{e}</span>;
}
function HomeScreen({
  state: e,
  busy: t,
  onSimulateQr: n,
  onReplayDemo: r,
  onReplayBlocked: i,
  onReset: a,
  onNavigate: o
}) {
  let s = [{
    title: `Bystander QR`,
    description: `Tamil/English first-aid guide, read-aloud text, 4-question triage, and fixed Call 112. Zero staff nav.`,
    href: `#/qr/demo-tn-048`,
    icon: et,
    role: `bystander`
  }, {
    title: `Dispatch`,
    description: `Golden Hour clock, schematic corridor map, ambulance assignment, hard-gate router table, override and escalation.`,
    href: `#/dispatch`,
    icon: Tt,
    role: `dispatch`
  }, {
    title: `Hospital`,
    description: `ATMIST pre-alert acknowledgement, cancelled reroute notice, capability and per-group blood stock editor.`,
    href: `#/hospital`,
    icon: we,
    role: `hospital`
  }, {
    title: `Admin`,
    description: `Measured event metrics, API audit log, live role-shaped state JSON viewer, and backend/mock adapter switch.`,
    href: `#/admin`,
    icon: nt,
    role: `admin`
  }];
  return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-8">{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-6 sm:p-8 shadow-sm">{<div className="max-w-3xl space-y-3">{<p className="text-xs font-medium text-[#175cd3]">NH-48 Corridor Prototype · Emergency Trauma Routing</p>}{<h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101828] [text-wrap:balance]">Golden Hour OS</h1>}{<p className="text-lg font-medium text-[#344054]">Scan. Guide. Route. Save.</p>}{<p className="text-sm sm:text-base text-[#475467] leading-relaxed">One connected emergency chain from vehicle QR scan to Tamil/English bystander guidance, GCS-style triage screen, CRITICAL hard-gate hospital routing, ambulance dispatch to scene, and ATMIST trauma-team pre-alert. Not the nearest hospital — the right hospital.</p>}</div>}{<div className="mt-6 flex flex-wrap items-center gap-3">{<button type="button" disabled={t} onClick={n} className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#175cd3] text-white text-sm font-semibold hover:bg-[#154eb3] disabled:opacity-50 whitespace-nowrap shrink-0">Simulate QR{<J className="w-4 h-4" />}</button>}{<button type="button" disabled={t} onClick={r} className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#12805c] text-white text-sm font-semibold hover:bg-[#0e684b] disabled:opacity-50 whitespace-nowrap shrink-0">Replay demo</button>}{<button type="button" disabled={t} onClick={i} className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#d92d20] text-white text-sm font-semibold hover:bg-[#b42318] disabled:opacity-50 whitespace-nowrap shrink-0">Replay blocked case</button>}{<button type="button" disabled={t} onClick={a} className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white border border-[#d0d5dd] text-[#344054] text-sm font-semibold hover:bg-[#f9fafb] disabled:opacity-50 whitespace-nowrap shrink-0">Reset</button>}</div>}{e?.incident && <div className="mt-6 pt-5 border-t border-[#e4e7ec] flex flex-wrap items-center gap-3 text-sm text-[#475467]">{<span className="font-mono font-semibold text-[#101828]">{e.incident.id}</span>}{<span aria-hidden="true">·</span>}{<span>{e.incident.location}</span>}{e.triage && <Fragment>{<span aria-hidden="true">·</span>}{<SeverityPill severity={e.triage.severity} compact={!0} />}{<span className="font-mono tabular-nums">{e.triage.score}/15 (E{e.triage.eye} V{e.triage.verbal} M{e.triage.motor})</span>}</Fragment>}{<span aria-hidden="true">·</span>}{<span className="font-medium text-[#101828]">{e.routing?.blocked ? `BLOCKED — Destination PENDING` : e.routing?.destination ? `Destination: ${e.routing.destination.name}` : `Awaiting triage`}</span>}</div>}</section>}{<section className="grid grid-cols-1 sm:grid-cols-2 gap-5">{s.map(e => {
        let TX = e.icon;
        return <button type="button" onClick={() => o(e.href)} className="group text-left bg-white border border-[#e4e7ec] rounded-[14px] p-6 shadow-sm hover:border-[#175cd3] transition-colors flex flex-col justify-between gap-4">{<div className="space-y-2.5">{<div className="flex items-center justify-between gap-2">{<div className="flex items-center gap-2.5">{<span className="w-9 h-9 rounded-lg bg-[#f2f4f7] text-[#0b2a4a] flex items-center justify-center shrink-0">{<TX className="w-5 h-5" />}</span>}{<h2 className="text-base font-semibold text-[#101828]">{e.title}</h2>}</div>}{<span className="text-xs text-[#667085]">Role: {e.role}</span>}</div>}{<p className="text-sm text-[#475467] leading-relaxed">{e.description}</p>}</div>}{<div className="flex items-center gap-1.5 text-sm font-medium text-[#175cd3] group-hover:translate-x-0.5 transition-transform">{<span>Open screen</span>}{<J className="w-4 h-4" />}</div>}</button>;
      })}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 text-sm text-[#475467] space-y-2">{<div className="font-semibold text-[#101828]">Production QR route & scope note</div>}{<p>In production, each vehicle carries a printed weatherproof QR sticker resolving to {<span className="font-mono text-[#101828]">/qr/:token</span>} (hash route {<span className="font-mono text-[#101828]">#/qr/:token</span>} in this prototype). Golden Hour OS strengthens emergency call 112 — it never replaces 112/108.</p>}{<p className="text-xs text-[#667085]">Simulated in prototype: crash detection (foreground only), GPS coordinates, hospital & ambulance seed data, family SMS, volunteer alerts, district reply, schematic SVG map, and Medical ID contents. All simulated items are explicitly labelled.</p>}</section>}</div>;
}
var guideSteps = [{
    en: `Stay calm. Do not remove the helmet.`,
    ta: `அமைதியாக இருங்கள். ஹெல்மெட்டை கழற்றாதீர்கள்.`
  }, {
    en: `Press a clean cloth firmly on bleeding. Do not stop pressing.`,
    ta: `இரத்தம் வரும் இடத்தில் சுத்தமான துணியை அழுத்திப் பிடியுங்கள். விடாதீர்கள்.`
  }, {
    en: `Do not move the person unless there is fire or traffic danger.`,
    ta: `தீ அல்லது போக்குவரத்து ஆபத்து இல்லையெனில் நபரை நகர்த்தாதீர்கள்.`
  }, {
    en: `Keep the airway clear. Loosen tight clothing around the neck.`,
    ta: `சுவாசப் பாதையை திறந்து வையுங்கள். கழுத்து இறுக்கத்தை தளர்த்துங்கள்.`
  }],
  ut = [{
    score: 4,
    en: `On their own`,
    ta: `தாமாகவே திறக்கிறார்கள்`
  }, {
    score: 3,
    en: `When spoken to`,
    ta: `பேசும்போது திறக்கிறார்கள்`
  }, {
    score: 2,
    en: `Only to pain`,
    ta: `வலிக்கும்போது மட்டுமே`
  }, {
    score: 1,
    en: `Not at all`,
    ta: `சுத்தமாகத் திறக்கவில்லை`
  }],
  dt = [{
    score: 5,
    en: `Normally`,
    ta: `இயல்பாகப் பேசுகிறார்கள்`
  }, {
    score: 4,
    en: `Confused`,
    ta: `குழப்பமாகப் பேசுகிறார்கள்`
  }, {
    score: 3,
    en: `Words only`,
    ta: `சில வார்த்தைகள் மட்டுமே`
  }, {
    score: 2,
    en: `Sounds only`,
    ta: `ஒலிகள் மட்டுமே`
  }, {
    score: 1,
    en: `No sound`,
    ta: `சத்தம் எதுவும் இல்லை`
  }],
  ft = [{
    score: 6,
    en: `Obeys commands`,
    ta: `சொல்வதைச் செய்கிறார்கள்`
  }, {
    score: 5,
    en: `Pushes pain away`,
    ta: `வலியைத் தள்ளிவிடுகிறார்கள்`
  }, {
    score: 4,
    en: `Pulls away`,
    ta: `கையை இழுத்துக்கொள்கிறார்கள்`
  }, {
    score: 3,
    en: `Bends abnormally`,
    ta: `அசாதாரணமாக வளைகிறார்கள்`
  }, {
    score: 2,
    en: `Straightens stiffly`,
    ta: `விறைப்பாக நேராகிறார்கள்`
  }, {
    score: 1,
    en: `No movement`,
    ta: `அசைவு எதுவும் இல்லை`
  }],
  pt = [{
    key: `severeBleeding`,
    en: `Severe bleeding`,
    ta: `அதிக இரத்தப்போக்கு`
  }, {
    key: `breathingDifficulty`,
    en: `Breathing difficulty`,
    ta: `சுவாசிப்பதில் சிரமம்`
  }, {
    key: `multiplePatients`,
    en: `More than one patient`,
    ta: `ஒன்றுக்கு மேற்பட்டோர் காயம்`
  }, {
    key: `noHelmetOrSeatbelt`,
    en: `No helmet / seatbelt`,
    ta: `ஹெல்மெட் / சீட்பெல்ட் இல்லை`
  }];
function BystanderScreen({
  token: e,
  state: t,
  busy: n,
  onStartIncident: r,
  onSubmitTriage: i
}) {
  let [a, o] = React.useState(`ta`),
    [s, c] = React.useState(0),
    [u, d] = React.useState([!1, !1, !1, !1]),
    [f, p] = React.useState(null),
    [m, h] = React.useState(3),
    [g, _] = React.useState(1),
    [v, y] = React.useState(2),
    [b, x] = React.useState({
      severeBleeding: !1,
      breathingDifficulty: !1,
      multiplePatients: !1,
      noHelmetOrSeatbelt: !1
    });
  // The ATMIST card reports the guide steps the incident carries. Tick the same boxes on
  // screen, once per incident, so the card and the checkboxes never disagree.
  let tickedFor = React.useRef(null);
  React.useEffect(() => {
    let e = t?.incident?.id,
      n = t?.incident?.guideStepsDone ?? 0;
    e && n > 0 && tickedFor.current !== e && (tickedFor.current = e, d([0, 1, 2, 3].map(t => t < n)));
  }, [t?.incident?.id, t?.incident?.guideStepsDone]);
  let S = t?.incident ?? null,
    C = t?.routing ?? null;
  return <div className="min-h-screen bg-[#f6f7f9] text-[#101828] pb-24">{<main className="max-w-[560px] mx-auto px-4 pt-5 space-y-4">{<div className="bg-white border border-[#e4e7ec] rounded-[14px] p-4 shadow-sm space-y-3">{<div className="flex items-start justify-between gap-3">{<div>{<h1 className="text-xl font-bold text-[#101828] leading-tight">{a === `ta` ? `உதவி வருகிறது` : `Help is coming`}</h1>}{<p className="text-xs text-[#667085] mt-1 font-mono">QR · {e}</p>}</div>}{<button type="button" onClick={() => o(e => e === `ta` ? `en` : `ta`)} className="px-3 py-2 min-h-[40px] rounded-lg border border-[#d0d5dd] bg-[#f9fafb] text-xs font-semibold text-[#101828] hover:bg-[#f2f4f7] whitespace-nowrap shrink-0">{a === `ta` ? `English` : `தமிழ்`}</button>}</div>}{<Countdown detectedAt={S?.detectedAt} demoScale={t?.demoScale ?? 30} variant="light" />}{S && S.qrToken && S.qrToken !== e && <div role="alert" className="p-3 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-xs text-[#b42318]"><span className="font-semibold">This sticker is not the active incident. </span>Scanned <span className="font-mono">{e}</span>, active <span className="font-mono">{S.qrToken}</span>. Triage will be refused until you scan the sticker on this vehicle.</div>}{<p className="text-xs text-[#475467] leading-relaxed">Location shared with dispatch (simulated GPS). Your phone location is not captured in this prototype. Medical details stay private: this screen shows no condition, no drug and no blood type.</p>}{S?.allergyWarning && <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#fef3c7] border border-[#f59e0b]/40 text-xs text-[#92400e]">{<Rt className="w-4 h-4 shrink-0 mt-0.5" />}{<div>{<span className="font-semibold">Medical details: </span>}{<span>{S.allergyWarning}</span>}</div>}</div>}{t?.simulated && <div className="p-2.5 rounded-lg bg-[#fef3c7] border border-[#f59e0b]/40 text-xs font-medium text-[#92400e]">SIMULATED — synthetic demo incident. No real crash, no real patient.</div>}</div>}{S ? s === 0 ? <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex items-center justify-between gap-2">{<div>{<h2 className="text-base font-bold text-[#101828]">{a === `ta` ? `முதலுதவி வழிகாட்டி (4 படிகள்)` : `First-aid guide (4 steps)`}</h2>}{<p className="text-xs text-[#667085] mt-0.5">{a === `ta` ? `செய்த படிகளைத் தொடவும்` : `Tap each step as you do it`}</p>}</div>}{<button type="button" onClick={function () {
            if (p(null), typeof window > `u` || !(`speechSynthesis` in window)) {
              p(a === `ta` ? `Tamil voice not available on this phone — please read the Tamil text below.` : `Speech voice not available on this phone — please read the text below.`);
              return;
            }
            let e = window.speechSynthesis,
              t = e.getVoices(),
              n = a === `ta` ? `ta` : `en`,
              r = t.find(e => e.lang.toLowerCase().startsWith(n));
            if (a === `ta` && !r) {
              p(`Tamil voice not available on this phone — please read the Tamil text below.`);
              return;
            }
            e.cancel();
            let i = guideSteps.map(e => a === `ta` ? e.ta : e.en).join(` `),
              o = new SpeechSynthesisUtterance(i);
            o.lang = a === `ta` ? `ta-IN` : `en-IN`, r && (o.voice = r), o.rate = 0.92, e.speak(o);
          }} className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg bg-[#175cd3] text-white text-xs font-semibold hover:bg-[#154eb3] whitespace-nowrap shrink-0">{<It className="w-4 h-4" />}{a === `ta` ? `கேள்` : `Listen`}</button>}</div>}{f && <div role="alert" className="p-3 rounded-lg bg-[#fef3c7] border border-[#f59e0b] text-xs font-semibold text-[#92400e]">{f}</div>}{<div className="space-y-2.5">{guideSteps.map((e, t) => {
            let n = u[t];
            return <button type="button" onClick={() => function (e) {
              d(t => t.map((t, n) => n === e ? !t : t));
            }(t)} className={`w-full min-h-[58px] text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${n ? `bg-[#ecfdf3] border-[#12805c] text-[#101828]` : `bg-white border-[#d0d5dd] text-[#101828] hover:bg-[#f9fafb]`}`}>{<span className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${n ? `bg-[#12805c] border-[#12805c] text-white` : `bg-white border-[#98a2b3]`}`}>{n ? <Xe className="w-4 h-4" /> : <span className="text-xs font-semibold text-[#475467]">{t + 1}</span>}</span>}{<div className="space-y-0.5">{<div className="text-sm font-semibold leading-snug">{a === `ta` ? e.ta : e.en}</div>}{<div className="text-xs text-[#667085] leading-snug">{a === `ta` ? e.en : e.ta}</div>}</div>}</button>;
          })}</div>}{<button type="button" onClick={() => c(1)} className="w-full min-h-[52px] px-5 py-4 rounded-xl bg-[#175cd3] text-white text-base font-semibold hover:bg-[#154eb3]">{a === `ta` ? `அடுத்து: 4 விரைவு கேள்விகள்` : `Next: 4 quick questions`}</button>}</section> : s === 1 ? <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex items-center justify-between">{<span className="text-xs font-semibold text-[#175cd3]">Question 1 of 4</span>}{<button type="button" onClick={() => c(0)} className="inline-flex items-center gap-1 text-xs font-medium text-[#475467] hover:text-[#101828]">{<A className="w-3.5 h-3.5" />} Back</button>}</div>}{<h2 className="text-lg font-bold text-[#101828]">{a === `ta` ? `கண்கள் திறக்கின்றனவா?` : `Do the eyes open?`}</h2>}{<div className="space-y-2.5">{ut.map(e => <button type="button" onClick={() => {
            h(e.score), c(2);
          }} className={`w-full min-h-[56px] px-4 py-3.5 rounded-xl border text-left transition-colors flex items-center justify-between ${m === e.score ? `bg-[#eff4ff] border-[#175cd3] text-[#101828]` : `bg-white border-[#d0d5dd] hover:bg-[#f9fafb]`}`}>{<div>{<div className="text-sm font-semibold">{a === `ta` ? e.ta : e.en}</div>}{<div className="text-xs text-[#667085]">{a === `ta` ? e.en : e.ta}</div>}</div>}{<span className="font-mono text-sm font-semibold text-[#475467]">E{e.score}</span>}</button>)}</div>}</section> : s === 2 ? <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex items-center justify-between">{<span className="text-xs font-semibold text-[#175cd3]">Question 2 of 4</span>}{<button type="button" onClick={() => c(1)} className="inline-flex items-center gap-1 text-xs font-medium text-[#475467] hover:text-[#101828]">{<A className="w-3.5 h-3.5" />} Back</button>}</div>}{<h2 className="text-lg font-bold text-[#101828]">{a === `ta` ? `அவர்கள் பேசுகிறார்களா?` : `Are they speaking?`}</h2>}{<div className="space-y-2.5">{dt.map(e => <button type="button" onClick={() => {
            _(e.score), c(3);
          }} className={`w-full min-h-[54px] px-4 py-3 rounded-xl border text-left transition-colors flex items-center justify-between ${g === e.score ? `bg-[#eff4ff] border-[#175cd3] text-[#101828]` : `bg-white border-[#d0d5dd] hover:bg-[#f9fafb]`}`}>{<div>{<div className="text-sm font-semibold">{a === `ta` ? e.ta : e.en}</div>}{<div className="text-xs text-[#667085]">{a === `ta` ? e.en : e.ta}</div>}</div>}{<span className="font-mono text-sm font-semibold text-[#475467]">V{e.score}</span>}</button>)}</div>}</section> : s === 3 ? <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex items-center justify-between">{<span className="text-xs font-semibold text-[#175cd3]">Question 3 of 4</span>}{<button type="button" onClick={() => c(2)} className="inline-flex items-center gap-1 text-xs font-medium text-[#475467] hover:text-[#101828]">{<A className="w-3.5 h-3.5" />} Back</button>}</div>}{<h2 className="text-lg font-bold text-[#101828]">{a === `ta` ? `அவர்கள் அசைகிறார்களா?` : `Are they moving?`}</h2>}{<div className="space-y-2.5">{ft.map(e => <button type="button" onClick={() => {
            y(e.score), c(4);
          }} className={`w-full min-h-[52px] px-4 py-3 rounded-xl border text-left transition-colors flex items-center justify-between ${v === e.score ? `bg-[#eff4ff] border-[#175cd3] text-[#101828]` : `bg-white border-[#d0d5dd] hover:bg-[#f9fafb]`}`}>{<div>{<div className="text-sm font-semibold">{a === `ta` ? e.ta : e.en}</div>}{<div className="text-xs text-[#667085]">{a === `ta` ? e.en : e.ta}</div>}</div>}{<span className="font-mono text-sm font-semibold text-[#475467]">M{e.score}</span>}</button>)}</div>}</section> : s === 4 ? <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex items-center justify-between">{<span className="text-xs font-semibold text-[#175cd3]">Question 4 of 4</span>}{<button type="button" onClick={() => c(3)} className="inline-flex items-center gap-1 text-xs font-medium text-[#475467] hover:text-[#101828]">{<A className="w-3.5 h-3.5" />} Back</button>}</div>}{<div>{<h2 className="text-lg font-bold text-[#101828]">{a === `ta` ? `ஆபத்து அறிகுறிகள்? (பொருந்தும் அனைத்தையும் தேர்ந்தெடுக்கவும்)` : `Danger signs? (tap all that apply)`}</h2>}</div>}{<div className="space-y-2.5">{pt.map(e => {
            let t = b[e.key];
            return <button type="button" onClick={() => x(t => ({
              ...t,
              [e.key]: !t[e.key]
            }))} className={`w-full min-h-[56px] px-4 py-3.5 rounded-xl border text-left transition-colors flex items-center justify-between ${t ? `bg-[#fef3f2] border-[#d92d20] text-[#101828]` : `bg-white border-[#d0d5dd] hover:bg-[#f9fafb]`}`}>{<div>{<div className="text-sm font-semibold">{a === `ta` ? e.ta : e.en}</div>}{<div className="text-xs text-[#667085]">{a === `ta` ? e.en : e.ta}</div>}</div>}{<span className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${t ? `bg-[#d92d20] border-[#d92d20] text-white` : `bg-white border-[#98a2b3]`}`}>{t && <Xe className="w-4 h-4" />}</span>}</button>;
          })}</div>}{<button type="button" disabled={n} onClick={async function () {
          let e = u.filter(Boolean).length;
          await i({
            eye: m,
            verbal: g,
            motor: v,
            ...b,
            guideStepsDone: e
          }), c(5);
        }} className="w-full min-h-[54px] px-5 py-4 rounded-xl bg-[#12805c] text-white text-base font-bold hover:bg-[#0e684b] disabled:opacity-50">{n ? `Working...` : a === `ta` ? `கட்டுப்பாட்டு அறைக்கு அனுப்பு` : `Send to dispatch`}</button>}</section> : <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="p-4 rounded-xl bg-[#ecfdf3] border border-[#12805c]/40 space-y-2">{<div className="text-base font-bold text-[#0b5d42]">Sent. Ambulance dispatched to this location.</div>}{C?.blocked ? <p className="text-sm text-[#101828] leading-relaxed">Destination is being decided by dispatch — ambulance is already coming to you. Keep pressing on bleeding.</p> : C?.destination ? <p className="text-sm text-[#101828] leading-relaxed">Destination hospital: {<span className="font-bold">{C.destination.name}</span>} · ETA {C.destination.etaMinutes} min. Keep pressing firmly on bleeding until the ambulance arrives.</p> : <p className="text-sm text-[#101828]">Ambulance is coming to your location. Keep pressing firmly on bleeding.</p>}</div>}{<div className="p-3.5 rounded-lg bg-[#f6f7f9] border border-[#e4e7ec] text-xs text-[#475467] leading-relaxed">{<span className="font-semibold text-[#101828]">Good Samaritan note: </span>}Under India's Motor Vehicles Act Sec. 134A (2019 amendment), bystanders who help crash victims in good faith are protected from civil and criminal liability. This is general guidance, not legal advice.</div>}{<button type="button" onClick={() => c(0)} className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white border border-[#d0d5dd] text-sm font-semibold text-[#101828] hover:bg-[#f9fafb]">Back to first-aid guide</button>}</section> : <div className="bg-white border border-[#e4e7ec] rounded-[14px] p-6 shadow-sm text-center space-y-4">{<h2 className="text-lg font-semibold text-[#101828]">{a === `ta` ? `விபத்து அறிக்கையைத் தொடங்கவும்` : `No active crash report yet`}</h2>}{<p className="text-sm text-[#475467]">{a === `ta` ? `முதலுதவி வழிகாட்டியையும் ஆம்புலன்ஸ் உதவியையும் தொடங்க கீழே அழுத்தவும்.` : `Tap below to start the first-aid guide and alert dispatch.`}</p>}{<button type="button" disabled={n} onClick={() => r(e)} className="w-full min-h-[54px] px-5 py-4 rounded-xl bg-[#d92d20] text-white text-base font-bold hover:bg-[#b42318] disabled:opacity-50">{n ? `Working...` : a === `ta` ? `தொடங்கு: விபத்தை இங்கே தெரிவிக்கவும்` : `Start: report crash here`}</button>}</div>}</main>}{<div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 border-t border-[#e4e7ec] px-4 py-2.5">{<div className="max-w-[560px] mx-auto">{<a href="tel:112" className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#d92d20] text-white text-base font-bold flex items-center justify-center gap-2 hover:bg-[#b42318]">{<Te className="w-5 h-5" />}CALL 112</a>}</div>}</div>}</div>;
}
var mapCenter = {
  x: 50,
  y: 50
};
function CorridorMap({
  hospitals: e,
  ambulances: t,
  incident: n,
  selectedHospitalId: r,
  demoScale: i = 30
}) {
  let [a, o] = React.useState(() => Date.now());
  React.useEffect(() => {
    let e = window.setInterval(() => o(Date.now()), 300);
    return () => window.clearInterval(e);
  }, []);
  let s = e => 36 + e / 100 * 528,
    c = e => 28 + e / 100 * 244,
    u = s(mapCenter.x),
    d = c(mapCenter.y),
    f = r ? e.find(e => e.id === r) ?? null : null;
  return <div className="bg-white border border-[#e4e7ec] rounded-[14px] overflow-hidden">{<div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e7ec]">{<h3 className="text-sm font-semibold text-[#101828]">Schematic corridor map</h3>}{<span className="text-xs text-[#667085]">Simulated · not a real map</span>}</div>}{<div className="p-3 bg-[#f9fafb]">{<svg viewBox="0 0 600 300" className="w-full h-auto rounded-lg bg-[#f2f4f7] border border-[#e4e7ec]" role="img" aria-label="Simulated schematic map showing crash point, hospitals, and ambulance positions">{<defs>{<pattern id="gh-grid" width="40" height="40" patternUnits="userSpaceOnUse">{<path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e4e7ec" strokeWidth="1" />}</pattern>}</defs>}{<rect width="600" height="300" fill="url(#gh-grid)" />}{<path d="M 0 185 Q 190 150 300 150 T 600 115" fill="none" stroke="#cbd5e1" strokeWidth="8" strokeLinecap="round" />}{<path d="M 0 185 Q 190 150 300 150 T 600 115" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="6 6" />}{<text x="16" y="172" fontSize="10" fill="#667085" fontFamily="IBM Plex Mono, monospace">NH-48 corridor</text>}{n && f && <line x1={u} y1={d} x2={s(f.x)} y2={c(f.y)} stroke="#12805c" strokeWidth="2.5" strokeDasharray="6 4" />}{e.map(e => {
          let t = s(e.x),
            n = c(e.y),
            i = e.id === r;
          return <g>{<rect x={t - 10} y={n - 10} width="20" height="20" rx="4" fill={i ? `#12805c` : `#ffffff`} stroke={i ? `#0b5d42` : `#475467`} strokeWidth="2" />}{<text x={t} y={n + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={i ? `#ffffff` : `#344054`}>H</text>}{<text x={t} y={n + 25} textAnchor="middle" fontSize="10" fontWeight={i ? `700` : `500`} fill={i ? `#12805c` : `#344054`}>{e.name.split(` `)[0]} · {e.etaMinutes}m</text>}</g>;
        })}{t.map(e => {
          let t = s(e.x),
            r = c(e.y),
            o = n?.ambulanceId === e.id,
            l = t,
            f = r,
            p = !1;
          if (o && n?.ambulanceDispatchedAt) {
            let o = e.etaMinutes * 6e4,
              s = Math.max(0, (a - n.ambulanceDispatchedAt) * i),
              c = Math.min(1, s / o);
            p = c >= 1, l = t + (u - t) * c, f = r + (d - r) * c;
          }
          return <g>{o && !p && <line x1={l} y1={f} x2={u} y2={d} stroke="#175cd3" strokeWidth="2" strokeDasharray="4 4" />}{<circle cx={l} cy={f} r="8" fill={o ? `#175cd3` : `#98a2b3`} stroke="#ffffff" strokeWidth="2" />}{<text x={l} y={f - 12} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={o ? `#175cd3` : `#667085`} fontFamily="IBM Plex Mono, monospace">{e.id}</text>}</g>;
        })}{n && <g>{<circle cx={u} cy={d} r="14" fill="#d92d20" fillOpacity="0.16" />}{<circle cx={u} cy={d} r="7" fill="#d92d20" stroke="#ffffff" strokeWidth="2" />}{<text x={u} y={d + 24} textAnchor="middle" fontSize="10" fontWeight="700" fill="#d92d20">{n.id}</text>}</g>}</svg>}{<div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-[#475467]">{<span className="inline-flex items-center gap-1.5">{<span className="w-2.5 h-2.5 rounded-full bg-[#d92d20]" />} Crash site</span>}{<span className="inline-flex items-center gap-1.5">{<span className="w-2.5 h-2.5 rounded-sm bg-[#12805c]" />} Selected hospital</span>}{<span className="inline-flex items-center gap-1.5">{<span className="w-2.5 h-2.5 rounded-full bg-[#175cd3]" />} Dispatched ambulance</span>}{<span className="inline-flex items-center gap-1.5">{<span className="w-2.5 h-2.5 rounded-full bg-[#98a2b3]" />} Available unit</span>}</div>}</div>}</div>;
}
function formatClockMMSS(e) {
  let t = Math.max(0, Math.ceil(e / 1e3)),
    n = Math.floor(t / 60),
    r = t % 60;
  return `${String(n).padStart(2, `0`)}:${String(r).padStart(2, `0`)}`;
}
function DispatchScreen({
  state: e,
  busy: t,
  onSimulateCrash: n,
  onReplayDemo: r,
  onReplayBlocked: i,
  onReset: a,
  onAssignAmbulance: o,
  onOverride: s,
  onEscalate: c,
  onReplyEscalation: u
}) {
  let [d, f] = React.useState(() => Date.now()),
    [p, m] = React.useState(`No gate-passing hospital; nearest stabilising centre`);
  React.useEffect(() => {
    let e = window.setInterval(() => f(Date.now()), 250);
    return () => window.clearInterval(e);
  }, []);
  let h = e?.incident ?? null,
    g = e?.triage ?? null,
    _ = e?.routing ?? null,
    v = e?.escalation ?? null,
    y = e?.demoScale ?? 30,
    b = h?.ambulanceId ? e?.ambulances.find(e => e.id === h.ambulanceId) ?? null : null,
    x = ``,
    S = !1;
  if (b && h?.ambulanceDispatchedAt) {
    let e = b.etaMinutes * 6e4 - Math.max(0, (d - h.ambulanceDispatchedAt) * y);
    e <= 0 ? (S = !0, x = `ARRIVED AT SCENE`) : x = `ETA ${formatClockMMSS(e)} (demo)`;
  }
  let C = 0;
  if (v && v.status === `waiting`) {
    let e = d - v.startedAt;
    C = Math.max(0, v.deadlineMs - e) * y;
  }
  let w = h?.destinationId && !_?.blocked && !h.destinationPending ? (e?.preAlerts ?? []).find(e => e.hospitalId === h.destinationId && (e.status === `acknowledged` || e.status === `sent`)) ?? null : null,
    ee = h?.preAlertAck && h.destinationId && h.preAlertAck.hospitalId === h.destinationId && !_?.blocked && !h.destinationPending ? h.preAlertAck : w?.status === `acknowledged` && w.acknowledgedAt ? {
      hospitalId: w.hospitalId,
      hospitalName: w.hospitalName ?? _?.destination?.name ?? w.hospitalId,
      acknowledgedAt: w.acknowledgedAt
    } : null;
  return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">{<div className="flex flex-wrap items-center justify-between gap-3">{<div>{<h1 className="text-2xl font-bold text-[#101828]">Dispatch</h1>}{<p className="text-xs text-[#667085] mt-0.5">Control room view · Right Hospital Router & live ambulance dispatch</p>}</div>}{<div className="flex flex-wrap items-center gap-2">{<button type="button" disabled={t} onClick={r} className="px-4 py-2 rounded-lg bg-[#12805c] text-white text-xs font-semibold hover:bg-[#0e684b] disabled:opacity-50 whitespace-nowrap shrink-0">Replay</button>}{<button type="button" disabled={t} onClick={i} className="px-4 py-2 rounded-lg bg-[#d92d20] text-white text-xs font-semibold hover:bg-[#b42318] disabled:opacity-50 whitespace-nowrap shrink-0">Replay blocked case</button>}{<button type="button" disabled={t} onClick={a} className="px-4 py-2 rounded-lg bg-white border border-[#d0d5dd] text-[#344054] text-xs font-semibold hover:bg-[#f9fafb] disabled:opacity-50 whitespace-nowrap shrink-0">Reset</button>}</div>}</div>}{e?.supervisorAlarm && <div role="alert" className="p-4 rounded-[14px] bg-[#d92d20] text-white flex items-center gap-3 shadow-sm">{<Be className="w-5 h-5 shrink-0" />}{<div className="text-sm font-semibold">SUPERVISOR ALARM — Escalation timed out without district reply. System auto-defaulted to the nearest fresh stabilising hospital (stabilise-then-transfer).</div>}</div>}{h ? <Fragment>{<div className="grid grid-cols-1 lg:grid-cols-5 gap-5">{<section className="lg:col-span-3 bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex flex-wrap items-start justify-between gap-3">{<div>{<div className="flex flex-wrap items-center gap-2 text-xs text-[#667085]">{<span className="font-mono font-semibold text-[#101828]">{h.id}</span>}{<span aria-hidden="true">·</span>}{<span>{h.location}</span>}{<span aria-hidden="true">·</span>}{<span>{h.patientAge}</span>}{h.bloodGroup && <Fragment>{<span aria-hidden="true">·</span>}{<span className="font-mono font-semibold text-[#101828]">Blood {h.bloodGroup}{h.bloodGroupAssumed ? ` (assumed)` : ``}</span>}</Fragment>}</div>}{<h2 className="text-base font-semibold text-[#101828] mt-1">{h.mechanism}</h2>}</div>}{g && <SeverityPill severity={g.severity} />}</div>}{g ? <div className="space-y-1.5 text-sm text-[#344054]">{<div>{<span className="font-semibold">GCS-style {g.score}/15</span>} {<span className="font-mono text-xs text-[#667085]">(E{g.eye} V{g.verbal} M{g.motor})</span>}{g.redFlagOverride && <span className="ml-2 text-xs font-semibold text-[#d92d20]">red-flag override</span>}</div>}{<div className="text-xs text-[#475467]">Red flags: {g.redFlags.length > 0 ? g.redFlags.join(` · `) : `None reported`}</div>}{g.extraAmbulanceRequested && <div className="text-xs font-semibold text-[#dc8a03]">Extra ambulance requested (multiple patients)</div>}</div> : <p className="text-sm text-[#667085]">Waiting for bystander triage answers from QR screen...</p>}{<div className="pt-3 border-t border-[#e4e7ec] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">{<div>{<div className="text-xs text-[#667085]">Assigned ambulance</div>}{<div className="font-semibold text-[#101828] mt-0.5 flex flex-wrap items-center gap-2">{<span className="font-mono">{b ? b.id : `Unassigned`}</span>}{x && <span className={`font-mono text-xs font-semibold ${S ? `text-[#12805c]` : `text-[#175cd3]`}`}>{x}</span>}</div>}</div>}{<div>{<div className="text-xs text-[#667085]">Destination</div>}{_?.blocked || h.destinationPending ? <div className="font-semibold text-[#d92d20] mt-0.5">PENDING — ambulance still goes to scene</div> : _?.destination ? <div className="font-semibold text-[#12805c] mt-0.5">{_.destination.name} ({_.destination.etaMinutes}m)</div> : <div className="font-medium text-[#667085] mt-0.5">Awaiting triage</div>}</div>}</div>}{ee ? <div role="status" className="p-3 rounded-lg bg-[#ecfdf3] border border-[#12805c]/40 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0b5d42]">{<div className="flex items-center gap-2 font-semibold">{<Se className="w-4 h-4 shrink-0" />}{<span>{ee.hospitalName} acknowledged — trauma team preparing</span>}</div>}{<span className="font-mono tabular-nums text-[#0b5d42]/90 whitespace-nowrap">{function (e) {
                try {
                  return new Date(e).toLocaleTimeString(`en-IN`, {
                    hour: `2-digit`,
                    minute: `2-digit`,
                    second: `2-digit`,
                    hour12: !1
                  });
                } catch {
                  return ``;
                }
              }(ee.acknowledgedAt)}</span>}</div> : w?.status === `sent` ? <div role="status" className="p-3 rounded-lg bg-[#eff4ff] border border-[#175cd3]/30 flex items-center gap-2 text-xs font-medium text-[#175cd3]">{<Ce className="w-4 h-4 shrink-0" />}{<span>{w.hospitalName ?? _?.destination?.name ?? `Hospital`} — pre-alert sent, waiting for acknowledgement</span>}</div> : null}{h.overrideReason && <div className="p-3 rounded-lg bg-[#fef3c7] border border-[#f59e0b]/40 text-xs text-[#92400e]">{<span className="font-semibold">Recorded override: </span>}{h.overrideReason}</div>}{<div className="pt-3 border-t border-[#e4e7ec] flex flex-wrap items-center gap-2">{e?.ambulances.map(e => {
              let n = h.ambulanceId === e.id;
              return <button type="button" disabled={t || n} onClick={() => o(e.id)} className={`px-3.5 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${n ? `bg-[#eff4ff] border-[#175cd3] text-[#175cd3] cursor-default` : `bg-white border-[#d0d5dd] text-[#344054] hover:bg-[#f9fafb]`}`}>{n ? `${e.id} assigned (ETA ${e.etaMinutes}m)` : `Assign ${e.id} (ETA ${e.etaMinutes}m)`}</button>;
            })}</div>}</section>}{<div className="lg:col-span-2">{<CorridorMap hospitals={e?.hospitals ?? []} ambulances={e?.ambulances ?? []} incident={h} selectedHospitalId={h.destinationId} demoScale={y} />}</div>}</div>}{_ && <section className="bg-white border border-[#e4e7ec] rounded-[14px] shadow-sm overflow-hidden">{<div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-[#e4e7ec]">{<div className="flex items-center gap-3">{<h2 className="text-base font-semibold text-[#101828]">Right Hospital Router</h2>}{_.blocked && <span className="px-2.5 py-0.5 rounded-md bg-[#d92d20] text-white text-xs font-semibold">BLOCKED</span>}</div>}{<span className="text-xs text-[#667085]">{g?.severity === `CRITICAL` ? `Hard gate: trauma surgeon + CT & data ≤6h before ranking` : `Soft gate (-35 missing surgeon/CT for SERIOUS) & data ≤6h`}</span>}</div>}{_.blocked && _.blockedReason && <div className="px-5 py-3 bg-[#fef3f2] border-b border-[#fecdca] text-sm text-[#b42318] flex items-start gap-2">{<Rt className="w-4 h-4 shrink-0 mt-0.5" />}{<span>{_.blockedReason}</span>}</div>}{<div className="overflow-x-auto">{<table className="w-full text-left border-collapse min-w-[640px]">{<thead>{<tr className="border-b border-[#e4e7ec] bg-[#f9fafb] text-xs font-semibold text-[#475467]">{<th className="py-3 px-4">Hospital</th>}{<th className="py-3 px-3 text-right">ETA</th>}{<th className="py-3 px-3 text-right">Score</th>}{<th className="py-3 px-4">Gate / reason</th>}{<th className="py-3 px-4">Breakdown</th>}</tr>}</thead>}{<tbody className="divide-y divide-[#e4e7ec] text-sm">{(_.evaluated ?? []).map(e => <tr className={e.selected ? `bg-[#ecfdf3]` : e.staleExcluded ? `bg-[#f9fafb] text-[#667085]` : `bg-white`}>{<td className="py-3 px-4 font-semibold text-[#101828]">{e.name}{<div className="text-xs font-normal text-[#667085] mt-0.5 font-mono tabular-nums">demo age {e.staleHours.toFixed(1)}h{e.staleExcluded ? ` · excluded >6h` : e.staleWarning ? ` · -25 stale` : ``}{e.pastCeiling ? ` · past the ${_?.ceiling?.minutes ?? 45}m ceiling` : ``}</div>}{e.corridorNote && <div className="text-xs font-normal text-[#b54708] mt-0.5">{e.corridorNote}</div>}{e.source && <div className="text-[11px] font-normal text-[#667085] mt-0.5">source: {e.source}</div>}</td>}{<td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{e.etaMinutes}m</td>}{<td className="py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">{Number(e.score).toFixed(2)}</td>}{<td className="py-3 px-4">{<span className={`text-xs font-semibold ${e.selected ? `text-[#12805c]` : e.staleExcluded ? `text-[#667085]` : e.gatePass ? `text-[#344054]` : `text-[#d92d20]`}`}>{e.reason}</span>}</td>}{<td className="py-3 px-4 text-xs text-[#475467] font-mono">{e.breakdown}</td>}</tr>)}</tbody>}</table>}</div>}{<p className="px-4 py-2.5 text-xs text-[#667085] border-t border-[#e4e7ec]">Ages here are demonstration values set by the demo, not facility reports. The rule is what decides in production: past 6 hours a record is excluded before ranking, from 2 to 6 hours it carries the -25 penalty. Kalaignar's 7.5 h is that exclusion operating, and the six dated documents in data/sources.csv are the rule applied to real evidence.</p>}</section>}{(_?.blocked || v) && <section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex flex-wrap items-center justify-between gap-2">{<h2 className="text-base font-semibold text-[#101828]">Blocked routing decision: manual override or escalation</h2>}{<span className="text-xs text-[#667085]">Only fresh hospitals (≤6h data) are eligible for override</span>}</div>}{<div className="space-y-1.5">{<label htmlFor="override-reason-input" className="block text-xs font-semibold text-[#344054]">Override reason (logged & labelled stabilise-then-transfer)</label>}{<input id="override-reason-input" type="text" value={p} onChange={e => m(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] text-sm text-[#101828]" placeholder="Enter clinical or operational reason" />}</div>}{<div className="flex flex-wrap gap-2">{(_?.overrideOptions ?? []).map(e => <button type="button" disabled={t || !p.trim()} onClick={() => s(e.id, p)} className="px-4 py-2.5 rounded-lg border border-[#d0d5dd] bg-white hover:bg-[#f9fafb] text-xs font-semibold text-[#101828] disabled:opacity-50">Override → {e.name} ({e.etaMinutes}m · {e.gatePass ? `gate PASS` : `gate FAIL`})</button>)}</div>}{<div className="pt-4 border-t border-[#e4e7ec] flex flex-wrap items-center justify-between gap-3">{v ? v.status === `waiting` ? <div className="w-full flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#fef3c7] border border-[#f59e0b]/40">{<div className="text-sm text-[#92400e]">{<span className="font-semibold">Waiting for district control reply · </span>}{<span className="font-mono tabular-nums font-bold">{formatClockMMSS(C)}</span>} {<span className="text-xs">demo-time deadline (auto-defaults on timeout)</span>}</div>}{<button type="button" disabled={t} onClick={u} className="px-4 py-2 rounded-lg bg-[#175cd3] text-white text-xs font-semibold hover:bg-[#154eb3]">Simulate district reply</button>}</div> : v.status === `replied` ? <div className="w-full p-3 rounded-lg bg-[#ecfdf3] border border-[#12805c]/30 text-sm text-[#0b5d42]">District control replied (simulated). Choose nearest stabilising hospital via override above.</div> : <div className="w-full p-3 rounded-lg bg-[#fef3f2] border border-[#d92d20]/30 text-sm text-[#b42318] font-medium">Escalation timed out — supervisor alarmed and auto-defaulted to nearest fresh stabilising hospital.</div> : <button type="button" disabled={t} onClick={c} className="px-4 py-2.5 rounded-lg bg-[#0b2a4a] text-white text-xs font-semibold hover:bg-[#133b66] disabled:opacity-50">Escalate to district control</button>}</div>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-3">{<div className="flex items-center justify-between">{<h2 className="text-base font-semibold text-[#101828]">Alerts</h2>}{<span className="text-xs text-[#667085]">Simulated · fired exactly once per incident</span>}</div>}{(e?.alerts ?? []).length === 0 ? <p className="text-sm text-[#667085]">No alerts fired yet.</p> : <div className="divide-y divide-[#e4e7ec]">{e.alerts.map((e, t) => <div className="py-2.5 text-sm text-[#344054]">{e.text}</div>)}</div>}</section>}</Fragment> : <div className="bg-white border border-[#e4e7ec] rounded-[14px] p-10 text-center space-y-4 shadow-sm">{<Tt className="w-8 h-8 text-[#667085] mx-auto" />}{<div className="space-y-1">{<h2 className="text-lg font-semibold text-[#101828]">No active incident</h2>}{<p className="text-sm text-[#475467]">Simulate a crash detection or run Replay to start the Golden Hour chain.</p>}</div>}{<button type="button" disabled={t} onClick={n} className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#175cd3] text-white text-sm font-semibold hover:bg-[#154eb3] disabled:opacity-50">Simulate crash detection</button>}</div>}</div>;
}
function HospitalScreen({
  state: e,
  busy: t,
  onUpdateCapability: n,
  onAcknowledgePreAlert: r
}) {
  let [i, a] = React.useState(`arogya`),
    o = e?.hospitals ?? [],
    s = o.find(e => e.id === i) ?? o[0];
  if (!s) return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8">{<div className="bg-white border border-[#e4e7ec] rounded-[14px] p-8 text-center text-sm text-[#475467]">Loading hospital console...</div>}</div>;
  let c = e?.serverTime ?? Date.now(),
    u = staleHoursAt(s.lastConfirmedAt, c),
    f = u > 6,
    p = u > 2 && u <= 6,
    m = (e?.preAlerts ?? []).filter(e => e.hospitalId === s.id),
    g = m.find(e => e.status === `sent` || e.status === `acknowledged`),
    _ = m.find(e => e.status === `cancelled`);
  function v(e, t) {
    if (!s?.bloodStock) return;
    let r = Math.max(0, (s.bloodStock[e] ?? 0) + t);
    n(s.id, {
      bloodStock: {
        [e]: r
      }
    });
  }
  let y = g?.atmist ?? e?.atmist;
  return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">{<div className="flex flex-wrap items-center justify-between gap-3">{<div>{<h1 className="text-2xl font-bold text-[#101828]">Hospital console</h1>}{<p className="text-xs text-[#667085] mt-0.5">ATMIST pre-alert acknowledgement & live capability editor (auto re-routes on save)</p>}</div>}</div>}{<div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#e4e7ec]/60 rounded-xl w-fit">{o.map(e => <button type="button" onClick={() => a(e.id)} className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${e.id === s.id ? `bg-white text-[#101828] shadow-sm` : `text-[#475467] hover:text-[#101828]`}`}>{e.name}</button>)}</div>}{<div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex flex-wrap items-center justify-between gap-2">{<h2 className="text-base font-semibold text-[#101828]">ATMIST Pre-alert</h2>}{g ? <span className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${g.status === `acknowledged` ? `bg-[#12805c] text-white` : `bg-[#175cd3] text-white`}`}>{g.status} · {g.how}</span> : <span className="text-xs text-[#667085]">No active pre-alert</span>}</div>}{_ && !g && <div className="p-3.5 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-sm font-medium text-[#b42318]">Previous pre-alert was cancelled (rerouted)</div>}{_ && g && <div className="p-3 rounded-lg bg-[#f9fafb] border border-[#e4e7ec] text-xs text-[#667085]">Note: An earlier pre-alert for this hospital was cancelled (rerouted) and replaced by the active pre-alert below.</div>}{g && y ? <Fragment>{<div className="border border-[#e4e7ec] rounded-lg overflow-hidden">{<table className="w-full text-left border-collapse text-sm">{<tbody className="divide-y divide-[#e4e7ec]">{[[`Age`, y.A_age || `Not known`], [`Time of injury`, y.T_timeOfInjury || `Not known`], [`Mechanism`, y.M_mechanism || `Not known`], [`Injuries`, y.I_injuries || `Not known`], [`Signs`, y.S_signs || `Not known`], [`Treatment given`, y.T_treatment || `Not known`], [`Destination`, y.destination || `Not known`], [`ETA`, `${y.etaMinutes} min`], [`Blood group`, y.bloodGroup || `Not known`]].map(([e, t]) => <tr>{<th className="py-2.5 px-3 bg-[#f9fafb] text-xs font-mono font-semibold text-[#475467] w-36 align-top">{e}</th>}{<td className="py-2.5 px-3 text-sm text-[#101828]">{t}</td>}</tr>)}</tbody>}</table>}</div>}{g.status === `sent` ? <button type="button" disabled={t} onClick={() => r(s.id)} className="w-full min-h-[48px] px-4 py-3 rounded-lg bg-[#12805c] text-white text-sm font-semibold hover:bg-[#0e684b] disabled:opacity-50">{t ? `Working...` : `Acknowledge — trauma team preparing`}</button> : <div className="flex items-center gap-2 p-3 rounded-lg bg-[#ecfdf3] border border-[#12805c]/30 text-sm font-medium text-[#0b5d42]">{<Se className="w-4 h-4 shrink-0" />}Trauma team preparing, blood ready.</div>}</Fragment> : <p className="text-sm text-[#667085] py-6 text-center">{_ ? `This hospital is no longer the assigned destination.` : `No patient pre-alert is currently routed to this hospital.`}</p>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-5">{<div>{<h2 className="text-base font-semibold text-[#101828]">Capability editor</h2>}{<p className="text-xs text-[#667085] mt-1 leading-relaxed"><span className="font-semibold text-[#0b5d42]">Evidenced</span>: a cited source supports it. <span className="font-semibold text-[#175cd3]">Assumed</span>: no source either way. <span className="font-semibold text-[#b54708]">Unverified</span>: the record was checked and does not evidence it, which is not the same as no.</p>}{<p className={`text-xs mt-1 flex items-center gap-1.5 ${f ? `text-[#d92d20] font-semibold` : p ? `text-[#dc8a03] font-semibold` : `text-[#475467]`}`}>{(f || p) && <Rt className="w-3.5 h-3.5 shrink-0" />}{<span>Last saved {<span className="font-mono tabular-nums">{u.toFixed(1)}h</span>} ago by {s.lastConfirmedBy || `the demo setup, not a facility confirmation`}{f ? ` — STALE >6h (excluded from routing & override)` : p ? ` — STALE >2h (−25 penalty)` : ``}</span>}</p>}</div>}{<div className="grid grid-cols-2 gap-3">{<button type="button" disabled={t} onClick={() => n(s.id, {
            traumaSurgeon: cycCap(s.traumaSurgeon)
          })} className={`p-3.5 rounded-xl border text-left transition-colors ${capCls(s.traumaSurgeon, s.surgeonBasis)}`} style={capStyle(s.traumaSurgeon, s.surgeonBasis)}>{<div className="text-xs font-medium opacity-80">Trauma surgeon</div>}{<div className="text-lg font-bold mt-0.5">{capLabel(s.traumaSurgeon, s.surgeonBasis)}</div>}</button>}{<button type="button" disabled={t} onClick={() => n(s.id, {
            ct: cycCap(s.ct)
          })} className={`p-3.5 rounded-xl border text-left transition-colors ${capCls(s.ct, s.ctBasis)}`} style={capStyle(s.ct, s.ctBasis)}>{<div className="text-xs font-medium opacity-80">CT scanner</div>}{<div className="text-lg font-bold mt-0.5">{capLabel(s.ct, s.ctBasis)}</div>}</button>}</div>}{<div className="p-3 rounded-xl border border-dashed border-[#f59e0b]/70 bg-[#fffbeb] space-y-2">{<div className="text-[11px] font-semibold text-[#92400e]">DEMO CONTROLS &middot; not a facility action</div>}{<div className="flex flex-wrap gap-2">{<button type="button" disabled={t} onClick={() => n(s.id, {
            demoAgeHours: 7
          })} className="px-3 py-1.5 rounded-lg border border-[#f59e0b]/60 bg-white text-[11px] font-semibold text-[#92400e] disabled:opacity-50">Demo: age this record 7 h</button>}{<button type="button" disabled={t} onClick={() => n(s.id, {})} className="px-3 py-1.5 rounded-lg border border-[#12805c]/40 bg-white text-[11px] font-semibold text-[#0b5d42] disabled:opacity-50">Demo: confirm now</button>}</div>}</div>}{<div className="grid grid-cols-2 gap-3">{<div className="p-3 rounded-xl border border-[#e4e7ec] flex items-center justify-between">{<div>{<div className="text-xs text-[#667085]">ICU beds</div>}{<div className="text-lg font-bold font-mono tabular-nums text-[#101828]">{s.icuBeds}</div>}</div>}{<div className="flex items-center gap-1">{<button type="button" disabled={t || s.icuBeds <= 0} onClick={() => n(s.id, {
                icuBeds: Math.max(0, s.icuBeds - 1)
              })} aria-label="Decrease ICU beds" className="w-8 h-8 rounded-lg border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<M className="w-4 h-4" />}</button>}{<button type="button" disabled={t} onClick={() => n(s.id, {
                icuBeds: s.icuBeds + 1
              })} aria-label="Increase ICU beds" className="w-8 h-8 rounded-lg border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<Ee className="w-4 h-4" />}</button>}</div>}</div>}{<div className="p-3 rounded-xl border border-[#e4e7ec] flex items-center justify-between">{<div>{<div className="text-xs text-[#667085]">Ventilators</div>}{<div className="text-lg font-bold font-mono tabular-nums text-[#101828]">{s.ventilators}</div>}</div>}{<div className="flex items-center gap-1">{<button type="button" disabled={t || s.ventilators <= 0} onClick={() => n(s.id, {
                ventilators: Math.max(0, s.ventilators - 1)
              })} aria-label="Decrease ventilators" className="w-8 h-8 rounded-lg border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<M className="w-4 h-4" />}</button>}{<button type="button" disabled={t} onClick={() => n(s.id, {
                ventilators: s.ventilators + 1
              })} aria-label="Increase ventilators" className="w-8 h-8 rounded-lg border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<Ee className="w-4 h-4" />}</button>}</div>}</div>}</div>}{<div className="space-y-2.5">{<div className="text-xs font-semibold text-[#344054]">Blood stock per group (units){s.bloodStockPublished === false && <span className="ml-1.5 font-normal text-[#b54708]">· not published by this facility, so the zeros below are the demo blank slate and not a stock count</span>}</div>}{<div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">{d.map(e => {
              let n = s.bloodStock?.[e] ?? 0;
              return <div className="p-2.5 rounded-lg border border-[#e4e7ec] flex flex-col gap-2">{<div className="flex items-center justify-between">{<span className="text-xs font-bold font-mono text-[#101828]">{e}</span>}{<span className="text-sm font-bold font-mono tabular-nums text-[#101828]">{n}</span>}</div>}{<div className="flex items-center gap-1">{<button type="button" disabled={t || n <= 0} onClick={() => v(e, -1)} aria-label={`Decrease ${e} units`} className="flex-1 h-7 rounded border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<M className="w-3.5 h-3.5" />}</button>}{<button type="button" disabled={t} onClick={() => v(e, 1)} aria-label={`Increase ${e} units`} className="flex-1 h-7 rounded border border-[#d0d5dd] flex items-center justify-center hover:bg-[#f9fafb] disabled:opacity-40">{<Ee className="w-3.5 h-3.5" />}</button>}</div>}</div>;
            })}</div>}</div>}{<p className="text-xs text-[#667085]">Any capability or blood stock edit resets freshness to now and immediately re-runs the router for the active incident.</p>}</section>}</div>}</div>;
}
function AdminScreen({
  state: e,
  adapterMode: t,
  busy: n,
  onSwitchAdapter: r,
  onReset: i
}) {
  let a = e?.metrics;
  return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">{<div className="flex flex-wrap items-center justify-between gap-3">{<div>{<h1 className="text-2xl font-bold text-[#101828]">Admin & integration</h1>}{<p className="text-xs text-[#667085] mt-0.5">Measured metrics from events · API audit log · live role-shaped state JSON</p>}</div>}{<div className="flex flex-wrap items-center gap-2">{<div className="flex items-center p-1 bg-[#e4e7ec]/60 rounded-lg">{<button type="button" disabled={n} onClick={() => r(`real`)} className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${t === `real` ? `bg-white text-[#101828] shadow-sm` : `text-[#475467] hover:text-[#101828]`}`}>Real SQLite backend</button>}{<button type="button" disabled={n} onClick={() => r(`mock`)} className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${t === `mock` ? `bg-[#fef3c7] text-[#92400e] shadow-sm` : `text-[#475467] hover:text-[#101828]`}`}>Mock (fictional)</button>}</div>}{<button type="button" disabled={n} onClick={i} className="px-4 py-2 rounded-lg bg-white border border-[#d0d5dd] text-[#344054] text-xs font-semibold hover:bg-[#f9fafb] disabled:opacity-50 whitespace-nowrap shrink-0">Reset</button>}</div>}</div>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-4">{<div className="flex flex-wrap items-center justify-between gap-2">{<h2 className="text-base font-semibold text-[#101828]">Measured metrics</h2>}{<span className="text-xs text-[#667085]">Computed from routing_decisions & timestamps (real-time seconds; demo clock ×{e?.demoScale ?? 30})</span>}</div>}{<div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-1">{<div className="border-t border-[#e4e7ec] pt-3">{<div className="text-xs text-[#667085]">Guidance · real seconds</div>}{<div className="text-2xl font-bold font-mono tabular-nums text-[#101828] mt-1">{a?.guidanceSeconds !== null && a?.guidanceSeconds !== void 0 ? `${a.guidanceSeconds}s` : `—`}</div>}</div>}{<div className="border-t border-[#e4e7ec] pt-3">{<div className="text-xs text-[#667085]">Decision · real seconds</div>}{<div className="text-2xl font-bold font-mono tabular-nums text-[#101828] mt-1">{a?.decisionSeconds !== null && a?.decisionSeconds !== void 0 ? `${a.decisionSeconds}s` : `—`}</div>}</div>}{<div className="border-t border-[#e4e7ec] pt-3">{<div className="text-xs text-[#667085]">Auto-routed</div>}{<div className="text-2xl font-bold font-mono tabular-nums text-[#12805c] mt-1">{a?.routed ?? 0}</div>}</div>}{<div className="border-t border-[#e4e7ec] pt-3">{<div className="text-xs text-[#667085]">Blocked</div>}{<div className="text-2xl font-bold font-mono tabular-nums text-[#d92d20] mt-1">{a?.blocked ?? 0}</div>}</div>}{<div className="border-t border-[#e4e7ec] pt-3">{<div className="text-xs text-[#667085]">Overridden / timeout</div>}{<div className="text-2xl font-bold font-mono tabular-nums text-[#dc8a03] mt-1">{a?.overridden ?? 0}</div>}</div>}</div>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] shadow-sm overflow-hidden">{<div className="flex items-center justify-between px-5 py-4 border-b border-[#e4e7ec]">{<h2 className="text-base font-semibold text-[#101828]">API audit log</h2>}{<span className="text-xs text-[#667085]">{t === `mock` ? `SIMULATED (mock adapter)` : `Persisted in SQLite`}</span>}</div>}{(e?.apiLog ?? []).length === 0 ? <p className="p-6 text-sm text-[#667085] text-center">No logged API calls yet.</p> : <div className="overflow-x-auto max-h-80 overflow-y-auto">{<table className="w-full text-left border-collapse min-w-[640px]">{<thead className="sticky top-0 bg-[#f9fafb] border-b border-[#e4e7ec] text-xs font-semibold text-[#475467]">{<tr>{<th className="py-2.5 px-4 w-24">Time</th>}{<th className="py-2.5 px-3 w-24">Role</th>}{<th className="py-2.5 px-3 w-52">Call</th>}{<th className="py-2.5 px-4">Summary</th>}</tr>}</thead>}{<tbody className="divide-y divide-[#e4e7ec] text-xs">{e.apiLog.map((e, t) => <tr>{<td className="py-2.5 px-4 font-mono tabular-nums text-[#667085] whitespace-nowrap">{function (e) {
                  try {
                    return new Date(e).toLocaleTimeString(`en-IN`, {
                      hour: `2-digit`,
                      minute: `2-digit`,
                      second: `2-digit`,
                      hour12: !1
                    });
                  } catch {
                    return String(e);
                  }
                }(e.at)}</td>}{<td className="py-2.5 px-3 font-medium text-[#101828] whitespace-nowrap">{e.role}</td>}{<td className="py-2.5 px-3 font-mono text-[#175cd3] whitespace-nowrap">{e.call}</td>}{<td className="py-2.5 px-4 text-[#344054]">{e.summary}</td>}</tr>)}</tbody>}</table>}</div>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] shadow-sm overflow-hidden">{<div className="flex items-center justify-between px-5 py-4 border-b border-[#e4e7ec]">{<h2 className="text-base font-semibold text-[#101828]">Live state JSON (staff role shape)</h2>}{<span className="text-xs text-[#667085]">Bystander shape strips blood, ATMIST, breakdown & log server-side</span>}</div>}{<pre className="p-4 bg-[#0f172a] text-[#e2e8f0] text-xs font-mono overflow-x-auto max-h-96 overflow-y-auto leading-relaxed">{JSON.stringify(e, null, 2)}</pre>}</section>}</div>;
}
function parseRoute(e) {
  let t = e.replace(/^#/, ``) || `/`;
  return t.startsWith(`/qr/`) ? {
    screen: `qr`,
    token: t.slice(4).split(`?`)[0].trim() || `demo-tn-048`
  } : t === `/qr` ? {
    screen: `qr`,
    token: `demo-tn-048`
  } : t.startsWith(`/dispatch`) ? {
    screen: `dispatch`,
    token: ``
  } : t.startsWith(`/hospital`) ? {
    screen: `hospital`,
    token: ``
  } : t.startsWith(`/admin`) ? {
    screen: `admin`,
    token: ``
  } : t.startsWith(`/case/`) ? {
    screen: `case`,
    caseId: t.slice(6).split(`?`)[0].trim(),
    token: ``
  } : {
    screen: `home`,
    token: ``
  };
}
// A retrospective case is a separate, read-only page: one documented incident, what the
// routing rule computes for it, and the delta against nearest-first. It reads its own
// fixture and touches no incident, no hospital row and no live demo state.
function CaseScreen({ caseId }) {
  let [c, setC] = React.useState(null);
  let [err, setErr] = React.useState(null);
  React.useEffect(() => {
    let alive = true;
    fetch(`/api/cases/${encodeURIComponent(caseId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`No such case: ${caseId}`))))
      .then((d) => { if (alive) setC(d); })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [caseId]);
  if (err) return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-16 text-sm text-[#b42318]">{err}</div>;
  if (!c) return <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-16 text-sm text-[#667085]">Loading the case…</div>;
  let r = c.routing;
  let inc = c.incident;
  let capWord = (v) => (v === `documented` ? `documented` : `unverified`);
  return <div>{<div className="bg-[#fef3c7] border-b border-[#f59e0b]/40 text-[#92400e] px-4 py-2 text-center text-xs font-semibold">{c.label}</div>}{<div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">{<div>{<h1 className="text-2xl font-bold text-[#101828]">Retrospective case — Walajah toll plaza, NH-48</h1>}{<p className="text-xs text-[#667085] mt-0.5">23 August 2025, 05:30 · {inc.place} · {inc.road}</p>}</div>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-3">{<h2 className="text-base font-semibold text-[#101828]">{inc.title}</h2>}{<p className="text-sm text-[#344054] leading-relaxed">{inc.summary}</p>}{<div style={{ display: `grid`, gridTemplateColumns: `repeat(3, minmax(0, 1fr))`, gap: `0.75rem` }}>{<div className="p-3 rounded-xl border border-[#e4e7ec]">{<div className="text-xs text-[#667085]">Injured</div>}{<div className="text-xl font-bold font-mono tabular-nums text-[#101828]">{inc.casualties.injured}</div>}</div>}{<div className="p-3 rounded-xl border border-[#e4e7ec]">{<div className="text-xs text-[#667085]">Deaths reported</div>}{<div className="text-xl font-bold font-mono tabular-nums text-[#101828]">{inc.casualties.deaths_reported}</div>}</div>}{<div className="p-3 rounded-xl border border-[#e4e7ec]">{<div className="text-xs text-[#667085]">Taken to</div>}{<div className="text-sm font-semibold text-[#101828]">Government Taluk Hospital, Walajah, 5.3 km</div>}</div>}</div>}{<p className="text-xs text-[#667085]">Patient anonymous. No casualty is named in this case.</p>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] shadow-sm overflow-hidden">{<div className="px-5 py-4 border-b border-[#e4e7ec] flex flex-wrap items-center justify-between gap-2">{<h2 className="text-base font-semibold text-[#101828]">What the rule does with one CRITICAL casualty</h2>}{<span className="text-xs text-[#667085]">{r.engine}</span>}</div>}{<div className="overflow-x-auto">{<table className="w-full text-left border-collapse min-w-[640px]">{<thead>{<tr className="border-b border-[#e4e7ec] bg-[#f9fafb] text-xs font-semibold text-[#475467]">{<th className="py-3 px-4">Hospital</th>}{<th className="py-3 px-3 text-right">ETA / distance</th>}{<th className="py-3 px-3 text-right">Score</th>}{<th className="py-3 px-4">Gate / reason</th>}</tr>}</thead>}{<tbody className="divide-y divide-[#e4e7ec] text-sm">{r.hospitals.map((h) => <tr className={h.selected ? `bg-[#ecfdf3]` : `bg-white`}>{<td className="py-3 px-4 font-semibold text-[#101828]">{h.name}{<div className="text-xs font-normal text-[#667085] mt-0.5 font-mono tabular-nums">surgeon {capWord(h.capability.traumaSurgeon)} · CT {capWord(h.capability.ct)}</div>}{h.note && <div className="text-[11px] font-normal text-[#667085] mt-1 max-w-[46ch]">{h.note}</div>}</td>}{<td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{h.etaMinutes} min<div className="text-xs font-normal text-[#667085]">{h.distanceKm} km</div></td>}{<td className="py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">{Number(h.score).toFixed(2)}</td>}{<td className="py-3 px-4">{<span className={`text-xs font-semibold ${h.selected ? `text-[#12805c]` : `text-[#d92d20]`}`}>{h.selected ? `SELECTED — eligible` : `GATE FAIL — ${h.gateReason}`}</span>}</td>}</tr>)}</tbody>}</table>}</div>}{<p className="px-4 py-2.5 text-xs text-[#667085] border-t border-[#e4e7ec]">Nearest-first would send this casualty to Walajah, 4.4 minutes away.</p>}{<p className="px-4 pb-3 text-xs text-[#667085]">{c.freshnessLine}</p>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm">{<p className="text-sm text-[#344054] leading-relaxed">{r.deltaText.split(/(16\.5 minutes|20\.9 minutes|4\.4 minutes)/).map((part, i) => (i % 2 ? <span key={i} className="font-bold text-[#101828]">{part}</span> : part))}</p>}</section>}{<section className="bg-white border border-[#e4e7ec] rounded-[14px] p-5 shadow-sm space-y-2">{<h2 className="text-base font-semibold text-[#101828]">Sources</h2>}{c.sources.map((s) => <a className="block text-sm text-[#175cd3] hover:underline" href={s.url} target="_blank" rel="noreferrer noopener">{s.label}</a>)}</section>}{<section className="bg-[#f9fafb] border border-[#e4e7ec] rounded-[14px] p-5 space-y-2">{<h2 className="text-sm font-semibold text-[#344054]">{c.limitation.title}</h2>}{<p className="text-xs text-[#667085] leading-relaxed">{c.limitation.body}</p>}{<a className="text-xs text-[#175cd3] hover:underline" href={c.limitation.source} target="_blank" rel="noreferrer noopener">DT Next, 21 March 2024</a>}</section>}</div>}</div>;
}

function App() {
  var e;
  let [t, n] = React.useState(() => parseRoute(window.location.hash)),
    [r, i] = React.useState(null),
    [a, o] = React.useState(!0),
    [s, c] = React.useState(!1),
    [u, d] = React.useState(null),
    [f, p] = React.useState(() => getAdapterMode()),
    [m, h] = React.useState(!1),
    [g, _] = React.useState(() => getSession()),
    v = (e = t.screen) === `qr` ? `bystander` : e === `hospital` ? `hospital` : e === `admin` ? `admin` : `dispatch`,
    y = React.useCallback(e => {
      window.location.hash = e, n(parseRoute(e)), d(null);
    }, []);
  React.useEffect(() => {
    let e = () => {
      n(parseRoute(window.location.hash)), d(null);
    };
    return window.addEventListener(`hashchange`, e), () => window.removeEventListener(`hashchange`, e);
  }, []);
  let b = React.useCallback(async (e = !1) => {
    e || o(!0);
    try {
      let t = await api.getState(v);
      i(t), e || d(null);
    } catch (t) {
      e || d(t instanceof Error ? t.message : `Unable to load state.`);
    } finally {
      e || o(!1);
    }
  }, [v]);
  React.useEffect(() => {
    b(!1);
  }, [b, f, g]), React.useEffect(() => {
    let e = window.setInterval(() => {
      b(!0);
    }, 1500);
    return () => window.clearInterval(e);
  }, [b]);
  async function x(e, t) {
    c(!0), d(null);
    try {
      let n = await e();
      i(n), t?.(n);
    } catch (e) {
      d(e instanceof Error ? e.message : `Action failed.`);
    } finally {
      c(!1);
    }
  }
  async function S() {
    c(!0), d(null);
    try {
      await api.reset(`dispatch`);
      let created = await api.createIncident(`demo-tn-048`, `bystander`);
      let e = await api.submitTriage({
        token: created?.incident?.qrToken,
        eye: 3,
        verbal: 1,
        motor: 2,
        severeBleeding: !0,
        breathingDifficulty: !1,
        multiplePatients: !1,
        noHelmetOrSeatbelt: !0,
        guideStepsDone: 2
      }, `bystander`);
      i(e), y(`#/dispatch`);
      let t = await api.getState(`dispatch`);
      i(t);
    } catch (e) {
      d(e instanceof Error ? e.message : `Replay failed.`);
    } finally {
      c(!1);
    }
  }
  async function C() {
    c(!0), d(null);
    try {
      await api.reset(`dispatch`);
      let created = await api.createIncident(`demo-tn-048`, `bystander`);
      await api.updateHospitalCapability(`arogya`, {
        ct: !1
      }, `hospital`);
      await api.submitTriage({
        token: created?.incident?.qrToken,
        eye: 2,
        verbal: 2,
        motor: 4,
        severeBleeding: !0,
        breathingDifficulty: !1,
        multiplePatients: !1,
        noHelmetOrSeatbelt: !0,
        guideStepsDone: 2
      }, `bystander`);
      y(`#/dispatch`);
      i(await api.getState(`dispatch`));
    } catch (e) {
      d(e instanceof Error ? e.message : `Blocked replay failed.`);
    } finally {
      c(!1);
    }
  }
  async function w() {
    await x(() => api.reset(t.screen === `admin` ? `admin` : `dispatch`));
  }
  if (t.screen === `qr`) return <Fragment>{u && <div className="max-w-[560px] mx-auto px-4 pt-3">{<div className="p-3 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-sm text-[#b42318]">{u}</div>}</div>}{<BystanderScreen token={t.token} state={r} busy={s} onStartIncident={e => x(() => api.createIncident(e, `bystander`))} onSubmitTriage={e => x(() => api.submitTriage({ ...e, token: r?.incident?.qrToken ?? t.token }, `bystander`))} />}</Fragment>;
  let ee = [{
    label: `Home`,
    href: `#/`,
    active: t.screen === `home`
  }, {
    label: `Dispatch`,
    href: `#/dispatch`,
    active: t.screen === `dispatch`
  }, {
    label: `Hospital`,
    href: `#/hospital`,
    active: t.screen === `hospital`
  }, {
    label: `Admin`,
    href: `#/admin`,
    active: t.screen === `admin`
  }, {
    label: `Case`,
    href: `#/case/walajah-2025`,
    active: t.screen === `case`
  }];
  return <div className="min-h-screen bg-[#f6f7f9] text-[#101828] flex flex-col">{<header className="bg-[#0b2a4a] text-white sticky top-0 z-30 shadow-sm">{<div className="max-w-[1100px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">{<a href="#/" onClick={e => {
          e.preventDefault(), y(`#/`);
        }} className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">Golden Hour OS</a>}{<nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto">{ee.map(e => <a href={e.href} onClick={t => {
            t.preventDefault(), y(e.href);
          }} className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${e.active ? `text-white border-white` : `text-white/75 border-transparent hover:text-white`}`}>{e.label}</a>)}</nav>}{<div className="hidden sm:flex items-center gap-4 shrink-0">{t.screen === `case` ? <div className="leading-none text-right shrink-0">{<div className="text-sm font-semibold text-white whitespace-nowrap">23 Aug 2025</div>}{<div className="text-[11px] text-white/75 mt-1 whitespace-nowrap">case date</div>}</div> : <Countdown detectedAt={r?.incident?.detectedAt} demoScale={r?.demoScale ?? 30} variant="navy" />}{<button type="button" onClick={() => h(!0)} className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap shrink-0">{g ? g.username : `Sign in`}</button>}</div>}</div>}</header>}{f === `mock` ? <div className="bg-[#fef3c7] border-b border-[#f59e0b]/40 text-[#92400e] px-4 py-2 text-center text-xs font-semibold">MOCK MODE — fictional hospitals, fictional capability, fictional minutes. Built in the browser from fixtures; nothing here is read from the service or from any facility record.</div> : r?.simulated && t.screen !== `case` ? <div className="bg-[#fef3c7] border-b border-[#f59e0b]/40 text-[#92400e] px-4 py-2 text-center text-xs font-semibold">SIMULATED DATA — synthetic crash incident, real facility names with capability read from public records that no facility has confirmed, simulated alerts and a ×{r?.simulation?.clockScale ?? 30} demo clock. No real patient.</div> : null}{u && <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 pt-4">{<div role="alert" className="p-3.5 rounded-xl bg-[#fef3f2] border border-[#fecdca] text-sm text-[#b42318] flex items-center justify-between gap-4">{<span>{u}</span>}{<button type="button" onClick={() => d(null)} className="text-xs font-semibold underline whitespace-nowrap shrink-0">Dismiss</button>}</div>}</div>}{a && !r && <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-12 text-center text-sm text-[#667085]">Working...</div>}{t.screen === `case` ? <CaseScreen caseId={t.caseId} /> : !r ? <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-16 text-center text-sm text-[#667085]">Connecting to the service… <span className="block mt-1 text-xs">A free-tier instance waking up can take about 30 seconds.</span></div> : <main className="flex-1">{t.screen === `home` && <HomeScreen state={r} busy={s} onSimulateQr={async function () {
        await x(async () => {
          let e = await api.createIncident(`demo-tn-048`, `bystander`);
          return e?.incident?.qrToken && y(`#/qr/${e.incident.qrToken}`), e;
        });
      }} onReplayDemo={S} onReplayBlocked={C} onReset={w} onNavigate={y} />}{t.screen === `dispatch` && <DispatchScreen state={r} busy={s} onSimulateCrash={async function () {
        await x(() => api.createIncident(`demo-tn-048`, `dispatch`));
      }} onReplayDemo={S} onReplayBlocked={C} onReset={w} onAssignAmbulance={e => x(() => api.assignAmbulance(e, `dispatch`))} onOverride={(e, t) => x(() => api.overrideDestination(e, t, `dispatch`))} onEscalate={() => x(() => api.escalate(`dispatch`))} onReplyEscalation={() => x(() => api.replyEscalation(`dispatch`))} />}{t.screen === `hospital` && <HospitalScreen state={r} busy={s} onUpdateCapability={(e, t) => x(() => api.updateHospitalCapability(e, t, `hospital`))} onAcknowledgePreAlert={e => x(() => api.acknowledgePreAlert(e, `hospital`))} />}{t.screen === `admin` && <AdminScreen state={r} adapterMode={f} busy={s} onSwitchAdapter={async function (e) {
        (function (e) {
          adapterMode = e;
        })(e), p(e), d(null), o(!0);
        try {
          let e = await api.getState(v);
          i(e);
        } catch (e) {
          d(e instanceof Error ? e.message : `Failed to switch adapter.`);
        } finally {
          o(!1);
        }
      }} onReset={w} />}</main>}{<SignInDialog open={m} onClose={() => h(!1)} onSessionChange={e => _(e)} />}</div>;
}

export default App;
