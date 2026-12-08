// Lab wiring for criterion 29, not another test of the vendored components.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App.jsx";
import { mint, attack, getCatalog, getInfo, requestModeSwitch } from "../lib/api.js";
import { labKey } from "../agent-run/agentPlacement.js";
import { saveChat } from "../agent-run/chatResume.js";
import { AIRLINE } from "../../../server/src/brand/airlineBrand.js";

vi.mock("../lib/api.js", () => ({
  getCatalog: vi.fn(), getInfo: vi.fn(), getTalkTrack: vi.fn(async () => ({ talkTrack: [] })),
  requestModeSwitch: vi.fn(), resetServer: vi.fn(async () => ({ ok: true })),
  mint: vi.fn(), attack: vi.fn(), revokeTool: vi.fn(async () => ({ note: "revoked" })),
}));
const catalog = { source: "mock", banner: "SIMULATED", story: { brand: AIRLINE.name, person: "Emma Hartley" }, tools: [{ id: "get_itinerary", scope: "itinerary:read" }, { id: "issue_refund", scope: "refund:write" }], standingTtlS: 2592000, jitTtlS: 300 };
const INFO = { source: "mock", realAvailable: false, realReason: null, banner: "SIMULATED" };
const MINT = { kind: "jit", token: "mock.jwt.token", claims: { scope: "itinerary:read", tool: "get_itinerary" }, ttlS: 300 };

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem(labKey("story.view", "/jit-lab/"), "demo");
  getCatalog.mockResolvedValue(catalog); getInfo.mockResolvedValue(INFO);
  mint.mockResolvedValue(MINT);
  attack.mockImplementation(async (kind) => ({ kind, captureAgeS: 3600, accepted: kind === "standing", why: kind === "standing" ? "still valid" : "the 300 s TTL expired" }));
  window.history.replaceState(null, "", "/");
  vi.stubEnv("VITE_START_VIEW", "details");
  sessionStorage.clear();
});
const waitReady = () => screen.findByTestId("composer-input");

describe("JIT consumer wiring", () => {
  it("suppresses the mode explanation while Story owns the simulated-mode notice", async () => {
    render(<App />);
    await waitReady();
    fireEvent.click(screen.getByTestId("story-toggle-story"));
    expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("mode-modal")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByTestId("story-exit"));
    await waitFor(() => expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "false"));
  });

  it("opens on the PingAir site and carries one conversation through site, full and details", async () => {
    sessionStorage.removeItem(labKey("view", "/jit-lab/"));
    history.replaceState(null, "", "/");
    vi.stubEnv("VITE_START_VIEW", "site");
    render(<App />);
    await waitReady();
    expect(screen.getByTestId("site")).toBeInTheDocument();
    expect(screen.getByText("PingAir Airlines")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("site-ask-trip"));
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("itinerary:read"));
    expect(mint).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("site-expand"));
    expect(screen.getByTestId("agent-column").closest("[data-view=clean]")).not.toBeNull();
    fireEvent.click(screen.getByTestId("extra-view-switch"));
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    expect(screen.getAllByTestId("shell-bar")).toHaveLength(1);
    expect(mint).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("nav-broker"));
    expect(await screen.findByTestId("mint-standing")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("nav-agent"));
    expect(await screen.findByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    fireEvent.click(screen.getByTestId("extra-view-switch"));
    expect(screen.getByTestId("agent-column").closest("[data-view=clean]")).not.toBeNull();
    fireEvent.click(screen.getByTestId("ca-back-to-site"));
    expect(screen.getByTestId("site-panel")).toContainElement(screen.getByTestId("agent-column"));
  });

  it("Mock restores text and rebuilds the last evidence run in place, without storing hops or tokens", async () => {
    const first = render(<App />);
    await waitReady();
    fireEvent.click(screen.getByRole("button", { name: "Show my trip" }));
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("itinerary:read"));
    const raw = sessionStorage.getItem(labKey("chat", "/jit-lab/"));
    expect(raw).toContain('"ucId":"trip"');
    expect(raw).not.toMatch(/"hops"|"steps"|mock\.jwt\.token/);
    mint.mockClear(); attack.mockClear();
    first.unmount();
    window.location.hash = "agent";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops"));
    expect(screen.getAllByTestId("turn")).toHaveLength(1);
    expect(mint).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("itinerary:read");
  });

  it("Real restores shown history without minting, attacking or revoking again", async () => {
    getInfo.mockResolvedValue({ ...INFO, source: "real", realAvailable: true });
    saveChat("/jit-lab/", [{ id: 7, you: "Show my trip", text: "Shown only.", status: "done", ucId: "trip", outcome: "PERMIT" }]);
    expect(sessionStorage.getItem(labKey("chat", "/jit-lab/"))).toContain("Shown only.");
    render(<App />);
    await waitReady();
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("Shown only.");
    expect(mint).not.toHaveBeenCalled(); expect(attack).not.toHaveBeenCalled();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet");
  });

  it("shows the recording's evidence and never invents a credential or a reply from generated hops", async () => {
    window.history.replaceState(null, "", "/?details=1");
    mint.mockResolvedValue({ kind: "standing", source: "recorded", recordedAt: "2026-12-07", recorded: { hops: [
      { n: 1, kind: "agent-reply", from: "person", to: "agent", verdict: "ok", source: "recorded", recordedAt: "2026-12-07", mock: true, title: "Recorded request" },
      { n: 2, kind: "token-issuance", from: "agent", to: "issuer", verdict: "ok", source: "recorded", recordedAt: "2026-12-07", title: "Recorded mint", response: { body: { scope: "refund:write", ttlS: 2592000 } } },
    ] } });
    render(<App />);
    await waitReady();
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "mint-standing" } });
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("Recorded Real evidence"));
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("not a new credential");
    expect(screen.getByTestId("turn-answer-text")).not.toHaveTextContent("undefined");
    await waitFor(() => expect(screen.getByTestId("ca-agent-slot")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("evidence-column")).toBeInTheDocument());
    expect(await screen.findByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    const step = await screen.findByTestId("row-2");
    fireEvent.click(step);
    expect(await screen.findByTestId("step-recording-proof")).toBeInTheDocument();
    expect(screen.getAllByTestId("recording-badge").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("evtab-reel"));
    expect(screen.getByTestId("evpanel")).toHaveTextContent("Recorded mint");
  });

  it("a recorded standing mint is labelled as replayed evidence in Broker, not a fresh credential", async () => {
    window.history.replaceState(null, "", "/?details=1#broker");
    mint.mockResolvedValue({ kind: "standing", source: "recorded", ttlS: 2592000, recordedAt: "2026-12-07", recorded: { hops: [] } });
    render(<App />);
    await screen.findByTestId("mint-standing");
    fireEvent.click(screen.getByTestId("mint-standing"));
    await waitFor(() => expect(screen.getByTestId("recorded-standing-card")).toHaveTextContent("No new credential was minted"));
    expect(screen.getByTestId("recorded-standing-card")).not.toHaveTextContent("Agent run shows its hops");
    expect(screen.queryByTestId("standing-card")).toBeNull();
    expect(screen.queryByTestId("jit-card")).toBeNull();
    expect(screen.getByText("Replayed the recorded Real standing run (TTL 30 days).")).toBeInTheDocument();
  });

  it("Broker does not show a credential from a Real mint that finishes after switching to Mock", async () => {
    window.history.replaceState(null, "", "/?details=1#broker");
    getInfo.mockResolvedValue({ ...INFO, source: "real", realAvailable: true });
    requestModeSwitch.mockResolvedValue({ ...INFO, source: "mock", realAvailable: true });
    let resolve;
    mint.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    render(<App />);
    await screen.findByTestId("mint-standing");
    fireEvent.click(screen.getByTestId("mint-standing"));
    await waitFor(() => expect(resolve).toBeTypeOf("function"));
    fireEvent.click(screen.getByTestId("mode-mock"));
    await waitFor(() => expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true"));
    resolve({ source: "real", kind: "standing", ttlS: 2592000, claims: { scope: "agent:invoke:identity" }, tokenSha: "sha256 stub-only" });
    await waitFor(() => expect(screen.getByTestId("broker-error")).toHaveTextContent("Mode changed before this mint finished"));
    expect(screen.queryByTestId("standing-card")).toBeNull();
    expect(screen.queryByTestId("recorded-standing-card")).toBeNull();
  });

  it("Start over clears the stored conversation after the server confirms", async () => {
    const first = render(<App />);
    await waitReady();
    fireEvent.click(screen.getByRole("button", { name: "Show my trip" }));
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("itinerary:read"));
    fireEvent.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(sessionStorage.getItem(labKey("chat", "/jit-lab/"))).toBeNull());
    expect(screen.queryAllByTestId("turn")).toHaveLength(0);
  });
});
