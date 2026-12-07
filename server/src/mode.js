// Mock / Real. Rule 19: runtime server-side mode, POST /api/mode with exactly {source}, GET /api/info
// returns {source, realAvailable, realReason}. Default: Real if configured, else Mock.
// Real = the shared local PingFederate alone mints the standing-pattern credential. Legacy PingOne
// settings stay off here: netguard allows only that loopback issuer and JIT chat is always mock.
// The shared ~/Development/.env carries the credential; its secret is write-only, never returned.
import { loadSharedEnv } from './env.js';

export const MODES = ['mock', 'real'];

export const PF_ONLY = (e) => Boolean(e.JIT_LAB_PF_CLIENT_SECRET);

export function realConfigured(env = process.env, sharedEnv = loadSharedEnv) {
  const e = { ...sharedEnv(), ...env };
  return PF_ONLY(e);
}

export function realReason(env = process.env, sharedEnv = loadSharedEnv) {
  const e = { ...sharedEnv(), ...env };
  if (PF_ONLY(e)) return null;
  return 'Real mode is not configured. Set the shared PingFederate credential JIT_LAB_PF_CLIENT_SECRET in ~/Development/.env (see the ping-shared README), then restart the lab. PingOne-only settings do not enable this lab. Agents never use live credentials; the owner sets them.';
}

export const NO_REAL = 'Real mode is not configured. Set the shared PingFederate credential JIT_LAB_PF_CLIENT_SECRET in ~/Development/.env (see the ping-shared README), then restart the lab. PingOne-only settings do not enable this lab. Agents never use live credentials; the owner sets them.';

export function createMode({ env = process.env, forceMock = false, sharedEnv = loadSharedEnv } = {}) {
  const canReal = !forceMock && realConfigured(env, sharedEnv);
  const state = { source: canReal ? 'real' : 'mock' };
  return {
    info: () => ({ source: state.source, realAvailable: canReal, realReason: canReal ? null : realReason(env, sharedEnv) ?? NO_REAL }),
    source: () => state.source,
    set: (source) => { state.source = source; },
  };
}
