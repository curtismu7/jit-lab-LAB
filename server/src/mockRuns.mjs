import { hopsForMint } from './hops.js';
import { STANDING_TTL_S } from './broker.js';
import { tools } from './cast.js';

// The made-up run whose public labels a scrubbed recording may borrow.
export function standingMint() {
  const tool = tools().find((t) => t.id === 'issue_refund') ?? tools()[0];
  const result = { kind: 'standing', toolId: tool.id, ttlS: STANDING_TTL_S, scope: tool.scope, source: 'mock', claims: { scope: tool.scope }, said: 'Mint the standing credential' };
  return { useCase: 'standing-mint', params: {}, hops: hopsForMint(result), outcome: 'PERMIT', startedAt: 0 };
}
export const mockRuns = () => [standingMint()];
export default mockRuns;
