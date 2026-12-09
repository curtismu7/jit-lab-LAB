// Chat-driver conversion tests (docs/CHAT-DRIVER-SWEEP.md wave 3, jit-lab-LAB row):
// criterion 21 — the agent is a chat and the landing view. The three fleet prompts map to the
// lab's own engine calls; the reply is derived from each run's data (nothing invented); text the
// lab cannot act on gets the agent's question and sends nothing.
import fs from "node:fs";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AgentRunTab, { promptOf, caseFor, hopsForMint, hopsForReplay, hopsForRun, hopsForRevoke } from "../AgentRunTab.jsx";
import { AIRLINE } from "../../../server/src/brand/airlineBrand.js";

const CATALOG = {
  banner: "SIMULATED", source: "mock",
  story: { brand: AIRLINE.name, captureStory: "Emma asks the agent…" },
  tools: [
    { id: "get_itinerary", scope: "itinerary:read" },
    { id: "get_member_profile", scope: "loyalty:read" },
    { id: "issue_refund", scope: "refund:write" },
  ],
  standingTtlS: 2592000, jitTtlS: 300, workspaceId: "default",
};

const MINT = (kind) => ({
  kind, reused: kind === "standing", ttlS: kind === "standing" ? 2592000 : 300,
  token: "mock.jwt.token", claims: { scope: kind === "standing" ? "a b c" : "refund:write", tool: "issue_refund" },
});
const ATTACK = (kind, accepted) => ({
  kind, tool: "issue_refund", captureAgeS: 3600, accepted,
  why: accepted ? "still valid: 30 days remain" : "dead: the 300 s TTL expired 55 min before the replay.",
});

function mockApi(over = {}) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init) => {
    const clean = String(url).split("?")[0];
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url: clean, body });
    if (clean === "/api/catalog") return ok(CATALOG);
    if (clean === "/api/info") return ok({ source: "mock", banner: "SIMULATED", realAvailable: false, realReason: "x" });
    if (clean === "/api/mint") return ok({ banner: "S", source: "mock", ...MINT(body.kind) });
    if (clean === "/api/attack") return ok({ banner: "S", source: "mock", ...ATTACK(body.kind, over.accepted ?? false) });
    if (clean === "/api/revoke-tool") return ok({ ok: true, note: "revoked" });
    if (clean === "/api/talk") return ok({ talkTrack: [] });
    return ok({});
  });
  return calls;
}
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

const ready = () => waitFor(() => expect(screen.getByTestId("composer-input")).toBeInTheDocument());
const type = async (text) => {
  const box = screen.getByTestId("composer-input");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.submit(box.closest("form") ?? box);
};

describe("AgentRunTab: the agent is a chat (criterion 21)", () => {
  beforeEach(() => { mockApi(); window.location.hash = ""; });
  it("opens as the landing view: greeting, composer with Send, and no Run button", async () => {
    render(<AgentRunTab />);
    await ready();
    expect(screen.getByTestId("agent-column")).toBeInTheDocument();
    expect(screen.getByTestId("composer-input")).toBeInTheDocument();
    expect(screen.getByTestId("composer-send")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^run\b/i })).toBeNull();
    expect(screen.getAllByText(/passenger-chat-agent/i).length).toBeGreaterThan(0);
  });

  it("the five prompts use the all-prompts picker, never the retired chips surface", () => {
    const source = fs.readFileSync("src/AgentRunTab.jsx", "utf8");
    expect(source).not.toMatch(/\bchips\s*=/);
    expect(source).toContain("const pickerGroups = promptGroups()");
    expect(source).toContain("groups: pickerGroups");
  });

  it("the three fleet prompts are offered as picker items in the agent's words", async () => {
    render(<AgentRunTab />);
    await ready();
    for (const words of ["Show my trip", "Refund my fare", "Replay that credential an hour later"]) {
      expect(screen.getAllByText(new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).length).toBeGreaterThan(0);
    }
  });

  it("typed 'show my trip' mints JIT for the itinerary tool and answers from the run", async () => {
    const calls = mockApi();
    render(<AgentRunTab />);
    await ready();
    await type("show my trip");
    await waitFor(() => expect(calls.some((c) => c.url === "/api/mint" && c.body.kind === "jit")).toBe(true));
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").length).toBeGreaterThan(0));
    expect(screen.getAllByTestId("turn-answer-text")[0]).toHaveTextContent(/JIT credential for get_itinerary/);
  });

  it("typed 'refund my fare' mints JIT for issue_refund and replays it fresh (accepted)", async () => {
    const calls = mockApi({ accepted: true });
    render(<AgentRunTab />);
    await ready();
    await type("refund my fare");
    await waitFor(() => expect(calls.some((c) => c.url === "/api/mint" && c.body.kind === "jit")).toBe(true));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/attack" && c.body.kind === "jit" && c.body.captureAgeS === 0)).toBe(true));
    await waitFor(() => expect(screen.getAllByText(/accepted/i).length).toBeGreaterThan(0));
  });

  it("typed 'replay that credential an hour later' replays standing + JIT at 3600 s", async () => {
    const calls = mockApi();
    render(<AgentRunTab />);
    await ready();
    await type("replay that credential an hour later");
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/attack" && c.body.captureAgeS === 3600).length).toBe(2));
  });

  it("text the lab cannot act on gets a question and sends nothing", async () => {
    const calls = mockApi();
    render(<AgentRunTab />);
    await ready();
    await type("what is the weather in Denver");
    await waitFor(() => expect(screen.getAllByText(/how long|captured|replay|credential/i).length).toBeGreaterThan(0));
    expect(calls.some((c) => c.url === "/api/mint" || c.url === "/api/attack")).toBe(false);
  });

  it("Reset empties the chat: turns, run, selection and tried-prompts are all cleared (a clean slate)", async () => {
    const calls = mockApi();
    const { rerender } = render(<AgentRunTab />);
    await ready();
    await type("show my trip");
    await waitFor(() => expect(screen.getAllByTestId("turn").length).toBeGreaterThan(0));
    // the lab clears its state and re-mounts the tab with resetKey bumped (what App's onReset does)
    rerender(<AgentRunTab resetKey={1} />);
    await waitFor(() => expect(screen.queryByTestId("turn")).toBeNull());
    expect(screen.queryByTestId("verdict-banner")).toBeNull();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet");
    // the composer history is cleared too: an Up arrow must not recall the pre-Reset prompt
    const box = screen.getByTestId("composer-input");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(box.value).toBe("");
  });

  it("a picker preset auto-submits its words and shows its used label without a Send click", async () => {
    const calls = mockApi();
    render(<AgentRunTab />);
    await ready();
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "trip" } });
    expect(screen.getByTestId("turn").querySelector(".turn__said")).toHaveTextContent("Show my trip");
    expect(screen.getByRole("option", { name: "Show my trip · tried" })).toBeInTheDocument();
    await waitFor(() => expect(calls).toContainEqual({ url: "/api/mint", body: { kind: "jit", tool: "get_itinerary" } }));
  });
});

describe("Agent + Evidence standard (24-28)", () => {
  it("offers five shared views and a Run record with Sequence first", async () => {
    mockApi();
    render(<AgentRunTab />);
    await ready();
    expect(screen.getAllByRole("button", { name: /^(Sequence|Movie reel|Topology|Tokens|Flow)$/ })).toHaveLength(5);
    expect(screen.getByTestId("evtab-sequence")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("evidence-starter")).toBeInTheDocument();
    expect(screen.queryByTestId("toggle-run-record")).toBeNull(); // no run yet means no record to inspect
    expect(screen.getByTestId("steps-switch")).not.toBeChecked();
  });

  it("Show each step reveals the same hops as evidence; off reports their hidden count", async () => {
    mockApi();
    render(<AgentRunTab />);
    await ready();
    await type("Show my trip");
    await waitFor(() => expect(screen.getByTestId("turn")).toHaveTextContent("2 steps hidden"));
    expect(screen.getByTestId("steps-hidden")).toHaveTextContent("2 steps hidden");
    expect(screen.getByTestId("steps-switch")).not.toBeChecked();
    fireEvent.click(screen.getByTestId("steps-switch"));
    expect(screen.queryByTestId("steps-hidden")).toBeNull();
    expect(screen.getByTestId("turn-steps")).toHaveTextContent("The issuer mints the JIT (300 s) credential");
  });

  it("agent placement and the shell share one page-scroll implementation", async () => {
    mockApi();
    const { container } = render(<AgentRunTab />);
    await ready();
    // The full placement controls appear at desktop width; jsdom defaults to a 1024px viewport.
    expect(screen.getByTestId("agent-float")).toHaveAttribute("aria-label", "Float the agent over the page");
    expect(screen.getByTestId("agent-split")).toHaveAttribute("role", "separator");
    expect(container.querySelector("[data-testid=agent-run]")).toHaveAttribute("data-agent-place", "dock");
  });

  it("refund mint and replay have unique chronological hop numbers", () => {
    const run = hopsForRun(
      { kind: "jit", toolId: "issue_refund", said: "Refund my fare" },
      [{ kind: "jit", source: "mock", captureAgeS: 0, accepted: true }],
      "Refund my fare",
    );
    expect(run.map((hop) => hop.n)).toEqual([1, 2, 3]);
    expect(run.map((hop) => hop.title)).toEqual([
      "You asked the agent",
      "The issuer mints the JIT (300 s) credential",
      "Replay of the jit credential at capture + 0 min",
    ]);
  });

  it("revoke has one chat hop, then revocation, then its refused fresh JIT", async () => {
    expect(caseFor("Revoke the refund tool")).toEqual({ kind: "revoke" });
    const run = hopsForRevoke({ note: "simulated revocation" }, "Revoke the refund tool", { kind: "jit", captureAgeS: 0, accepted: false, why: "tool revoked" });
    expect(run.map((hop) => hop.n)).toEqual([1, 2, 3]);
    expect(run.filter((hop) => hop.kind === "agent-reply")).toHaveLength(1);
    expect(run.map((hop) => hop.kind)).toEqual(["agent-reply", "policy-change", "policy-check"]);
    expect(run.every((hop) => hop.mock)).toBe(true);

    const calls = mockApi();
    render(<AgentRunTab />);
    await ready();
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "revoke" } });
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent(/fresh JIT credential was refused/));
    expect(calls.filter((c) => c.url === "/api/revoke-tool")).toHaveLength(1);
    expect(calls.some((c) => c.url === "/api/mint")).toBe(false);
    expect(calls.find((c) => c.url === "/api/attack")?.body).toEqual({ kind: "jit", tool: "issue_refund", captureAgeS: 0 });
  });
});

describe("promptOf and caseFor (pure, pinned)", () => {
  it("promptOf words each scenario from the agent's voice", () => {
    expect(promptOf({ kind: "trip" })).toMatch(/show my trip/i);
    expect(promptOf({ kind: "refund" })).toMatch(/refund my fare/i);
    expect(promptOf({ kind: "replay" })).toMatch(/replay that credential an hour later/i);
  });
  it("caseFor maps typed text; two readings and unknown text return null", () => {
    expect(caseFor("can you show my trip?")).toEqual({ kind: "trip" });
    expect(caseFor("please refund my fare")).toEqual({ kind: "refund" });
    expect(caseFor("replay it an hour later")).toEqual({ kind: "replay" });
    expect(caseFor("refund $20 and refund $50")).toBeNull();
    expect(caseFor("tell me a joke")).toBeNull();
  });
});
