import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRecordings } from './recordings/replay.mjs';
import { createCapture } from './recordings/capture.mjs';
import { runChecks } from './doctor.js';
import { standingMint } from './mockRuns.mjs';
import config from '../../recordings/recordings.config.json' with { type: 'json' };
import pkg from '../../package.json' with { type: 'json' };

const HERE = path.dirname(fileURLToPath(import.meta.url));

export default function recordingsFor({ env, mode, sharedEnv, dir = path.resolve(HERE, '../../recordings') }) {
  const replay = loadRecordings({ dir, labVersion: pkg.version, env });
  const capture = createCapture({ mode: () => mode.source(), scrub: { ...config,
    forbidden: String(env.FORBIDDEN_STRINGS || '').split('\n').map((s) => s.trim()).filter(Boolean),
    mock: standingMint,
  } });
  return { replay, capture, version: pkg.version, checks: async () => [...await runChecks({ env, sharedEnv }), ...replay.doctorChecks()] };
}
