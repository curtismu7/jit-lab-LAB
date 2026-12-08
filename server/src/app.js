// One Express app. /api = the JIT lab: mint standing vs JIT credentials, replay the captured
// credential at capture + N, and watch one survive while the other is dead. Loopback Host check
// and same-origin writes everywhere.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { hostCheck, sameOriginWrites } from './safety.js';
import { createHealth } from './health.js';
import { runChecks } from './doctor.js';
import { createWorld, STANDING_TTL_S, JIT_TTL_S } from './broker.js';
import { createMode, MODES } from './mode.js';
import { realStanding, realSharedPingFederate } from './realPingOne.js';
import { workspaceId } from './workspace.js';
import { DIAGRAM_NAMES, loadDiagram } from './diagramData.js';
import { TALK_INTRO, TALK_OUTRO, talkLines } from './talkTrack.js';
import { shelfInfo } from './shelfLink.js';
import { story, tools } from './cast.js';
import { loadSharedEnv } from './env.js';
import { hopsForMint } from './hops.js';
import { storyResponse } from './storyRoute.js';
import recordingsFor from './runRecordings.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

import { PF_ONLY } from './mode.js';

const WEB_DIST = process.env.WEB_DIST || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
const bad = (res, message, status = 400) => res.status(status).json({ error: status === 404 ? 'not_found' : status === 409 ? 'superseded' : 'bad_request', message });
export const BANNER = (source) => source === 'real'
  ? 'REAL mode: the standing-pattern credential comes from YOUR owner-configured local PingFederate. Only claims and a sha256/8 hash are shown. The chat, JIT pattern, capture-and-replay attack and comparison run on the mock engine.'
  : 'MOCK mode. SIMULATED: in-process mock issuer and mock API. Every token is mock and labelled. No tenant, no outbound network.';

export function createApp({ health, mode, world = createWorld(), env = process.env,
  fetchRealStanding: realMint, fetchSharedPingFederate: sharedMint, sharedEnv = loadSharedEnv, recordingsDir } = {}) {
  const configuredMode = mode ?? createMode({ env, sharedEnv });
  const configuredEnv = () => ({ ...sharedEnv(), ...env });
  const recordingRuntime = recordingsFor({ env, mode: configuredMode, sharedEnv, dir: recordingsDir });
  health ??= createHealth({ runChecks: recordingRuntime.checks });
  const { replay, capture } = recordingRuntime;
  // A completed async issuer call belongs only to the generation that started it. Reset and mode
  // changes both invalidate it before clearing capture, so no late response or recording survives.
  let runGeneration = 0;
  const invalidateRuns = () => { runGeneration += 1; capture.clear(); };
  // Story and recordings are preflight evidence, not an extra issuer call.

  const app = express();
  app.disable('x-powered-by');
  app.use(hostCheck);
  app.use(sameOriginWrites);
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

  const api = express.Router();
  api.use(express.json({ limit: '8kb' }));
  api.use('/health', health.router);
  api.get('/story', async (_req, res) => { const r = await storyResponse(); return res.status(r.status).json(r.body); });
  api.post('/recordings/capture', (req, res) => capture.route(req, res));
  api.get('/shelf', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(shelfInfo(env)); });

  api.get('/info', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json({ ...configuredMode.info(), banner: BANNER(configuredMode.source()) }); });
  // Rule 19: POST /api/mode with exactly {"source": "mock"|"real"}. Real unconfigured -> 409 with the how-to.
  api.post('/mode', (req, res) => {
    const b = req.body;
    if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).length !== 1 || !MODES.includes(b.source)) return bad(res, 'body must be exactly {"source": "mock" or "real"}');
    if (b.source === 'real' && configuredMode.info().realAvailable !== true) return res.status(409).json({ error: 'conflict', message: configuredMode.info().realReason });
    invalidateRuns();
    configuredMode.set(b.source);
    return res.json({ ...configuredMode.info(), banner: BANNER(configuredMode.source()) });
  });

  api.get('/diagram', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const name = DIAGRAM_NAMES.includes(req.query.name) ? req.query.name : DIAGRAM_NAMES[0];
    return res.json(loadDiagram(name));
  });
  api.get('/talk', (req, res) => res.json({ talkTrack: [{ id: 'intro', title: 'Say first', say: TALK_INTRO }, ...talkLines(), { id: 'outro', title: 'Close', say: TALK_OUTRO }] }));
  api.get('/catalog', (_req, res) => res.json({
    banner: BANNER(configuredMode.source()), source: configuredMode.source(),
    story: story(), tools: tools(), standingTtlS: STANDING_TTL_S, jitTtlS: JIT_TTL_S, workspaceId: 'default', diagrams: DIAGRAM_NAMES,
  }));

  // Mint on demand: standing (reused - that is the point) or JIT per call.
  api.post('/mint', async (req, res) => {
    const kind = req.body?.kind === 'standing' ? 'standing' : req.body?.kind === 'jit' ? 'jit' : null;
    if (!kind) return bad(res, 'kind must be standing or jit');
    try {
      const originSource = configuredMode.source();
      if (originSource === 'real') {
        if (kind === 'jit') return bad(res, 'Real mints the standing pattern only; the JIT comparison is mock teaching (switch to Mock to mint a JIT credential)');
        const generation = runGeneration;
        // PF_ONLY selects shared settings the same way as mode availability, including injected-test settings.
        const r = await (realMint ? realMint() : PF_ONLY(configuredEnv()) ? (sharedMint ?? realSharedPingFederate)({ env: configuredEnv(), sharedEnv: () => ({}) }) : realStanding({ env: configuredEnv(), sharedEnv: () => ({}) }));
        if (generation !== runGeneration || configuredMode.source() !== originSource) {
          return bad(res, 'The lab was reset or changed mode before this mint finished; its response was discarded.', 409);
        }
        const out = {
          banner: BANNER(originSource), source: originSource, kind: 'standing', reused: false, ...r, workspaceId: workspaceId(req),
          ttlS: r.ttlSeconds, claims: { ...r.claims, scope: r.claims.scope || 'agent:invoke:identity (PF client restricted scope)' },
        };
        // Only this generation's completed, already-redacted Real mint is capturable. Browser hops never enter.
        capture.hold('standing-mint', { params: {}, hops: hopsForMint({ ...out, said: 'Mint the standing credential' }), outcome: 'PERMIT', startedAt: Date.now(), labVersion: recordingRuntime.version });
        return res.json(out);
      }
      const recorded = kind === 'standing' ? replay.find('standing-mint', {}) : null;
      const out = recorded ? null : kind === 'standing' ? await world.standing() : await world.jit(req.body?.tool ?? tools()[0].id);
      return res.json({
        banner: BANNER(configuredMode.source()), source: configuredMode.source(), kind, workspaceId: workspaceId(req),
        ...(out ? { token: out.token, claims: out.claims, reused: out.reused ?? false } : {}),
        ttlS: kind === 'standing' ? STANDING_TTL_S : JIT_TTL_S,
        ...(recorded ? { source: 'recorded', recordedAt: recorded.recordedAt, recorded: { hops: recorded.hops } } : {}),
      });
    } catch (e) { return res.status(502).json({ error: 'real_unavailable', message: e.message }); }
  });

  // The attack: capture a credential, wait CAPTURE_AGE_S (mock clock), replay it.
  api.post('/attack', async (req, res) => {
    const kind = req.body?.kind === 'standing' ? 'standing' : 'jit';
    const captureAgeS = Number(req.body?.captureAgeS ?? 3600);
    if (!Number.isFinite(captureAgeS) || captureAgeS < 0 || captureAgeS > 60 * 24 * 3600) return bad(res, 'captureAgeS must be 0..86400');
    try {
      const run = await world.attack(kind, req.body?.tool ?? tools()[0].id, { captureAgeS });
      // Real mode's comparison is still the mock teaching engine (§538). The explicit mock
      // provenance stops a Real mode banner making this hop look like an issuer call.
      return res.json({ banner: BANNER(configuredMode.source()), source: 'mock', comparisonSource: configuredMode.source(), workspaceId: workspaceId(req), ...run });
    } catch (e) { return res.status(502).json({ error: 'real_unavailable', message: e.message }); }
  });

  api.post('/revoke-tool', (req, res) => {
    const id = String(req.body?.tool ?? '');
    if (!tools().some((t) => t.id === id)) return bad(res, 'unknown tool');
    world.revokeTool(id);
    return res.json({ ok: true, note: `${id} revoked at the issuer: even a fresh JIT credential for it is refused` });
  });
  api.post('/reset', (_req, res) => { world.reset(); invalidateRuns(); return res.json({ ok: true }); });

  if (fs.existsSync(WEB_DIST)) app.use(express.static(WEB_DIST));
  app.get('/favicon.ico', (_req, res) => { res.set('Content-Type', 'image/svg+xml'); res.set('Cache-Control', 'public, max-age=86400'); res.send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="%232f7d4f"/><path d="M8 2v7M5 6l3 3 3-3M3 13h10" stroke="white" stroke-width="2" fill="none"/></svg>'); });
  app.use('/api', api);
  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));
  return app;
}
