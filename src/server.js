'use strict';
const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`Golden Hour OS backend listening on port ${PORT} (node ${process.version})`);
});

// Rule 7: the escalation deadline must fire even when no client is polling.
const timer = setInterval(() => {
  try { app.locals.tickEscalation(Date.now()); } catch (err) { console.error('escalation tick failed:', err.message); }
}, 1000);
timer.unref();

function shutdown() {
  clearInterval(timer);
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
