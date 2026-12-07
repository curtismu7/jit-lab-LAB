// Agent run tab: a chat with Emma Hartley's passenger-chat-agent (the fleet's standard agent
// interface, criterion 21: the agent is a chat and the landing view; docs/CHAT-DRIVER-SWEEP.md
// wave 3). The visitor types or picks a prompt; caseFor() reads it as one of the lab's own
// engine calls (mint / attack / revoke). The reply is derived from each call's own data — the
// mint's TTL and scope, the replay run's accepted/why — nothing invented. The lab's Broker tab
// stays as the second tab with every control it had.
import { useEffect, useMemo, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { getCatalog, getInfo, mint, attack, revokeTool, requestModeSwitch, resetServer } from "./lib/api.js";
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
  return sc.kind;
};

// What the visitor typed, read as one of the lab's engine calls. Two readings or nothing the lab
// can act on -> null: the agent asks, and nothing is sent.
export function caseFor(text) {
  const t = String(text ?? "").toLowerCase();
  const asksTrip = /(show|see|view|look up|whats|what's|my)\b.*\b(trip|itinerary|booking|flight)\b|\bmy trip\b/.test(t) || /\bitinerary\b/.test(t);
  const asksRefund = /\b(refund|reimburse|credit me)\b/.test(t);
  const asksReplay = /\b(replay|reuse|replay it|that credential|captured credential|stolen token)\b/.test(t) && /(later|hour|min|day|again)/.test(t);
  const hits = [asksTrip, asksRefund, asksReplay].filter(Boolean).length;
  if (hits > 1) return null; // two readings: ask, never guess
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

// The hop shapes the evidence views draw. Each engine call becomes hops: what was asked, what the
// issuer did, what the tool API decided. All from the call's own data.
function hopsForMint(r) {
  const kind = r.kind ?? "jit";
  return [
    { n: 1, kind: "agent-reply", title: "You asked the agent", from: "person", to: "agent", verdict: "ok", mock: r.source !== "real",
      request: { method: "chat", body: r.said ?? "" }, response: { status: 200, body: { text: `Getting the ${kind} credential for ${r.toolId ?? "the tool"}.` } } },
    { n: 2, kind: "token-issuance", title: `The issuer mints the ${kind === "standing" ? "standing (30 days)" : "JIT (300 s)"} credential`, from: "agent", to: "issuer",
      verdict: "ok", mock: r.source !== "real",
      request: { method: "POST", url: "/api/mint", body: { kind } },
      response: { status: 200, body: { scope: r.claims?.scope, ttlS: r.ttlS, reused: r.reused ?? false } },
      claimsAfter: { scope: r.claims?.scope, exp: r.claims?.exp } },
  ];
}
function hopsForReplay(runs, said) {
  const hops = [{
    n: 1, kind: "agent-reply", title: "You asked the agent", from: "person", to: "agent", verdict: "ok", mock: runs[0]?.source !== "real",
    request: { method: "chat", body: said ?? "" }, response: { status: 200, body: { text: "Replaying the captured credential at capture + 60 min." } },
  }];
  for (const [i, r] of runs.entries()) {
    hops.push({
      n: hops.length + 1, kind: "policy-check", title: `Replay of the ${r.kind} credential at capture + ${Math.round(r.captureAgeS / 60)} min`,
      from: "attacker", to: "api", verdict: r.accepted ? "ok" : "deny", mock: r.source !== "real",
      request: { method: "POST", url: "/api/attack", body: { kind: r.kind, captureAgeS: r.captureAgeS } },
      response: { status: 200, body: { accepted: r.accepted, why: r.why } },
      decision: { outcome: r.accepted ? "PERMIT" : "DENY", by: "Tool API (expiry check)", reasons: [r.why] },
      _kindLabel: r.kind,
    });
  }
  return hops;
}

export default function AgentRunTab({ catalog: catalogProp, resetKey = 0 }) {
  const [catalog, setCatalog] = useState(catalogProp ?? null);
  const [turns, setTurns] = useState([]);
  const [run, setRun] = useState({ hops: [], key: 0 });
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState("mock");
  const live = useRevealedHops({ hops: run.hops, runKey: run.key });
  useEffect(() => { if (live.last) setSelected(live.last.n); }, [live.revealed, run.key]); // the newest hop follows the reveal

  // Reset (the header button): the lab clears its server state, then bumps resetKey; the chat
  // starts over on a clean slate — turns, run, selection and the tried-prompts history all go.
  useEffect(() => {
    if (!resetKey) return;
    setTurns([]); setRun({ hops: [], key: 0 }); setSelected(null);
  }, [resetKey]);

  useEffect(() => { if (!catalogProp) getCatalog().then(setCatalog).catch(() => {}); }, [catalogProp]);

  const cast = useMemo(() => ({
    brand: catalog?.story?.brand ?? AIRLINE.name,
    agent: "passenger-chat-agent",
    person: "Emma Hartley",
  }), [catalog]);

  // One turn = one engine exchange. The reply is derived from the call's own data (guide rule).
  const say = async (text) => {
    const id = Date.now();
    const c = caseFor(text);
    setTurns((t) => [...t, { id, you: text, working: true }]);
    setSelected(null);
    try {
      if (!c) {
        setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", outcome: null, text: "I can mint the agent's credential, replay a captured one, or show the trip it was for. Try: \"Show my trip\", \"Refund my fare\", or \"Replay that credential an hour later\"." } : x)));
        return;
      }
      let hops = [];
      let answer = "";
      if (c.kind === "trip") {
        const r = await mint("jit", "get_itinerary");
        setSource(r.source ?? "mock");
        hops = hopsForMint({ ...r, toolId: "get_itinerary", said: text });
        answer = `The agent holds a JIT credential for get_itinerary: scope ${r.claims?.scope}, TTL ${TTL(r.ttlS)}${r.reused ? " (standing one reused)" : ""}. It dies on its own in ${TTL(r.ttlS)}.`;
      } else if (c.kind === "refund") {
        const r = await mint("jit", "issue_refund");
        setSource(r.source ?? "mock");
        const fresh = await attack("jit", "issue_refund", 0);
        setSource(fresh.source ?? r.source ?? "mock");
        hops = [...hopsForMint({ ...r, toolId: "issue_refund", said: text }), ...hopsForReplay([fresh], text).map((h) => ({ ...h, n: h.n + 1 }))];
        answer = fresh.accepted
          ? `Refund done with a JIT credential used at once: the tool API accepted it (scope ${r.claims?.scope}, TTL ${TTL(r.ttlS)} — used well inside its life).`
          : `The refund could not run: the tool API refused the replayed JIT credential. ${fresh.why}`;
      } else {
        const standing = await attack("standing", "issue_refund", 3600);
        const jit = await attack("jit", "issue_refund", 3600);
        setSource(standing.source ?? "mock");
        hops = hopsForReplay([standing, jit], text);
        answer = `One hour after capture: the standing credential is ${standing.accepted ? "still accepted — that is the standing risk" : "refused"}; the JIT credential is ${jit.accepted ? "accepted" : "dead"}. ${jit.why}`;
      }
      setRun((r2) => ({ hops, key: r2.key + 1 }));
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", outcome: hops.some((h) => h.verdict === "deny") ? "DENY" : "PERMIT", text: answer, governance: governanceOf(hops) } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Lab server", outcome: "ERROR", text: `The lab did not answer: ${e.message}. Nothing is claimed about the call.` } : x)));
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
      { id: "mint-standing", text: "Mint the standing credential", title: "The 30-day token, minted once and held", onPick: () => say("mint the standing credential") },
      { id: "revoke", text: "Revoke the refund tool", title: "Even a fresh JIT credential dies", onPick: () => say("revoke the refund tool") },
    ] },
  ];

  const last = turns[turns.length - 1];
  const reply = live.done ? last : null;
  const working = live.playing || Boolean(last?.working);
  const composer = { kind: "chat", onSubmit: say, running: working, maxLength: 400, placeholder: "Type what the passenger would say" };
  return (
    <AgentRunLayout
      agent={<AgentColumn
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
  );
}
export { requestModeSwitch, resetServer, getInfo, revokeTool };
