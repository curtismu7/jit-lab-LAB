// Agent run tab: a chat with Emma Hartley's passenger-chat-agent (the fleet's standard agent
// interface, criterion 21: the agent is a chat and the landing view; docs/CHAT-DRIVER-SWEEP.md
// wave 3). The visitor types or picks a prompt; caseFor() reads it as one of the lab's own
// engine calls (mint / attack / revoke). The reply is derived from each call's own data — the
// mint's TTL and scope, the replay run's accepted/why — nothing invented. The lab's Broker tab
// stays as the second tab with every control it had.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { getCatalog, mint, attack, revokeTool, resetServer } from "./lib/api.js";
import { AIRLINE } from "../../server/src/brand/airlineBrand.js";

// resetKey: the component re-shows a clean slate when the lab's Reset clears it (an owner's
// "start over" must empty the chat: turns, run, selection, tried-prompts history).

const TTL = (s) => (s >= 86400 ? `${Math.round(s / 86400)} days` : `${s}s`);
const toolLabel = (id) => String(id ?? "").replace(/_/g, " ");

// The three fleet prompts (CHAT-DRIVER-SWEEP row) in the agent's own words.
export const promptOf = (sc) => {
  if (sc.kind === "trip") return "Show my trip";
  if (sc.kind === "refund") return "Refund my fare";
  if (sc.kind === "replay") return "Replay that credential an hour later";
  if (sc.kind === "standing") return "Mint the standing credential";
  if (sc.kind === "revoke") return "Revoke the refund tool";
  return sc.kind;
};

// What the visitor typed, read as one of the lab's engine calls. Two readings or nothing the lab
// can act on -> null: the agent asks, and nothing is sent.
export function caseFor(text) {
  const t = String(text ?? "").toLowerCase();
  const asksTrip = /(show|see|view|look up|whats|what's|my)\b.*\b(trip|itinerary|booking|flight)\b|\bmy trip\b/.test(t) || /\bitinerary\b/.test(t);
  // "Revoke the refund tool" is one revocation, not an ambiguous refund request.
  const asksRefund = !/\b(revoke|revocation)\b/.test(t) && /\b(refund|reimburse|credit me)\b/.test(t);
  const asksReplay = /\b(replay|reuse|replay it|that credential|captured credential|stolen token)\b/.test(t) && /(later|hour|min|day|again)/.test(t);
  const asksStanding = /\bmint\b.*\bstanding\b/.test(t);
  const asksRevoke = /\b(revoke|revocation)\b/.test(t);
  const hits = [asksTrip, asksRefund, asksReplay, asksStanding, asksRevoke].filter(Boolean).length;
  if (hits > 1) return null; // two readings: ask, never guess
  if (asksStanding) return { kind: "standing" };
  if (asksRevoke) return { kind: "revoke" };
  if (asksTrip) return { kind: "trip" };
  if (asksRefund) {
    // an explicit amount is a second reading unless it is just wording ("refund my fare")
    const amounts = (t.match(/\$\s?\d[\d,]*(?:\.\d{1,2})?/g) || []).length;
    if (amounts > 1) return null;
    return { kind: "refund" };
  }
  if (asksReplay) return { kind: "replay" };
  return null;
}

// Only the standing mint is Real. Chat, replay and the JIT teaching leg stay on the lab's own
// engine, and say so; the server's redacted token display is passed through, never reconstructed.
const provenance = (r) => r.source === "real" && r.kind === "standing" ? { source: "real" } : { mock: true };
const displayToken = (r) => r.token ?? r.tokenDisplay ?? r.tokenSha;
const mintTtl = (r) => r.kind === "jit" ? `${r.ttlS ?? 300} s` : TTL(r.ttlS ?? 2592000);
const mintHops = (r) => [
  { n: 1, kind: "agent-reply", title: "You asked the agent", from: "person", to: "agent", verdict: "ok", mock: true,
    request: { method: "chat", body: r.said ?? "" }, response: { status: 200, body: { text: `Getting the ${r.kind ?? "jit"} credential for ${r.toolId ?? "the tool"}.` } } },
  { n: 2, kind: "token-issuance", title: `The issuer mints the ${r.kind === "standing" ? `standing (${mintTtl(r)})` : `JIT (${r.ttlS ?? 300} s)`} credential`, from: "agent", to: "issuer",
    verdict: "ok", ...provenance(r),
    request: { method: "POST", url: "/api/mint", body: { kind: r.kind ?? "jit", tool: r.toolId } },
    response: { status: 200, body: { scope: r.claims?.scope, ttlS: r.ttlS, reused: r.reused ?? false, token: displayToken(r) } },
    claimsAfter: r.claims ? { ...r.claims } : undefined },
];
export function hopsForMint(r) {
  return mintHops({ ...r, kind: r.kind ?? "jit" });
}

export function hopsForRun(mintResult, replays, said) {
  const prefix = mintResult ? mintHops(mintResult) : [];
  return [...prefix, ...hopsForReplay(replays, said).map((hop) => hop.n === 1 && prefix.length ? null : ({ ...hop, n: hop.n + prefix.length - 1 })).filter(Boolean)];
}

export function hopsForRevoke(r, said, fresh) {
  const hops = [
    { n: 1, kind: "agent-reply", title: "You asked the agent", from: "person", to: "agent", verdict: "ok", mock: true,
      request: { method: "chat", body: said ?? "" }, response: { status: 200, body: { text: "Revoking the refund tool at the issuer." } } },
    { n: 2, kind: "policy-change", title: "The issuer revokes the refund tool", from: "agent", to: "issuer", verdict: "ok", mock: true,
      request: { method: "POST", url: "/api/revoke-tool", body: { tool: "issue_refund" } },
      response: { status: 200, body: r },
      decision: { outcome: "TOOL REVOKED", by: "Credential issuer", reasons: [r.note] } },
  ];
  // Reuse the single replay builder and keep its first chat hop out of this composite run.
  return fresh ? [...hops, ...hopsForReplay([fresh], said).slice(1).map((hop) => ({ ...hop, n: hop.n + 1 }))] : hops;
}
export function hopsForReplay(runs, said) {
  const hops = [{
    n: 1, kind: "agent-reply", title: "You asked the agent", from: "person", to: "agent", verdict: "ok", mock: true,
    request: { method: "chat", body: said ?? "" }, response: { status: 200, body: { text: "Replaying the captured credential at capture + 60 min." } },
  }];
  for (const [i, r] of runs.entries()) {
    hops.push({
      n: hops.length + 1, kind: "policy-check", title: `Replay of the ${r.kind} credential at capture + ${Math.round(r.captureAgeS / 60)} min`,
      from: "attacker", to: "api", verdict: r.accepted ? "ok" : "deny", mock: true,
      request: { method: "POST", url: "/api/attack", body: { kind: r.kind, captureAgeS: r.captureAgeS } },
      response: { status: 200, body: { accepted: r.accepted, why: r.why } },
      decision: { outcome: r.accepted ? "PERMIT" : "DENY", by: "Tool API (expiry check)", reasons: [r.why] },
      _kindLabel: r.kind,
    });
  }
  return hops;
}

// The canonical Start over button clears optimistically. This lab's server owns revoked tools and
// remembered credentials, so pass its click through only after /api/reset has succeeded. A failed
// reset never reaches the shared clear (or its success announcement); the caller reports the error.
// Preserve the shared start-over callback's synchronous completion contract: after the guarded
// server call succeeds the local clear is complete before the shared focus/announcement effects run.
function localStartOver(reset, clear) {
  return () => { clear(); void reset(); };
}

function ServerResetBoundary({ onStartOver, children }) {
  const root = useRef(null);
  const pending = useRef(false);
  const confirmed = useRef(false);
  const [error, setError] = useState(null);
  const confirm = async (event) => {
    const button = event.target.closest('[data-testid="start-over"]');
    if (!button || confirmed.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (pending.current || button.getAttribute("aria-disabled") === "true") return;
    pending.current = true;
    setError(null);
    try {
      if (await onStartOver() === false) return;
      confirmed.current = true;
      root.current?.querySelector('[data-testid="start-over"]')?.click();
    } catch (e) {
      setError(`Reset failed on the server: ${e.message}. The conversation and lab state were not reset.`);
    } finally {
      pending.current = false;
      confirmed.current = false;
    }
  };
  return <div ref={root} style={{ display: "contents" }} onClickCapture={confirm}>
    {error && <p className="alert" role="alert" data-testid="reset-error">{error}</p>}
    {children}
  </div>;
}

export default function AgentRunTab({ catalog: catalogProp, resetKey = 0, onStartOver }) {
  const [catalog, setCatalog] = useState(catalogProp ?? null);
  const [turns, setTurns] = useState([]);
  const [run, setRun] = useState({ hops: [], key: 0 });
  const [selected, setSelected] = useState(null);
  const resets = useRef(0);
  const turnsStarted = useRef(0);
  const live = useRevealedHops({ hops: run.hops, runKey: run.key });
  useEffect(() => { if (live.last) setSelected(live.last.n); }, [live.revealed, run.key]); // the newest hop follows the reveal

  const clear = useCallback(() => {
    resets.current += 1; // a late engine response cannot restore the cleared run
    setTurns([]); setRun({ hops: [], key: 0 }); setSelected(null);
  }, []);
  const startOver = useCallback(async () => {
    if (onStartOver) return onStartOver();
    await resetServer();
    clear();
    return true;
  }, [onStartOver, clear]);

  // Reset is successful only after the server clears. Start over uses the same clear, with its
  // announcement and focus supplied by the shared AgentColumn.
  useEffect(() => {
    if (resetKey) clear();
  }, [resetKey, clear]);

  useEffect(() => { if (!catalogProp) getCatalog().then(setCatalog).catch(() => {}); }, [catalogProp]);

  const cast = useMemo(() => ({
    brand: catalog?.story?.brand ?? AIRLINE.name,
    agent: "passenger-chat-agent",
    person: "Emma Hartley",
  }), [catalog]);

  // One turn = one engine exchange. The reply is derived from the call's own data (guide rule).
  const say = async (text) => {
    const id = Date.now();
    const resetGeneration = resets.current;
    const turnGeneration = ++turnsStarted.current;
    const c = caseFor(text);
    // Invalidate the previous reply now, even when this prompt needs clarification. Its async
    // response may still arrive, but it cannot finish over this newer turn or remain as its evidence.
    const current = () => resets.current === resetGeneration && turnsStarted.current === turnGeneration;
    setTurns((t) => [...t, { id, you: text, working: true }]);
    setSelected(null);
    setRun((old) => ({ hops: [], key: old.key + 1 }));
    const finish = (turn) => {
      if (!current()) return;
      setTurns((old) => old.map((x) => (x.id === id ? { id, you: text, ...turn } : x)));
    };
    try {
      if (!c) {
        finish({ who: "Agent", outcome: null, text: "I can mint the agent's credential, replay a captured one, revoke a tool, or show the trip it was for. Try: \"Show my trip\", \"Refund my fare\", or \"Replay that credential an hour later\"." });
        return;
      }
      let hops = [];
      let answer = "";
      if (c.kind === "trip" || c.kind === "refund" || c.kind === "standing") {
        const kind = c.kind === "standing" ? "standing" : "jit";
        const toolId = c.kind === "trip" ? "get_itinerary" : "issue_refund";
        const r = await mint(kind, toolId);
        const mintResult = { ...r, kind, toolId, said: text };
        hops = hopsForMint(mintResult);
        answer = c.kind === "trip"
          ? `The agent holds a JIT credential for get_itinerary: scope ${r.claims?.scope}, TTL ${TTL(r.ttlS)}. It dies on its own in ${TTL(r.ttlS)}.`
          : `The issuer returned a ${kind} credential: scope ${r.claims?.scope}, TTL ${TTL(r.ttlS)}${r.reused ? " (the standing credential was reused)" : ""}.`;
        if (c.kind === "refund") {
          const fresh = await attack("jit", "issue_refund", 0);
          hops = hopsForRun(mintResult, [fresh], text);
          answer = fresh.accepted
            ? `Refund done with a JIT credential used at once: the tool API accepted it (scope ${r.claims?.scope}, TTL ${TTL(r.ttlS)} — used well inside its life).`
            : `The refund could not run: the tool API refused the JIT credential. ${fresh.why}`;
        }
      } else if (c.kind === "revoke") {
        const revoked = await revokeTool("issue_refund");
        const fresh = await attack("jit", "issue_refund", 0);
        hops = hopsForRevoke(revoked, text, fresh);
        answer = `${revoked.note}. A fresh JIT credential was ${fresh.accepted ? "accepted" : "refused"}. ${fresh.why}`;
      } else {
        const standing = await attack("standing", "issue_refund", 3600);
        const jit = await attack("jit", "issue_refund", 3600);
        hops = hopsForReplay([standing, jit], text);
        answer = `One hour after capture: the standing credential is ${standing.accepted ? "still accepted — that is the standing risk" : "refused"}; the JIT credential is ${jit.accepted ? "accepted" : "dead"}. ${jit.why}`;
      }
      if (!current()) return;
      setRun((old) => ({ hops, key: old.key + 1 }));
      finish({ who: "Agent", outcome: hops.some((h) => h.verdict === "deny") ? "DENY" : "PERMIT", text: answer, steps: hops, governance: governanceOf(hops) });
    } catch (e) {
      if (!current()) return;
      setRun((old) => ({ hops: [], key: old.key + 1 }));
      finish({ who: "Lab server", outcome: "ERROR", text: `The lab did not answer: ${e.message}. Nothing is claimed about the call.` });
    }
  };

  const chips = [
    { kind: "trip", text: promptOf({ kind: "trip" }) },
    { kind: "refund", text: promptOf({ kind: "refund" }) },
    { kind: "replay", text: promptOf({ kind: "replay" }) },
  ];
  const pickerGroups = [
    { label: "Runs here", items: chips.map((c) => ({ id: c.kind, text: c.text, onPick: () => say(c.text) })) },
    { label: "Broker controls", items: [
      { id: "mint-standing", text: promptOf({ kind: "standing" }), title: "The 30-day token, minted once and held", onPick: () => say(promptOf({ kind: "standing" })) },
      { id: "revoke", text: promptOf({ kind: "revoke" }), title: "Even a fresh JIT credential dies", onPick: () => say(promptOf({ kind: "revoke" })) },
    ] },
  ];

  const last = turns[turns.length - 1];
  const reply = live.done ? last : null;
  const working = live.playing || Boolean(last?.working);
  const composer = { kind: "chat", onSubmit: say, running: working, maxLength: 400, placeholder: "Type what the passenger would say" };
  const beginOver = localStartOver(startOver, clear);
  return (
    <ServerResetBoundary onStartOver={startOver}>
    <AgentRunLayout
      labId="/jit-lab/"
      onStartOver={beginOver}
      agent={<AgentColumn
        live={live}
        agent={{ initials: "AI", name: cast.agent, actingFor: `${cast.person} · ${cast.brand}` }}
        now={nowOf(live)}
        status={working ? "running" : live.held ? "held" : reply ? (reply.outcome === "DENY" ? "refused" : "done") : "ready"}
        starter={{ title: `${cast.agent} at ${cast.brand}`, blurb: `Ask for ${cast.person}'s trip, a refund, or replay a captured credential. Each prompt runs the lab's real engine and the evidence column draws every hop.` }}
        turns={turns}
        scrollKey={last?.id}
        chips={{ label: "What to type", items: chips.map((c) => ({ id: c.kind, text: c.text, stops: c.kind === "replay", onPick: () => say(c.text) })) }}
        picker={{ heading: "All prompts", label: "All prompts", groups: pickerGroups }}
        composer={composer}
      />}
      evidence={<EvidenceColumn
        hops={run.hops} shown={live.shown} started={live.revealed > 0} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={live.playing} JsonView={Json} onReplay={live.replay} saveTurns={turns.slice(-1)} runKey={run.key}
        decision={reply && reply.outcome ? { outcome: reply.outcome, text: reply.text } : null}
      />}
    />
    </ServerResetBoundary>
  );
}
export { resetServer };
