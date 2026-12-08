import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createMode } from '../src/mode.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const call = async (app, method, route, body) => {
  const { createServer } = await import('node:http');
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method, headers: { origin: `http://127.0.0.1:${server.address().port}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, json: await response.json().catch(() => null) };
  } finally { await new Promise((r) => server.close(r)); }
};
const REAL = { real: true, tokenSha: 'sha256 deadbeef (hash only)', tokenBody: null, claims: { scope: 'agent:invoke:identity', token_type: 'Bearer' }, ttlSeconds: 2592000 };
const app = (source, options = {}) => {
  const env = { JIT_LAB_PF_CLIENT_SECRET: 'stub-only' };
  const sharedEnv = () => ({});
  // The app and its mode must see the same isolated settings: never the developer's real shared env.
  return createApp({ mode: createMode({ forceMock: source === 'mock', env, sharedEnv }), env, sharedEnv, fetchSharedPingFederate: async () => REAL, ...options });
};

const temporaryRecording = async (fixture, fn) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jit-recording-'));
  try {
    fs.writeFileSync(path.join(directory, 'recordings.config.json'), JSON.stringify({ realHosts: ['127.0.0.1'], cast: [{ name: 'Emma Hartley', email: 'emma.hartley@pingair.example' }] }));
    fs.writeFileSync(path.join(directory, 'standing-mint.json'), JSON.stringify(fixture));
    return await fn(directory);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
};

test('capture never accepts browser hops, is absent in Mock, and a Real standing mint can be saved scrubbed', async () => {
  const mock = app('mock');
  assert.equal((await call(mock, 'POST', '/api/recordings/capture', { useCase: 'standing-mint', hops: [{ response: { body: { token: 'untrusted' } } }] })).status, 404);
  const real = app('real');
  assert.equal((await call(real, 'POST', '/api/recordings/capture', { useCase: 'standing-mint' })).status, 404);
  await call(real, 'POST', '/api/mint', { kind: 'standing' });
  const saved = await call(real, 'POST', '/api/recordings/capture', { useCase: 'standing-mint' });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.format, 'recording/1');
  assert.equal(saved.json.useCase, 'standing-mint');
  assert.equal(saved.json.hops.length, 2);
  assert.ok(saved.json.hops.every((hop) => !JSON.stringify(hop).includes('deadbeef')));
  await call(real, 'POST', '/api/reset');
  assert.equal((await call(real, 'POST', '/api/recordings/capture', { useCase: 'standing-mint' })).status, 404);
});

const delayedReal = () => {
  let resolve;
  let entered;
  const result = new Promise((r) => { resolve = r; });
  const started = new Promise((r) => { entered = r; });
  return { resolve, started, fetch: async () => { entered(); return result; } };
};

test('a Real mint cannot relabel itself Mock or return evidence after a mode change', async () => {
  const issuer = delayedReal();
  const real = app('real', { fetchSharedPingFederate: issuer.fetch });
  const minting = call(real, 'POST', '/api/mint', { kind: 'standing' });
  await issuer.started;
  assert.equal((await call(real, 'POST', '/api/mode', { source: 'mock' })).status, 200);
  issuer.resolve(REAL);
  const late = await minting;
  assert.equal(late.status, 409);
  assert.equal(late.json.error, 'superseded');
  assert.equal(late.json.tokenSha, undefined);
  assert.equal((await call(real, 'POST', '/api/mint', { kind: 'jit' })).json.source, 'mock');
});

test('Reset invalidates an in-flight Real mint and its capture', async () => {
  const issuer = delayedReal();
  const real = app('real', { fetchSharedPingFederate: issuer.fetch });
  const minting = call(real, 'POST', '/api/mint', { kind: 'standing' });
  await issuer.started;
  assert.equal((await call(real, 'POST', '/api/reset')).status, 200);
  issuer.resolve(REAL);
  const late = await minting;
  assert.equal(late.status, 409);
  assert.equal(late.json.error, 'superseded');
  assert.equal((await call(real, 'POST', '/api/recordings/capture', { useCase: 'standing-mint' })).status, 404);
});

test('Mock replays a supplied scrubbed recording for a standing mint and labels the hops', async () => {
  const real = app('real');
  await call(real, 'POST', '/api/mint', { kind: 'standing' });
  const saved = await call(real, 'POST', '/api/recordings/capture', { useCase: 'standing-mint' });
  const { loadRecordings } = await import('../src/recordings/replay.mjs');
  const replay = loadRecordings({ env: { MOCK_RECORDINGS: 'off' } });
  assert.equal(replay.find('standing-mint', {}), null);
  const { scrubRun } = await import('../src/recordings/scrub.mjs');
  const fixture = scrubRun({ ...saved.json, labVersion: '0.1.0', startedAt: Date.now() }, { realHosts: ['stub.invalid'], cast: [{ name: 'Emma Hartley' }], mock: saved.json });
  assert.equal(fixture.format, 'recording/1');
  await temporaryRecording(fixture, async (dir) => {
    const { loadRecordings: load } = await import('../src/recordings/replay.mjs');
    const loaded = load({ dir, labVersion: '0.1.0' });
    assert.match(fixture.recordedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(loaded.doctorChecks(), [{ id: 'recordings', level: 'info', detail: `standing-mint replays the recording of ${fixture.recordedAt}` }]);
    assert.equal(loaded.find('standing-mint', {})?.source, 'recorded');
    assert.equal(loaded.find('standing-mint', { unexpected: true }), null);
    assert.equal(loaded.find('standing-mint', {}).hops.every((hop) => hop.source === 'recorded'), true);
    let minted = false;
    const world = await import('../src/broker.js').then(({ createWorld }) => createWorld());
    const standing = world.standing;
    world.standing = async () => { minted = true; return standing(); };
    const mintedResult = await call(app('mock', { world, recordingsDir: dir }), 'POST', '/api/mint', { kind: 'standing' });
    assert.equal(minted, false);
    assert.equal(mintedResult.json.source, 'recorded');
    assert.equal(mintedResult.json.recorded.hops.length, 2);
    assert.equal(mintedResult.json.token, undefined);
  });
});

test('Story uses the real JIT prompt outcomes and never manufactures a hold', async () => {
  const response = await call(app('mock'), 'GET', '/api/story');
  assert.equal(response.status, 200);
  assert.deepEqual(response.json.problems, []);
  assert.deepEqual(response.json.unknownOverrides, []);
  const ids = response.json.script.filter((step) => step.prompt?.text).map((step) => step.prompt.text);
  assert.deepEqual(ids, ['Show my trip', 'Revoke the refund tool']);
  assert.ok(response.json.script.every((step) => !step.prompt?.hold));
  assert.ok(response.json.script.some((step) => step.key === 'close'));
  assert.ok(response.json.opening.header, 'the first Story slide names the demo');
});
