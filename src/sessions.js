'use strict';
// Per-visitor demo state.
//
// Why this exists: the service used to keep one incident for the whole world, so every
// visitor shared it. A judge opening the demo at 6pm saw INC-4573 already CRITICAL with a
// 344-minute clock, and a second scan overwrote the first person's triage. A demo that
// shows someone else's stale scenario is worse than no demo.
//
// Each visitor gets their own cookie (ghos_sid) and their own in-memory SQLite database,
// seeded fresh on first request. Nothing is shared between visitors, nothing is written to
// disk, and a session that has been idle for DEMO_SESSION_RESET_MS starts clean the next
// time it is used, so a tab left open overnight does not resume a stale clock. Idle
// sessions are evicted entirely after DEMO_SESSION_EVICT_MS.
//
// The single-database path is still available for tests and for a single-seat demo:
// createApp() is unchanged, and createSessionServer({ isolation: false }) serves one app.
const crypto = require('node:crypto');
const express = require('express');
const { createApp } = require('./app');
const { reset: resetDb } = require('./db');

const COOKIE_NAME = 'ghos_sid';
const SID_RE = /^[a-f0-9]{32}$/;
const MINUTE = 60 * 1000;

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!name) continue;
    try { out[name] = decodeURIComponent(value); } catch { out[name] = value; }
  }
  return out;
}

function createSessionServer(opts = {}) {
  const isolation = opts.isolation !== false && String(process.env.DEMO_SESSION_ISOLATION ?? 'true') !== 'false';
  const idleResetMs = opts.idleResetMs ?? Number(process.env.DEMO_SESSION_RESET_MS ?? 20 * MINUTE);
  const evictMs = opts.evictMs ?? Number(process.env.DEMO_SESSION_EVICT_MS ?? 60 * MINUTE);
  const maxSessions = opts.maxSessions ?? Number(process.env.DEMO_SESSION_MAX ?? 150);
  const appOpts = opts.appOpts || {};

  const app = express();
  app.disable('x-powered-by');

  // Health is answered without a session: Render polls it, and a health check must not
  // create demo state (or churn a new session on every poll).
  app.get('/health', (req, res) => res.json({
    ok: true,
    service: 'golden-hour-os-backend',
    time: new Date().toISOString(),
    sessions: sessions.size,
    sessionIsolation: isolation
  }));

  const sessions = new Map(); // sid -> { app, createdAt, lastSeen }
  let shared = null;

  function newSession() {
    const child = createApp({ ...appOpts, dbPath: ':memory:' });
    return { app: child, createdAt: Date.now(), lastSeen: Date.now() };
  }

  function oldestIdle() {
    let oldestSid = null;
    let oldest = Infinity;
    for (const [sid, s] of sessions) {
      if (s.lastSeen < oldest) { oldest = s.lastSeen; oldestSid = sid; }
    }
    return oldestSid;
  }

  function dropSession(sid) {
    const s = sessions.get(sid);
    if (!s) return;
    sessions.delete(sid);
    try { s.app.locals.db.close(); } catch { /* already closed */ }
  }

  function sweep(now = Date.now()) {
    if (!isolation) return { evicted: 0 };
    let evicted = 0;
    for (const [sid, s] of sessions) {
      if (now - s.lastSeen > evictMs) { dropSession(sid); evicted += 1; }
    }
    return { evicted };
  }

  app.use((req, res, next) => {
    if (!isolation) {
      if (!shared) shared = newSession();
      shared.lastSeen = Date.now();
      return shared.app(req, res, next);
    }
    const cookies = parseCookies(req.headers.cookie);
    const incoming = cookies[COOKIE_NAME];
    const fresh = !incoming || !SID_RE.test(incoming);
    const sid = fresh ? crypto.randomBytes(16).toString('hex') : incoming;
    const now = Date.now();

    let session = sessions.get(sid);
    if (!session) {
      if (sessions.size >= maxSessions) {
        const victim = oldestIdle();
        if (victim) dropSession(victim);
      }
      session = newSession();
      sessions.set(sid, session);
    } else if (idleResetMs > 0 && now - session.lastSeen > idleResetMs) {
      // Returning to a tab left open: start the demo clean instead of resuming a stale clock.
      try { resetDb(session.app.locals.db); } catch { /* a broken reset must not 500 the page */ }
    }
    session.lastSeen = now;

    if (fresh) {
      res.setHeader('set-cookie', `${COOKIE_NAME}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(evictMs / 1000)}`);
    }
    req.demoSessionId = sid;
    session.app(req, res, next);
  });

  function tickAll(now = Date.now()) {
    const targets = isolation ? [...sessions.values()] : (shared ? [shared] : []);
    for (const s of targets) {
      try { s.app.locals.tickEscalation(now); } catch { /* one bad session must not stop the rest */ }
    }
  }

  function close() {
    for (const sid of [...sessions.keys()]) dropSession(sid);
    if (shared) { try { shared.app.locals.db.close(); } catch { /* ignore */ } shared = null; }
  }

  return {
    app,
    sessions,
    isolation,
    tickAll,
    sweep,
    close,
    stats: () => ({
      sessions: sessions.size,
      oldestCreatedAt: sessions.size ? Math.min(...[...sessions.values()].map((s) => s.createdAt)) : null,
      idleResetMs,
      evictMs,
      maxSessions
    })
  };
}

module.exports = { createSessionServer, parseCookies, COOKIE_NAME };
