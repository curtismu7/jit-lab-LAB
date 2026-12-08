// Retained from the old consumer suite: these follow-ups cover shared chatResume, not a consumer view.
// The vendored consumer suite is restored byte-for-byte; lab-owned coverage belongs outside the pin.
import { render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import useChatResume from "../agent-run/useChatResume";
import { labKey } from "../agent-run/agentPlacement";
import { loadChat, saveChat } from "../agent-run/chatResume";

const LAB = "/test-lab/";
const JWT = ["eyJhbGciOiJSUzI1NiJ9", "eyJzdWIiOiJhbGV4In0", "c2lnbmF0dXJl"].join(".");
function ResumeLab({ mode, modeKnown = mode != null, rebuild }) {
  const [turns, setTurns] = useState([]);
  useChatResume({ labId: LAB, turns, setTurns, mode, modeKnown, rebuild });
  return null;
}
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
describe("retained chat-resume review follow-ups", () => {
  test("two holds and one hitl-receipt: one hold remains, so the turn is not rebuilt", () => {
    saveChat(LAB, [{ id: 1, you: "pay both bills", ucId: "UC3", text: "One approved.", outcome: "PERMIT", steps: [{ n: 1, kind: "tool-held", verdict: "held" }, { n: 2, kind: "tool-call", verdict: "held" }, { n: 3, kind: "hitl-receipt", verdict: "ok" }] }]);
    expect(loadChat(LAB)[0]).toMatchObject({ ucId: "UC3", interrupted: true });
    expect(loadChat(LAB)[0].answeredHold).toBeUndefined();
    const rebuild = vi.fn();
    render(<ResumeLab mode="mock" rebuild={rebuild} />);
    expect(rebuild).not.toHaveBeenCalled();
  });
  test("an ERROR outcome or a final error step is interrupted and not re-run", () => {
    for (const t of [{ id: 1, you: "pay the bill", ucId: "UC3", status: "done", outcome: "ERROR", text: "Failed." }, { id: 1, you: "pay the bill", ucId: "UC3", text: "Failed.", steps: [{ n: 1, kind: "gateway-check", verdict: "ok" }, { n: 2, kind: "tool-call", verdict: "error" }] }]) {
      saveChat(LAB, [t]);
      expect(loadChat(LAB)[0]).toMatchObject({ ucId: "UC3", status: "done", interrupted: true });
      const rebuild = vi.fn();
      const { unmount } = render(<ResumeLab mode="mock" rebuild={rebuild} />);
      expect(rebuild).not.toHaveBeenCalled();
      unmount(); sessionStorage.clear();
    }
  });
  test("a JWT that straddles the length cap leaves no header or payload fragment in storage", () => {
    const head = JWT.split(".")[0];
    const keep = `${head}.eyJ`;
    saveChat(LAB, [{ id: 1, you: `${"a".repeat(400 - keep.length)}${JWT}`, ucId: "UC3", text: `${"b".repeat(1200 - keep.length)}${JWT}` }]);
    const raw = sessionStorage.getItem(labKey("chat", LAB));
    expect(raw).not.toContain(head);
    expect(raw).not.toMatch(/eyJ/);
    expect(loadChat(LAB)[0].said.length).toBeLessThanOrEqual(400);
    expect(loadChat(LAB)[0].text.length).toBeLessThanOrEqual(1200);
  });
  test("a pending hitl-receipt answers no tool hold and is not rebuilt", () => {
    for (const steps of [[{ n: 1, kind: "tool-held", verdict: "held" }, { n: 2, kind: "hitl-receipt", verdict: "held" }], [{ n: 1, kind: "user-request", verdict: "ok" }, { n: 2, kind: "gateway-check", verdict: "ok" }, { n: 3, kind: "hitl-receipt", verdict: "held" }]]) {
      saveChat(LAB, [{ id: 1, you: "refund it", ucId: "UC3", text: "Waiting for the reviewer.", steps }]);
      expect(loadChat(LAB)[0]).toMatchObject({ ucId: "UC3", interrupted: true });
      expect(loadChat(LAB)[0].answeredHold).toBeUndefined();
      const rebuild = vi.fn();
      const { unmount } = render(<ResumeLab mode="mock" rebuild={rebuild} />);
      expect(rebuild).not.toHaveBeenCalled();
      unmount(); sessionStorage.clear();
    }
  });
  test("an obligation without a receipt remains an open hold even when the outcome says PERMIT", () => {
    saveChat(LAB, [{ id: 1, you: "raise my limit", ucId: "UC22", text: "Done.", outcome: "PERMIT", steps: [{ n: 1, kind: "authorize-decision", verdict: "obligation" }, { n: 2, kind: "step-up", verdict: "obligation" }, { n: 3, kind: "tool-call", verdict: "ok" }] }]);
    expect(loadChat(LAB)[0]).toMatchObject({ ucId: "UC22", interrupted: true });
    const rebuild = vi.fn();
    render(<ResumeLab mode="mock" rebuild={rebuild} />);
    expect(rebuild).not.toHaveBeenCalled();
  });
  test("stopped outcome words match whole words only; retry words do not accidentally block rebuild", () => {
    for (const [outcome, stopped] of [["FAILOVER_OK", false], ["AWAITING_NOTHING", false], ["NO_ERRORS", false], ["FAILSAFE_PERMIT", false], ["PERMIT_FALLBACK", false], ["FAIL", true], ["FAILED", true], ["ERROR", true], ["HITL_REQUIRED", true], ["STEP_UP", true], ["PENDING_APPROVAL", true], ["WAIT-STEP", true], ["HOLD", true]]) {
      saveChat(LAB, [{ id: 1, you: "pay the bill", ucId: "UC3", text: "reply", outcome }]);
      expect([outcome, !!loadChat(LAB)[0].interrupted]).toEqual([outcome, stopped]);
      sessionStorage.clear();
    }
  });
});
