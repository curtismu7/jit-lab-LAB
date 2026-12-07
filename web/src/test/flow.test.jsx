import { test, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import App, { MODE_LINES } from "../App.jsx";
import { mint, attack, revokeTool, requestModeSwitch, getInfo } from "../lib/api.js";
import { AIRLINE } from "../../../server/src/brand/airlineBrand.js";

vi.mock("../lib/api.js", () => ({
  getTalkTrack: vi.fn(async () => ({ talkTrack: [] })),
  requestModeSwitch: vi.fn(async (source) => ({ source, realAvailable: false, realReason: "Set PINGONE_ENVIRONMENT_ID in ~/Development/.env", banner: "B" })),
  getCatalog: vi.fn(async () => ({
    banner: "B", source: "mock",
    story: { vertical: "airlines", brand: AIRLINE.name, captureStory: "Emma Hartley asks the agent to look up her upcoming trip (get_itinerary).", toolNotes: { get_itinerary: "read the booked trip" } },
    tools: [{ id: "get_itinerary", scope: "itinerary:read" }, { id: "issue_refund", scope: "refund:write" }],
    standingTtlS: 2592000, jitTtlS: 300,
  })),
  getInfo: vi.fn(async () => ({ source: "mock", realAvailable: false, realReason: "Set PINGONE_ENVIRONMENT_ID", banner: "B" })),
  resetServer: vi.fn(async () => ({ ok: true })),
  mint: vi.fn(), attack: vi.fn(), revokeTool: vi.fn(async () => ({ ok: true })), decodeToken: vi.fn(),
}));

test("mint standing then jit: both cards render with their TTLs", async () => {
  mint.mockImplementation(async (kind) => kind === "standing"
    ? { kind, token: "tok", claims: { scope: "itinerary:read refund:write" }, ttlS: 2592000, reused: false }
    : { kind, token: "tok2", claims: { scope: "itinerary:read", tool: "get_itinerary" }, ttlS: 300 });
  const user = userEvent.setup();
  window.location.hash = "#broker";
  render(<App />);
  await screen.findByTestId("mode-badge");
  await user.click(screen.getByTestId("mint-standing"));
  await waitFor(() => expect(screen.getByTestId("standing-card")).toBeTruthy());
  await user.click(screen.getByTestId("mint-jit"));
  await waitFor(() => expect(screen.getByTestId("jit-card")).toBeTruthy());
  expect(screen.getByTestId("standing-card")).toHaveTextContent(/30 days/);
  expect(screen.getByTestId("jit-card")).toHaveTextContent(/TTL 300s/);
});

test("the attack table shows standing accepted and jit refused at capture + 1 h", async () => {
  attack.mockImplementation(async (kind) => kind === "standing"
    ? { kind, tool: "get_itinerary", captureAgeS: 3600, accepted: true, why: "still valid: 30 days remain." }
    : { kind, tool: "get_itinerary", captureAgeS: 3600, accepted: false, why: "dead: the 300 s TTL expired 55 min before the replay." });
  const user = userEvent.setup();
  window.location.hash = "#broker";
  render(<App />);
  await screen.findByTestId("mode-badge");
  await user.click(screen.getByTestId("attack-standing"));
  await user.click(screen.getByTestId("attack-jit"));
  await waitFor(() => expect(screen.getByTestId("attack-table")).toBeTruthy());
  const rows = screen.getAllByTestId("attack-row");
  expect(rows.length).toBe(2);
  expect(rows[0]).toHaveTextContent("REFUSED");
  expect(rows[1]).toHaveTextContent("ACCEPTED");
});

test("rule 19: toggle present; Real disabled with the how-to when unconfigured", async () => {
  window.location.hash = "#broker";
  render(<App />);
  await screen.findByTestId("mode-badge");
  const real = screen.getByTestId("mode-real");
  expect(real).toHaveAttribute("aria-disabled", "true");
  expect(real.getAttribute("title")).toMatch(/PINGONE_ENVIRONMENT_ID/);
  expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
});

test("the Real-or-mock modal shows nothing while the mode is unknown, then says MOCK with the lab's own line, and the old banner is gone", async () => {
  window.location.hash = "#broker";
  render(<App />);
  expect(screen.queryByTestId("mode-modal")).toBeNull(); // the catalog and info are still loading: no guessed MOCK
  await screen.findByTestId("mode-badge");
  const modal = await screen.findByTestId("mode-modal");
  expect(modal).toHaveAttribute("data-mode", "mock");
  expect(modal).toHaveTextContent(/MOCK/);
  expect(modal).toHaveTextContent(MODE_LINES.mock);
  expect(modal).toHaveTextContent(/SIMULATED: in-process mock issuer and mock API/);
  expect(screen.queryByTestId("banner")).toBeNull();
  expect(document.querySelector(".banner")).toBeNull();
});

test("the default page shows the shared airline story and no other brand", async () => {
  window.location.hash = "#broker";
  render(<App />);
  const card = await screen.findByTestId("story-card");
  expect(card).toHaveTextContent(AIRLINE.name);
  expect(card).toHaveTextContent(/Emma Hartley asks the agent to look up her upcoming trip/);
  expect(card).toHaveTextContent("get_itinerary: read the booked trip");
  expect(document.body.textContent).not.toMatch(/Fabrikam|Alex Person|Meridian|Northwind|Contoso|Harbor|Vellum|Bank\b/);
});

test("Got it closes the modal for the session, and it stays closed after a remount", async () => {
  window.location.hash = "#broker";
  render(<App />);
  fireEvent.click(await screen.findByTestId("mode-modal-ok"));
  expect(screen.queryByTestId("mode-modal")).toBeNull();
  cleanup();
  window.location.hash = "#broker";
  render(<App />);
  await screen.findByTestId("mode-badge");
  expect(screen.queryByTestId("mode-modal")).toBeNull();
});

test("a failed /api/info leaves the modal closed", async () => {
  getInfo.mockRejectedValueOnce(new Error("down"));
  window.location.hash = "#broker";
  render(<App />);
  await screen.findByRole("alert");
  expect(screen.queryByTestId("mode-modal")).toBeNull();
});

test("a lab in Real shows nothing until /api/info answers, then REAL, and the REAL line says what stays mock", async () => {
  let release; const held = new Promise((r) => { release = r; });
  getInfo.mockImplementationOnce(() => held);
  window.location.hash = "#broker";
  render(<App />);
  expect(screen.queryByTestId("mode-modal")).toBeNull();
  release({ source: "real", realAvailable: true, realReason: null, banner: "B" });
  await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real"));
  const modal = screen.getByTestId("mode-modal");
  expect(modal).toHaveTextContent(/REAL/);
  expect(modal).toHaveTextContent(MODE_LINES.real);
  expect(modal).toHaveTextContent(/sha256\/8 hash/);
  expect(modal).toHaveTextContent(/network guard/);
  expect(modal).toHaveTextContent(/the JIT credential stay mock/);
});

