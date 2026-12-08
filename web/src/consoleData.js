// Data-only preparation for the shared ConsoleViews. Details and Console must read the same run.
import { runToJson } from "./agent-run/runFile.js";
import { tokensOf } from "./agent-run/tokenChain.js";
import { promptOf } from "./agentPrompts.js";

const CATEGORIES = [
  { label: "Runs here", ids: ["trip", "refund", "replay"] },
  { label: "Broker controls", ids: ["standing", "revoke"] },
];

export function promptGroups() {
  return CATEGORIES.map(({ label, ids }) => ({
    label,
    items: ids.map((id) => ({ id, text: promptOf({ kind: id }), outcome: id === "revoke" ? "refused" : "allowed", stops: id === "replay" })),
  }));
}

export function consoleDataFor({ turns = [], hops = [] }) {
  const runRecord = runToJson({ turns, hops });
  const record = JSON.parse(runRecord);
  // The shared token chain keeps its exact shape. A redacted Real credential is not a
  // partially decoded token: its hash and claims are separate evidence, not a synthetic card.
  const tokens = tokensOf(record.hops);
  const tokenEvidence = tokens.map((token) => {
    const hop = record.hops.find((candidate) => candidate.n === token.firstHop);
    return { hop: token.firstHop, source: hop?.source ?? (hop?.mock ? "mock" : "unknown"), raw: token.raw };
  });
  // Do not pass these to the existing TokensView as synthesized readable tokens: it deliberately
  // re-parses the hops. The eventual Console kit can display this redacted evidence directly.
  for (const hop of record.hops.filter((candidate) => candidate.source === "real" && candidate.claimsAfter)) {
    tokenEvidence.push({ hop: hop.n, source: "real", raw: null, display: hop.response?.body?.token, claims: { ...hop.claimsAfter } });
  }
  return {
    hops,
    runRecord,
    trace: record.hops,
    tokens,
    tokenEvidence,
    tokenMessage: tokens.length ? null : tokenEvidence.length ? "No decodable token in this run; redacted evidence is listed separately." : "No tokens in this run.",
  };
}
