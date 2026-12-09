// One definition of the lab's evidence hops, used by both the browser and the Real-mint
// recording server. The Real response contains only redacted claims and a sha256/8 display,
// never the credential. Recording holds these already-redacted hops, not browser-provided data.
const TTL = (seconds) => (seconds >= 86400 ? `${Math.round(seconds / 86400)} days` : `${seconds}s`);
const provenance = (r) => r.source === 'real' && r.kind === 'standing' ? { source: 'real' } : { mock: true };
const displayToken = (r) => r.token ?? r.tokenDisplay ?? r.tokenSha;
export const mintTtl = (r) => r.kind === 'jit' ? `${r.ttlS ?? 300} s` : TTL(r.ttlS ?? 2592000);

export function hopsForMint(r) {
  return [
    { n: 1, kind: 'agent-reply', title: 'You asked the agent', from: 'person', to: 'agent', verdict: 'ok', mock: true,
      request: { method: 'chat', body: r.said ?? '' }, response: { status: 200, body: { text: `Getting the ${r.kind ?? 'jit'} credential for ${r.toolId ?? 'the tool'}.` } } },
    { n: 2, kind: 'token-issuance', title: `The issuer mints the ${r.kind === 'standing' ? `standing (${mintTtl(r)})` : `JIT (${r.ttlS ?? 300} s)`} credential`, from: 'agent', to: 'issuer',
      verdict: 'ok', ...provenance(r),
      request: { method: 'POST', url: '/api/mint', body: { kind: r.kind ?? 'jit', tool: r.toolId } },
      response: { status: 200, body: { scope: r.claims?.scope, ttlS: r.ttlS, reused: r.reused ?? false, token: displayToken(r) } },
      claimsAfter: r.claims ? { ...r.claims } : undefined },
  ];
}

export function hopsForReplay(runs, said) {
  const hops = [{ n: 1, kind: 'agent-reply', title: 'You asked the agent', from: 'person', to: 'agent', verdict: 'ok', mock: true,
    request: { method: 'chat', body: said ?? '' }, response: { status: 200, body: { text: 'Replaying the captured credential at capture + 60 min.' } } }];
  for (const r of runs) hops.push({
    n: hops.length + 1, kind: 'policy-check', title: `Replay of the ${r.kind} credential at capture + ${Math.round(r.captureAgeS / 60)} min`,
    from: 'attacker', to: 'api', verdict: r.accepted ? 'ok' : 'deny', mock: true,
    request: { method: 'POST', url: '/api/attack', body: { kind: r.kind, captureAgeS: r.captureAgeS } },
    response: { status: 200, body: { accepted: r.accepted, why: r.why } },
    decision: { outcome: r.accepted ? 'PERMIT' : 'DENY', by: 'Tool API (expiry check)', reasons: [r.why] }, _kindLabel: r.kind,
  });
  return hops;
}

export function hopsForRun(mintResult, replays, said) {
  const prefix = mintResult ? hopsForMint(mintResult) : [];
  return [...prefix, ...hopsForReplay(replays, said).map((hop) => hop.n === 1 && prefix.length ? null : ({ ...hop, n: hop.n + prefix.length - 1 })).filter(Boolean)];
}

export function hopsForRevoke(r, said, fresh) {
  const hops = [
    { n: 1, kind: 'agent-reply', title: 'You asked the agent', from: 'person', to: 'agent', verdict: 'ok', mock: true,
      request: { method: 'chat', body: said ?? '' }, response: { status: 200, body: { text: 'Revoking the refund tool at the issuer.' } } },
    { n: 2, kind: 'policy-change', title: 'The issuer revokes the refund tool', from: 'agent', to: 'issuer', verdict: 'ok', mock: true,
      request: { method: 'POST', url: '/api/revoke-tool', body: { tool: 'issue_refund' } }, response: { status: 200, body: r },
      decision: { outcome: 'TOOL REVOKED', by: 'Credential issuer', reasons: [r.note] } },
  ];
  return fresh ? [...hops, ...hopsForReplay([fresh], said).slice(1).map((hop) => ({ ...hop, n: hop.n + 1 }))] : hops;
}
