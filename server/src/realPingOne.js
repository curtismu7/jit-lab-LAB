// Real mode: your PingOne tenant mints the standing-pattern credential (client credentials for the
// agent, TTL as configured on the app). The captured-credential replay comparison then runs the
// same way as in Mock: the standing token is still alive at capture + 1 h - the risk, shown for real.
// The JIT pattern is mock-only teaching: per-call tool-bound minting is the lab's own broker.
import { loadSharedEnv } from './env.js';
import crypto from 'node:crypto';

const form = (obj) => new URLSearchParams(obj).toString();

// Real via the SHARED local PingFederate (rule 20: probe, reuse, never spawn a second one).
// The client `jit-lab-agent` is created once by the ping-shared README recipe; its secret
// lives in ~/Development/.env (JIT_LAB_PF_CLIENT_SECRET) and is never printed or committed.
export async function realSharedPingFederate({ post, env, sharedEnv = loadSharedEnv } = {}) {
  const { pfAgent, postForm } = post ? {} : await import('./realTransport.js');
  const request = post || postForm;
  const e = env ?? { ...sharedEnv(), ...process.env };
  const clientId = e.JIT_LAB_PF_CLIENT_ID || 'jit-lab-agent';
  const secret = e.JIT_LAB_PF_CLIENT_SECRET;
  if (!secret) {
    const err = new Error('no shared PingFederate credential: set JIT_LAB_PF_CLIENT_SECRET in ~/Development/.env (see ping-shared README)');
    err.status = 409; throw err;
  }
  const engine = e.JIT_LAB_PF_ENGINE || 'https://local.ping-devops.com:9031';
  const r = await request(`${engine}/as/token.oauth2`, {
    agent: post ? undefined : pfAgent(e),
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}` },
    body: form({ grant_type: 'client_credentials', scope: e.JIT_LAB_PF_SCOPE || 'agent:invoke:identity' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`shared PingFederate answered HTTP ${r.status}: ${j.error ?? ''} ${j.error_description ?? ''}`.trim());
  const sha8 = (t) => `sha256 ${crypto.createHash('sha256').update(t).digest('hex').slice(0, 8)} (hash only)`;
  return {
    ok: true, real: true, issuer: 'pingfederate',
    tokenSha: sha8(j.access_token), tokenBody: null,
    claims: { expires_in: j.expires_in, scope: j.scope, token_type: j.token_type },
    ttlSeconds: j.expires_in,
  };
}

export async function realStanding({ fetchFn = fetch, env, sharedEnv = loadSharedEnv } = {}) {
  const e = env ?? { ...sharedEnv(), ...process.env };
  const envId = e.PINGONE_ENVIRONMENT_ID;
  const clientId = e.PINGONE_WORKER_CLIENT_ID || e.PINGONE_WORKER_ID;
  const secret = e.PINGONE_WORKER_CLIENT_SECRET || e.PINGONE_WORKER_SECRET;
  const key = `${clientId}:${secret}`;
  const r = await fetchFn(`https://auth.pingone.com/${envId}/as/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(key).toString('base64')}` },
    body: form({ grant_type: 'client_credentials', scope: e.JIT_LAB_AGENT_SCOPE || 'agent:identity' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`PingOne answered HTTP ${r.status}: ${j.error ?? ''} ${j.error_description ?? ''}`.trim());
  const sha8 = (t) => `sha256 ${crypto.createHash('sha256').update(t).digest('hex').slice(0, 8)} (hash only)`;
  return {
    ok: true, real: true,
    tokenSha: sha8(j.access_token), tokenBody: null,
    claims: { expires_in: j.expires_in, scope: j.scope, token_type: j.token_type },
    ttlSeconds: j.expires_in,
  };
}
