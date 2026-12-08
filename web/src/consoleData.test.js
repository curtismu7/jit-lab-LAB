// Console data follows the existing run, not a second evidence model (criterion 29.1/29.5/29.6).
import { describe, expect, it } from "vitest";
import { consoleDataFor, promptGroups } from "./consoleData";
import { hopsForMint } from "../../server/src/hops.js";
import { tokensOf } from "./agent-run/tokenChain.js";

const b64u = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const mockToken = `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ iss: "mock-issuer", sub: "passenger-chat-agent", jti: "mock-only", iat: 100, exp: 400 })}.fixture`;
const mockMint = hopsForMint({ kind: "jit", toolId: "get_itinerary", token: mockToken, ttlS: 300, claims: { scope: "itinerary:read" }, said: "Show my trip" });

const turn = { id: 1, you: "Show my trip", who: "Agent", text: "A JIT credential.", outcome: "PERMIT" };

describe("prompt preparation", () => {
  it("supplies every existing prompt once, grouped without inventing a prompt", () => {
    const groups = promptGroups();
    expect(groups.map((group) => group.label)).toEqual(["Runs here", "Broker controls"]);
    expect(groups.flatMap((group) => group.items).map((item) => item.id)).toEqual(["trip", "refund", "replay", "standing", "revoke"]);
    expect(groups.flatMap((group) => group.items).every((item) => item.text && item.outcome && item.stops !== undefined)).toBe(true);
  });
});

describe("Console run preparation", () => {
  it("keeps the exact run hops, exposes the agent-run/1 trace and derives Mock tokens through the shared parser", () => {
    const data = consoleDataFor({ turns: [turn], hops: mockMint });
    const record = JSON.parse(data.runRecord);
    expect(data.hops).toEqual(mockMint);
    const { id: _internalId, ...savedTurn } = turn;
    expect(record).toEqual({ format: "agent-run/1", turns: [savedTurn], hops: mockMint });
    expect(data.trace).toEqual(record.hops);
    expect(data.trace).toEqual(mockMint);
    expect(data.tokens).toHaveLength(1);
    expect(data.tokens[0].raw).toBe(mockToken);
    expect(data.tokens[0].header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(data.tokens[0].payload.scope).toBeUndefined();
    expect(data.tokens).toEqual(tokensOf(mockMint));
    expect(data.tokenEvidence[0].source).toBe("mock");
    expect(data.tokenEvidence[0].raw).toBe(mockToken);
    expect(JSON.stringify(data)).not.toContain("secret");
  });

  it("an empty run stays empty: no trace rows and an honest no-token state", () => {
    const data = consoleDataFor({ turns: [], hops: [] });
    expect(data.trace).toEqual([]);
    expect(data.tokens).toEqual([]);
    expect(data.tokenMessage).toBe("No tokens in this run.");
  });

  it("preserves Real hop provenance and a hash-only display without inventing a decodable token", () => {
    const real = hopsForMint({ kind: "standing", toolId: "issue_refund", source: "real", tokenSha: "sha256 deadbeef (hash only)", tokenBody: null, ttlS: 2592000, claims: { iss: "stubbed-issuer.example", scope: "agent:invoke:identity" }, said: "Mint the standing credential" });
    const stripped = real.map((hop) => { const { source, ...rest } = hop; return rest; });
    expect(consoleDataFor({ turns: [turn], hops: stripped }).trace[1].source).not.toBe("real");
    const data = consoleDataFor({ turns: [turn], hops: real });
    expect(data.trace[1].source).toBe("real");
    expect(data.trace[1].response.body.token).toBe("sha256 deadbeef (hash only)");
    expect(data.trace.some((hop) => hop.tokenBody || hop.tokenSha)).toBe(false);
    expect(data.tokens).toEqual([]);
    expect(data.tokenMessage).toBe("No decodable token in this run; redacted evidence is listed separately.");
    expect(data.tokenEvidence).toHaveLength(1);
    expect(data.tokenEvidence[0]).toEqual({ hop: 2, source: "real", raw: null, display: "sha256 deadbeef (hash only)", claims: { iss: "stubbed-issuer.example", scope: "agent:invoke:identity" } });
    expect(consoleDataFor({ turns: [turn], hops: stripped }).tokenEvidence).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/client_secret|password|authorization/i);
  });

  it("keeps reissued and masked recorded tokens tied to their recorded hop without labelling them Mock", () => {
    const token = `${mockToken.slice(0, -1)}x`;
    const hops = [
      { n: 2, source: "recorded", from: "agent", to: "issuer", response: { body: { access_token: token } } },
      { n: 3, source: "recorded", from: "agent", to: "issuer", response: { body: { access_token: "[redacted]" } } },
    ];
    const data = consoleDataFor({ turns: [], hops });
    expect(data.tokens).toEqual(tokensOf(hops));
    expect(data.tokenEvidence[0]).toMatchObject({ hop: 2, source: "recorded", raw: token });
    expect(data.tokenEvidence[1]).toMatchObject({ hop: 3, source: "recorded", raw: null });
    expect(JSON.stringify(data.tokenEvidence)).not.toContain('"source":"mock"');
  });

  it("a denial remains attached to its own trace row and run record", () => {
    const denied = { n: 1, kind: "policy-check", title: "Replay refused", from: "attacker", to: "api", verdict: "deny", mock: true, response: { status: 200, body: { accepted: false, why: "expired" } } };
    const data = consoleDataFor({ turns: [{ ...turn, outcome: "DENY" }], hops: [denied] });
    expect(data.trace[0]).toMatchObject({ verdict: "deny", response: { body: { why: "expired" } } });
    expect(JSON.parse(data.runRecord).turns[0].outcome).toBe("DENY");
  });
});
