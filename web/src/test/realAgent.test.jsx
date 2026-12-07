// Real-mode rendering of the one real call, with every upstream response stubbed. The chat is
// local routing, and /api/attack stays the lab's mock replay even when /api/info says Real.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import App from "../App.jsx";
import AgentRunTab, { hopsForMint, hopsForRun, hopsForReplay } from "../AgentRunTab.jsx";
import { tokensOf } from "../agent-run/tokenChain.js";
import { AIRLINE } from "../../../server/src/brand/airlineBrand.js";
import { mint, attack, resetServer } from "../lib/api.js";

const INFO = { source: "real", realAvailable: true, realReason: null, banner: "REAL: standing only" };
const CATALOG = { source: "real", banner: "REAL: standing only; the replay is simulated", story: { brand: AIRLINE.name }, tools: [{ id: "issue_refund", scope: "refund:write" }], standingTtlS: 2592000, jitTtlS: 300 };
// This is the actual realPingOne result's redacted shape, not invented UI-only fields.
const MINT = {
  source: "real", kind: "standing", reused: false, ttlS: 2592000,
  tokenSha: "sha256 test-hash-only (hash only)", tokenBody: null,
  claims: { expires_in: 2592000, scope: "agent:invoke:identity", token_type: "Bearer" },
};

vi.mock("../lib/api.js", () => ({
  getCatalog: vi.fn(async () => CATALOG), getInfo: vi.fn(async () => INFO), getTalkTrack: vi.fn(async () => ({ talkTrack: [] })),
  requestModeSwitch: vi.fn(async () => INFO), resetServer: vi.fn(async () => ({ ok: true })),
  mint: vi.fn(async () => MINT), attack: vi.fn(async () => ({ source: "real", kind: "jit", accepted: false, captureAgeS: 0, why: "simulated: revoked" })),
  revokeTool: vi.fn(async () => ({ note: "simulated revocation" })), decodeToken: vi.fn(),
}));

const submit = async (text) => {
  const user = userEvent.setup();
  await user.type(screen.getByTestId("composer-input"), text);
  await user.click(screen.getByTestId("composer-send"));
};

// Capture the lab adapter's callback without changing its implementation. The shared composer
// correctly rejects a second submission while busy; one test drives the adapter's generation seam.
const adapter = vi.hoisted(() => ({ enabled: false, say: null }));
vi.mock("../agent-run/AgentColumn.jsx", async () => {
  const actual = (await vi.importActual("../agent-run/AgentColumn.jsx")).default;
  const { createElement } = await import("react");
  return { default: (props) => {
    if (adapter.enabled) adapter.say = props.composer.onSubmit;
    return createElement(actual, props);
  } };
});

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = "#agent";
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ shelfUrl: null })));
});

describe("Real standing mint in the standard Agent + Evidence UI (all upstreams stubbed)", () => {
  it("shows the REAL notice and only the real standing issuer hop as Real in every view", async () => {
    render(<App />);
    expect(await screen.findByTestId("mode-real")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("mode-notice")).toHaveTextContent("replay is simulated");
    await submit("Mint the standing credential");
    await screen.findByText(/The issuer returned a standing credential/, { selector: '[data-testid="turn-answer-text"]' });
    expect(mint).toHaveBeenCalledWith("standing", "issue_refund");
    expect(attack).not.toHaveBeenCalled();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    // Sequence selects its last hop automatically and shows its detail inline (no special
    // full-screen Details control); each view then keeps that selection.
    expect(screen.getByTestId("step-detail")).toHaveTextContent(MINT.tokenSha);
    fireEvent.click(screen.getByRole("button", { name: "Run record" }));
    expect(screen.getByTestId("run-record")).toHaveTextContent("Mixed: 1 of 2 steps real");
    expect(screen.getByTestId("run-record")).toHaveTextContent("Simulated");
    for (const name of ["Movie reel", "Topology", "Tokens", "Flow"]) {
      await userEvent.setup().click(screen.getByTestId(`evtab-${{ "Movie reel": "reel", Topology: "topology", Tokens: "tokens", Flow: "flow" }[name]}`));
      expect(screen.getByTestId("evpanel").textContent).toContain("The issuer mints the standing (30 days) credential");
      expect(screen.getByTestId("verdict-banner")).toHaveAttribute("data-verdict", "allow");
      expect(screen.getByTestId("verdict-banner")).toHaveTextContent("ALLOWED");
    }
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-pressed", "true");
  });

  it("an issuer hop is not mislabelled real when only the mock replay is shown", () => {
    const replay = hopsForReplay([{ source: "real", kind: "standing", accepted: true, captureAgeS: 3600 }], "replay");
    expect(replay.map((h) => h.mock)).toEqual([true, true]);
    expect(JSON.stringify(replay)).not.toContain('"source":"real"');
    expect(hopsForRun(null, [{ source: "real", kind: "jit", accepted: false }], "replay").map((h) => h.mock)).toEqual([true, true]);
  });

  it("passes through only the server hash, not a reconstructed JWT or secret", () => {
    const hops = hopsForMint({ ...MINT, ttlS: 3600, toolId: "issue_refund", said: "mint standing" });
    expect(hops[0].mock).toBe(true);
    expect(hops[1].source).toBe("real");
    expect(hops[1].title).toBe("The issuer mints the standing (3600s) credential");
    expect(hops[1].response.body.token).toBe(MINT.tokenSha);
    expect(JSON.stringify(hops)).not.toContain("eyJ");
    expect(tokensOf(hops).filter((t) => t.raw)).toHaveLength(0);
  });
});

describe("Each prompt owns its evidence", () => {
  it("a newer prompt drops the old mint and its late response, instead of resetting the counter", async () => {
    adapter.enabled = true;
    let resolveRefund;
    mint.mockResolvedValueOnce({ ...MINT, kind: "jit", ttlS: 300 })
      .mockImplementationOnce(() => new Promise((r) => { resolveRefund = r; }));
    render(<App />);
    await screen.findByTestId("composer-input");
    await submit("Show my trip");
    await screen.findByText(/The agent holds a JIT credential/, { selector: '[data-testid="turn-answer-text"]' });
    await submit("Refund my fare");
    await waitFor(() => expect(resolveRefund).toBeTypeOf("function"));
    // A synchronous second chip callback is the adapter's stale-generation prevention path;
    // the standard composer itself is correctly locked until this pending answer finishes.
    act(() => { adapter.say("Replay that credential an hour later"); });
    await screen.findByText(/One hour after capture/, { selector: '[data-testid="turn-answer-text"]' });
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("3 of 3 hops");
    await act(async () => { resolveRefund(MINT); });
    await waitFor(() => expect(screen.queryAllByTestId("turn-answer-text")).toHaveLength(2));
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("3 of 3 hops");
  });

  it("clarification never leaves the preceding run's evidence on a question", async () => {
    mint.mockResolvedValueOnce({ ...MINT, kind: "jit", ttlS: 300, claims: { scope: "itinerary:read" } });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("composer-input");
    await submit("Show my trip");
    await screen.findByText(/The agent holds a JIT credential/, { selector: '[data-testid="turn-answer-text"]' });
    await submit("What can you do with these two things?");
    await screen.findByText(/I can mint the agent's credential/, { selector: '[data-testid="turn-answer-text"]' });
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet");
    expect(screen.queryByTestId("verdict-banner")).toBeNull();
  });
});

describe("Start over has one contract with the lab server", () => {
  it("is usable as soon as the answer completes", async () => {
    render(<App />);
    await screen.findByTestId("composer-input");
    expect(screen.getByTestId("start-over")).toHaveAttribute("aria-disabled", "true");
    await submit("Show my trip");
    await screen.findByText(/The agent holds a JIT credential/, { selector: '[data-testid="turn-answer-text"]' });
    const button = screen.getByTestId("start-over");
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled", "true"), { timeout: 500 });
    expect(screen.getByTestId("start-over-announce")).not.toHaveTextContent(/lab did not give/);
    await userEvent.setup().click(button);
    await waitFor(() => expect(resetServer).toHaveBeenCalled());
  });

  it("clears the server first and never restores a late Real mint", async () => {
    let resolve;
    mint.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByTestId("composer-input");
    await user.type(input, "Mint the standing credential");
    await user.click(screen.getByTestId("composer-send"));
    await waitFor(() => expect(resolve).toBeTypeOf("function"));
    await user.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(resetServer).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId("turn")).toBeNull());
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet");
    resolve(MINT);
    await waitFor(() => expect(screen.getByTestId("start-over")).toHaveAttribute("aria-disabled", "true"));
    expect(screen.queryByTestId("turn")).toBeNull();
    expect(input).toHaveFocus();
  }, 15000);

  it("a failed server reset preserves the evidence and reports an honest failure", async () => {
    resetServer.mockRejectedValueOnce(new Error("stub reset failed"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("composer-input");
    await submit("Mint the standing credential");
    await screen.findByText(/The issuer returned a standing credential/, { selector: '[data-testid="turn-answer-text"]' });
    expect(screen.getByTestId("start-over")).not.toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByTestId("start-over"));
    expect(await screen.findByTestId("reset-error")).toHaveTextContent(/stub reset failed/);
    expect(screen.getAllByTestId("reset-error")).toHaveLength(1);
    expect(screen.getAllByRole("alert").filter((node) => node.textContent.includes("stub reset failed"))).toHaveLength(1);
    expect(screen.getByText("Reset failed on the server: stub reset failed. The conversation and lab state were not reset.", { selector: '[aria-live="polite"]' })).toHaveClass("sr-only");
    expect(screen.getByText(/The issuer returned a standing credential/, { selector: '[data-testid="turn-answer-text"]' })).toBeInTheDocument();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    expect(screen.getByTestId("verdict-announce")).not.toHaveTextContent("Reset: the conversation");
    consoleError.mockRestore();
  }, 15000);
});
