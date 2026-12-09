// Consumer removal preparation: today's Agent + Evidence page remains Details.
import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import App from "../App.jsx";
import { useAgentRun } from "../AgentRunTab.jsx";
import { getCatalog, getInfo, mint, resetServer } from "../lib/api.js";
import { saveChat, loadChat } from "../agent-run/chatResume.js";
import { vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  getCatalog: vi.fn(), getInfo: vi.fn(), getTalkTrack: vi.fn(async () => ({ talkTrack: [] })),
  requestModeSwitch: vi.fn(), resetServer: vi.fn(async () => ({ ok: true })),
  mint: vi.fn(), attack: vi.fn(), revokeTool: vi.fn(),
}));

beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear(); });
const catalog = { source: "mock", banner: "SIMULATED", story: { brand: "PingAir Airlines", person: "Emma Hartley" }, tools: [], standingTtlS: 2592000, jitTtlS: 300 };

describe("Details while ConsoleViews is unpublished", () => {
  beforeEach(() => {
    window.location.hash = "#agent";
    getCatalog.mockResolvedValue({ ...catalog, tools: [{ id: "issue_refund", scope: "refund:write" }] });
    getInfo.mockResolvedValue({ source: "mock", realAvailable: false, realReason: "not configured" });
  });

  const b64u = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const standing = { kind: "standing", toolId: "issue_refund", source: "mock", token: `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ iss: "mock-issuer", scope: "refund:write" })}.fixture`, ttlS: 2592000, claims: { iss: "mock-issuer", scope: "refund:write" } };

  it("renders Agent + Evidence and Broker, without consumer wiring, a site or Auto Story", async () => {
    render(<App />);
    expect(await screen.findByTestId("agent-column")).toBeInTheDocument();
    expect(screen.getByTestId("evidence-column")).toBeInTheDocument();
    expect(screen.getByTestId("nav-broker")).toBeInTheDocument();
    expect(screen.queryByTestId("site")).toBeNull();
    expect(screen.queryByTestId("story-toggle-story")).toBeNull();
    expect(screen.queryByTestId("extra-view-switch")).toBeNull();
  });

  it("keeps the exact run across Agent → Broker → Agent without another mint", async () => {
    mint.mockResolvedValue(standing);
    render(<App />);
    expect(await screen.findByTestId("agent-column")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "standing" } });
    expect(await screen.findByTestId("turn-answer-text")).toHaveTextContent("standing credential");
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    const mountedAnswer = screen.getByTestId("turn-answer-text").textContent;

    fireEvent.click(screen.getByTestId("nav-broker"));
    expect(await screen.findByRole("region", { name: "Credential broker" })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("nav-agent"));
    await waitFor(() => expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page"));
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent(mountedAnswer); // same state; the layout remounted
    expect(await screen.findByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    await waitFor(() => expect(mint).toHaveBeenCalledTimes(1));
  });

  it("Reset from Broker clears the mounted conversation and never rebuilds it", async () => {
    mint.mockResolvedValue(standing);
    render(<App />);
    fireEvent.change(await screen.findByTestId("wtt-select"), { target: { value: "standing" } });
    expect(await screen.findByTestId("turn-answer-text")).toHaveTextContent("standing credential");
    expect(mint).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("nav-broker"));
    fireEvent.click(await screen.findByTestId("reset"));
    await waitFor(() => expect(resetServer).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId("nav-agent"));
    await waitFor(() => expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page"));
    expect(await screen.findByTestId("evidence-count")).toHaveTextContent("nothing run yet");
    await screen.findByTestId("agent-column");
    await waitFor(() => expect(screen.queryByTestId("turn")).toBeNull());
    await waitFor(() => expect(loadChat("/jit-lab/")).toEqual([]));
    await waitFor(() => expect(mint).toHaveBeenCalledTimes(1));
  });

  it("prepares a stubbed Real standing run's exact hops, claims and redacted hash for Console", async () => {
    mint.mockResolvedValue({ kind: "standing", toolId: "issue_refund", source: "real", tokenSha: "sha256 deadbeef (hash only)", tokenBody: null, ttlS: 2592000, claims: { iss: "stubbed-issuer.example", scope: "agent:invoke:identity" } });
    const { result } = renderHook(() => useAgentRun({ catalog: { ...catalog, source: "real" }, mode: "real", modeKnown: true }));
    await act(async () => { await result.current.say("Mint the standing credential"); });
    expect(mint).toHaveBeenCalledWith("standing", "issue_refund");
    expect(result.current.consoleData.trace).toEqual(result.current.run.hops);
    expect(result.current.consoleData.trace[1]).toMatchObject({ source: "real", response: { body: { token: "sha256 deadbeef (hash only)" } } });
    expect(result.current.consoleData.tokens).toEqual([]);
    expect(result.current.consoleData.tokenEvidence).toEqual([{ hop: 2, source: "real", raw: null, display: "sha256 deadbeef (hash only)", claims: { iss: "stubbed-issuer.example", scope: "agent:invoke:identity" } }]);
    expect(result.current.run.hops.some((hop) => hop.tokenBody || hop.tokenSha)).toBe(false);
  });

  it("retains the mode-known boundary: an info failure reports the error and re-runs nothing", async () => {
    getCatalog.mockResolvedValue(catalog);
    getInfo.mockRejectedValue(new Error("info unavailable"));
    saveChat("/jit-lab/", [{ id: 4, you: "Show my trip", ucId: "trip", text: "Previously shown.", status: "done" }]);
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("info unavailable");
    expect(screen.queryByTestId("agent-column")).toBeNull();
    expect(mint).not.toHaveBeenCalled();
  });
});
