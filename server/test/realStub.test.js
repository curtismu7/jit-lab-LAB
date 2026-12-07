// §538 wiring, with every issuer transport stubbed: no shared settings or live issuer is read,
// and the capture-and-replay comparison still runs on the lab's own mock world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realSharedPingFederate, realStanding } from '../src/realPingOne.js';
import { createApp, BANNER } from '../src/app.js';
import { createMode } from '../src/mode.js';
import { runChecks } from '../src/doctor.js';
import { installNetguard } from '../src/netguard.js';

const noSharedSettings = () => { throw new Error('a stubbed test read shared settings'); };

test('the Real adapter uses a loopback request with real credentials and returns only a hash', async () => {
  let sent;
  const r = await realSharedPingFederate({
    env: { JIT_LAB_PF_CLIENT_SECRET: 'transport-secret', JIT_LAB_PF_CLIENT_ID: 'jit-lab-agent', JIT_LAB_PF_CA: '/nonexistent/test-ca.pem' },
    sharedEnv: noSharedSettings,
    post: async (url, init) => {
      sent = { url, init };
      return { ok: true, status: 200, json: async () => ({ access_token: 'transport-only.secret', expires_in: 3600, scope: 'agent:invoke:identity', token_type: 'Bearer' }) };
    },
  });
  assert.equal(sent.url, 'https://local.ping-devops.com:9031/as/token.oauth2');
  assert.equal(sent.init.headers.authorization, `Basic ${Buffer.from('jit-lab-agent:transport-secret').toString('base64')}`);
  assert.equal(sent.init.body, 'grant_type=client_credentials&scope=agent%3Ainvoke%3Aidentity');
  assert.match(r.tokenSha, /^sha256 [a-f0-9]{8} \(hash only\)$/);
  assert.equal(r.tokenBody, null);
  assert.equal(JSON.stringify(r).includes('transport-only.secret'), false);
});

test('the PingOne adapter uses only the injected fetch and returns a hash, never the token', async t => {
  const guard = installNetguard();
  t.after(guard.restore);
  const attempts = guard.attempts.length;
  let url;
  const r = await realStanding({
    env: { PINGONE_ENVIRONMENT_ID: 'stub-env', PINGONE_WORKER_CLIENT_ID: 'stub-client', PINGONE_WORKER_CLIENT_SECRET: 'stub-secret' },
    sharedEnv: noSharedSettings,
    fetchFn: async (input) => { url = input; return { ok: true, status: 200, json: async () => ({ access_token: 'not-returned.token.value', expires_in: 3600, scope: 'agent:identity', token_type: 'Bearer' }) }; },
  });
  assert.equal(url, 'https://auth.pingone.com/stub-env/as/token');
  assert.equal(r.tokenBody, null);
  assert.match(r.tokenSha, /^sha256 [a-f0-9]{8} \(hash only\)$/);
  assert.equal(JSON.stringify(r).includes('not-returned.token.value'), false);
  assert.equal(guard.attempts.length, attempts);
});

test('PingOne-only settings do not enable Real or break the simulated JIT chat', async () => {
  let selected = 0;
  const env = { PINGONE_ENVIRONMENT_ID: 'stub-env', PINGONE_WORKER_CLIENT_ID: 'stub-id', PINGONE_WORKER_CLIENT_SECRET: 'stub-secret' };
  const app = createApp({ mode: createMode({ env, sharedEnv: () => ({}) }), env, sharedEnv: noSharedSettings,
    fetchSharedPingFederate: async () => { selected += 1; throw new Error('must not call PF'); },
    fetchRealStanding: async () => { selected += 1; throw new Error('must not call PingOne'); },
  });
  const mint = await call(app, '/api/mint', { kind: 'jit', tool: 'get_itinerary' });
  assert.equal(mint.status, 200);
  assert.equal(mint.json.source, 'mock');
  assert.equal(mint.json.ttlS, 300);
  assert.equal((await call(app, '/api/mode', { source: 'real' })).status, 409);
  assert.equal(selected, 0);
});

test('health and doctor checks never mint a real credential without the owner opt-in', async () => {
  const r = await runChecks({ env: { JIT_LAB_PF_CLIENT_SECRET: 'stub-secret', PINGONE_ENVIRONMENT_ID: 'stub-env' }, sharedEnv: () => ({ JIT_LAB_PF_CLIENT_SECRET: 'stub-secret' }) });
  assert.equal(r.some((c) => c.id === 'real-mint'), false);
  assert.equal(r.find((c) => c.id === 'mode')?.level, 'pass');
});

const call = async (app, path, body) => {
  const { createServer } = await import('node:http');
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  } finally { await new Promise((r) => server.close(r)); }
};
test('the configured shared PF path also uses its injected transport, never a live call', async () => {
  let selected = 0;
  let settingsReads = 0;
  const app = createApp({ mode: realMode, env: { JIT_LAB_PF_CLIENT_SECRET: 'stub-only' }, sharedEnv: () => { settingsReads += 1; return {}; },
    fetchSharedPingFederate: async ({ env }) => {
      selected += 1;
      assert.equal(env.JIT_LAB_PF_CLIENT_SECRET, 'stub-only');
      return { tokenSha: 'sha256 pf-stub-only (hash only)', tokenBody: null, ttlSeconds: 3600, claims: { scope: 'agent:invoke:identity' } };
    },
  });
  const r = await call(app, '/api/mint', { kind: 'standing', tool: 'issue_refund' });
  assert.equal(r.status, 200);
  assert.equal(r.json.tokenSha, 'sha256 pf-stub-only (hash only)');
  assert.equal(r.json.tokenBody, null);
  assert.equal(selected, 1);
  assert.ok(settingsReads > 0); // the stubbed settings select PF; no real settings file is needed
});

test('PF selection still reads the shared env, while its transport is injected', async () => {
  let selected = 0;
  const app = createApp({ mode: realMode, env: {}, sharedEnv: () => ({ JIT_LAB_PF_CLIENT_SECRET: 'unread-file-stub' }),
    fetchSharedPingFederate: async () => {
      selected += 1;
      return { tokenSha: 'sha256 shared-settings-stub (hash only)', tokenBody: null, ttlSeconds: 3600, claims: {} };
    },
  });
  const r = await call(app, '/api/mint', { kind: 'standing' });
  assert.equal(r.status, 200);
  assert.equal(r.json.tokenSha, 'sha256 shared-settings-stub (hash only)');
  assert.equal(selected, 1);
});

const realMode = { source: () => 'real', set: () => {}, info: () => ({ source: 'real', realAvailable: true, realReason: null }) };

test("Real mode's only upstream is the stubbed real standing adapter, and replay remains mock", async () => {
  const secretProof = 'sha256 test-hash-only (hash only)';
  let calls = 0;
  const app = createApp({ mode: realMode, sharedEnv: noSharedSettings, fetchRealStanding: async () => {
    calls += 1;
    return { tokenSha: secretProof, tokenBody: null, ttlSeconds: 3600, claims: { expires_in: 3600, scope: 'agent:identity', token_type: 'Bearer' } };
  } });
  const mint = await call(app, '/api/mint', { kind: 'standing', tool: 'issue_refund' });
  assert.equal(mint.status, 200);
  assert.equal(mint.json.source, 'real');
  assert.equal(mint.json.tokenSha, secretProof);
  assert.equal(mint.json.tokenBody, null);
  assert.equal(JSON.stringify(mint.json).includes('access_token'), false);
  for (const kind of ['standing', 'jit']) {
    const replay = await call(app, '/api/attack', { kind, tool: 'issue_refund', captureAgeS: 3600 });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.source, 'mock');
    assert.equal(replay.json.comparisonSource, 'real');
    assert.equal(replay.json.accepted, kind === 'standing');
  }
  assert.equal(calls, 1); // no unrelated route may call the real issuer
  assert.match(BANNER('real'), /replay.*mock engine/);
});
