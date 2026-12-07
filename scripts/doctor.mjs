// Preflight: the same checks GET /api/health reports from, plus whether the port is free.
// Prints only pass/fail lines, never the value of a setting. Exit 1 on any failure.
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installNetguard } from '../server/src/netguard.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Settings are reported, never verified with a mint unless the owner explicitly requests it.
installNetguard(); // the default doctor makes no outbound call

const { runChecks } = await import(pathToFileURL(path.join(root, 'server/src/doctor.js')));
let failed = 0;
const report = (level, name, detail) => { if (level === 'fail') failed++; console.log(`${level.toUpperCase().padEnd(4)}  ${name}: ${detail}`); };
for (const c of await runChecks()) report(c.level, c.id, c.detail);

// The HTTP cycle is always Mock and isolated: no settings file or ambient issuer variable is read.
try {
  const { createApp } = await import(pathToFileURL(path.join(root, 'server/src/app.js')));
  const { createHealth } = await import(pathToFileURL(path.join(root, 'server/src/health.js')));
  const { createMode } = await import(pathToFileURL(path.join(root, 'server/src/mode.js')));
  const scrubbed = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(JIT_LAB_PF_|PINGONE_)/.test(k)));
  const isolatedHome = '/nonexistent-jit-doctor';
  const isolatedEnv = { ...scrubbed, HOME: isolatedHome, STANDALONE_ENV: `${isolatedHome}/none.env` };
  const health = createHealth({ intervalMs: 3_600_000, runChecks: () => runChecks({ env: isolatedEnv }) });
  await health.ready;
  const app = createApp({ health, mode: createMode({ env: isolatedEnv, forceMock: true }), env: isolatedEnv, sharedEnv: () => ({}) });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const h = { 'content-type': 'application/json', origin: base };
    const hj = await (await fetch(`${base}/api/health`)).json();
    const s = await (await fetch(`${base}/api/attack`, { method: 'POST', headers: h, body: JSON.stringify({ kind: 'standing', captureAgeS: 3600 }) })).json();
    const j = await (await fetch(`${base}/api/attack`, { method: 'POST', headers: h, body: JSON.stringify({ kind: 'jit', captureAgeS: 3600 }) })).json();
    const realUp = await fetch(`${base}/api/mode`, { method: 'POST', headers: h, body: JSON.stringify({ source: 'real' }) });
    const refused = realUp.status === 409;
    const realReason = refused ? (await realUp.json()).message : '';
    const mode = await (await fetch(`${base}/api/mode`, { method: 'POST', headers: h, body: JSON.stringify({ source: 'mock' }) })).json();
    const ok = hj.schema === 'demo-health/1' && hj.state === 'ready' && s.accepted === true && j.accepted === false
      && refused && /Real mode is not configured/.test(realReason) && mode.source === 'mock' && mode.realAvailable === false;
    report(ok ? 'pass' : 'fail', 'http-cycle', ok ? 'health is demo-health/1 and ready, the replay comparison behaves as written (standing accepted, JIT dead at capture + 1 h), Real is refused with the how-to (409) and the toggle returns to Mock; no Real mint is made by the doctor.' : 'the HTTP cycle did not behave as written');
  } finally { health.stop(); await new Promise((res) => server.close(res)); }
} catch { report('fail', 'http-cycle', 'the HTTP cycle could not run'); }

const port = Number(process.env.PORT) || 7570;
await new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', (e) => { report('fail', 'port-free', `${port} is not free (${e.code}). Start with PORT=<other port in 7570-7579> npm run doctor, or see the README, section Ports`); resolve(); });
  s.listen(port, '127.0.0.1', () => s.close(() => { report('pass', 'port-free', `${port} is free`); resolve(); }));
});
process.exit(failed ? 1 : 0);
