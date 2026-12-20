'use strict';
// Per-visitor demo state. The defect this covers: one global incident meant a judge
// landing on the demo saw someone else's CRITICAL incident with a 344-minute clock.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionServer } = require('../src/sessions');

const OPEN = [];
process.on('exit', () => { for (const s of OPEN) { try { s.closeAllConnections(); s.close(); } catch {} } });

async function boot(opts = {}) {
  const srv = createSessionServer({ idleResetMs: 0, ...opts });
  const server = srv.app.listen(0);
  OPEN.push(server);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  // A minimal cookie jar: the demo state is keyed on ghos_sid, so each visitor is one jar.
  function jar() {
    let cookie = '';
    return {
      get cookie() { return cookie; },
      async call(method, path, body) {
        const res = await fetch(base + path, {
          method,
          headers: {
            'content-type': 'application/json',
            ...(cookie ? { cookie } : {}),
            'x-role': 'dispatch'
          },
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        const set = res.headers.get('set-cookie');
        if (set) cookie = set.split(';')[0];
        const json = await res.json().catch(() => null);
        return { status: res.status, body: json };
      }
    };
  }

  return {
    srv,
    base,
    jar,
    close: () => new Promise((r) => {
      try { server.closeAllConnections(); } catch {}
      srv.close();
      server.close(() => r());
    })
  };
}

test('two visitors never share an incident', async () => {
  const env = await boot();
  const judgeA = env.jar();
  const judgeB = env.jar();

  const created = await judgeA.call('POST', '/incidents');
  assert.equal(created.status, 201);
  const tokenA = created.body.incident.qrToken;
  const triaged = await judgeA.call('POST', '/incidents/current/triage', {
    token: tokenA, eye: 3, verbal: 1, motor: 2, severeBleeding: true, guideStepsDone: 4
  });
  assert.equal(triaged.status, 200);

  // Visitor B lands on a clean demo: no incident, no clock, no triage of A's patient.
  const b = await judgeB.call('GET', '/state?role=dispatch');
  assert.equal(b.status, 200);
  assert.equal(b.body.incident, null, 'a new visitor does not inherit someone else incident');
  assert.equal(b.body.triage, null);
  assert.equal(b.body.preAlerts.length, 0);

  // A still has their own incident.
  const a = await judgeA.call('GET', '/state?role=dispatch');
  assert.equal(a.body.incident.id, created.body.incident.id);
  assert.equal(a.body.triage.severity, 'CRITICAL');
  assert.notEqual(judgeA.cookie, judgeB.cookie, 'each visitor holds their own session cookie');

  await env.close();
});

test('a session that has been idle starts clean instead of resuming a stale clock', async () => {
  const env = await boot({ idleResetMs: 30 });
  const judge = env.jar();
  const created = await judge.call('POST', '/incidents');
  assert.equal(created.status, 201);
  assert.ok((await judge.call('GET', '/state?role=dispatch')).body.incident);

  await new Promise((r) => setTimeout(r, 80));
  const after = await judge.call('GET', '/state?role=dispatch');
  assert.equal(after.status, 200);
  assert.equal(after.body.incident, null, 'the idle session was reset before it was served');
  await env.close();
});

test('health checks do not create or churn demo sessions', async () => {
  const env = await boot();
  for (let i = 0; i < 3; i += 1) {
    const res = await fetch(`${env.base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.sessionIsolation, true);
  }
  assert.equal(env.srv.sessions.size, 0, 'a health poll is not a visitor');
  await env.close();
});

test('idle sessions are evicted, and the cap holds', async () => {
  const env = await boot({ evictMs: 10, maxSessions: 3 });
  const jars = [env.jar(), env.jar(), env.jar(), env.jar()];
  for (const j of jars) await j.call('GET', '/state?role=dispatch');
  assert.ok(env.srv.sessions.size <= 3, 'the session cap is enforced');
  await new Promise((r) => setTimeout(r, 40));
  const { evicted } = env.srv.sweep();
  assert.ok(evicted >= 1, 'idle sessions are dropped');
  await env.close();
});
