'use strict';
// Static checks on what the service serves: the team's built bundle at /, our
// own page under /app, and the fact that the contract is mounted at both the
// root and /api.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const ownPage = fs.readFileSync(path.join(root, 'public', 'app', 'index.html'), 'utf8');
const teamIndex = fs.readFileSync(path.join(root, 'public', 'team', 'index.html'), 'utf8');

test('the team bundle is served from the app root with its assets', () => {
  assert.ok(teamIndex.includes('<div id="root">'), 'React mount point present');
  assert.match(teamIndex, /src="\/assets\/index-[A-Za-z0-9_-]+\.js"/, 'built script is referenced');
  const assets = fs.readdirSync(path.join(root, 'public', 'team', 'assets'));
  assert.ok(assets.some((f) => f.endsWith('.js')), 'bundle js exists');
  assert.ok(assets.some((f) => f.endsWith('.css')), 'bundle css exists');
});

test('our own page still speaks the Section 11 contract', () => {
  assert.equal(ownPage.includes('/api/'), false, 'no calls to the old /api/ paths');
  for (const p of ['/state?role=', '/incidents', '/incidents/current/triage', '/dispatch/assign',
    '/dispatch/override', '/dispatch/escalate', '/hospitals/', '/pre-alert/ack', '/reset']) {
    assert.ok(ownPage.includes(p), `page calls ${p}`);
  }
  assert.ok(ownPage.includes('X-Role'), 'demo role header is sent');
  assert.ok(ownPage.includes('X-Hospital-Id'), 'hospital role names its hospital');
  assert.ok(ownPage.includes('href="tel:112"'), 'Call 112 is a real tel link');
  assert.ok(ownPage.includes('IS_QR_ROUTE'), 'the QR route is handled');
  assert.ok(/simulated/i.test(ownPage), 'simulated elements are labelled');
  assert.equal(/Flask/.test(ownPage), false, 'the page no longer claims a Flask backend');
});
