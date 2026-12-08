import React, { useCallback, useEffect, useState } from "react";
import fs from "node:fs";
import { applyFontSize } from "./top-menu/TopMenu.jsx";
import { getCatalog, getInfo, requestModeSwitch, resetServer, getTalkTrack } from "./lib/api.js";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import HelpDialog from "./help-dialog/HelpDialog.jsx";
import { HELP_SECTIONS } from "./helpContent";
import VerifyMark from "./components/VerifyMark.jsx";
import ReturnLink from "./return-link/ReturnLink.jsx";
import { returnLinkFor } from "./return-link/returnTargets.js";
import BrokerTab from "./tabs/BrokerTab.jsx";
import { useAgentRun, ServerResetBoundary } from "./AgentRunTab.jsx";
import { labKey } from "./agent-run/agentPlacement.js";
import ConsumerViews from "./agent-run/ConsumerViews.jsx";
import site, { PROMPTS } from "./site.js";
import ModeModal from "./mode-modal/ModeModal.jsx";
import { readView } from "./story/StoryToggle.jsx";

const TABS = [{ id: "agent", label: "Agent run" }, { id: "broker", label: "Credential broker" }];
const hashParts = () => {
  const h = window.location.hash.replace("#", "");
  return { tab: TABS.some((t) => t.id === h) ? h : "agent" };
};
const LAB_VERSION = (() => { try { return JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version || null; } catch { return null; } })();
export const MODE_LINES = {
  mock: "SIMULATED: in-process mock issuer and mock API. Every token is mock and labelled. No tenant, no outbound network.",
  real: "Real mints the standing credential from the shared local PingFederate only, showing its claims and a sha256/8 hash. A PingOne tenant configured alone is blocked by the lab's network guard. The replay attack and the JIT credential stay mock.",
};
const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } };
const typing = (t) => !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export default function App() {
  const [catalog, setCatalog] = useState(null);
  const [info, setInfo] = useState(null);
  const [storyView, setStoryView] = useState(() => readView("/jit-lab/"));
  const [loadError, setLoadError] = useState(null);
  const [theme, setTheme] = useState(() => (["light", "dark"].includes(read("jitl.theme", "")) ? read("jitl.theme", "") : "system"));
  const [present, setPresent] = useState(() => read("jitl.present", "0") === "1");
  const [talkOpen, setTalkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [talk, setTalk] = useState([]);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [announce, setAnnounce] = useState("");
  const [tab, setTab] = useState(() => hashParts().tab);
  const [resetKey, setResetKey] = useState(0);
  const [resetError, setResetError] = useState(null);
  useEffect(() => {
    const onStory = (e) => setStoryView(e.detail?.on ? "story" : "demo");
    window.addEventListener("story:view", onStory);
    return () => window.removeEventListener("story:view", onStory);
  }, []);
  const [returnTo] = useState(() => { try { return returnLinkFor("jit-lab"); } catch { return null; } });
  const reset = useCallback(async () => {
    setResetError(null);
    try {
      await resetServer();
      setHistory([]); setResetKey((k) => k + 1);
      setAnnounce("Reset: the conversation and the lab's state are cleared.");
      return true;
    } catch (e) {
      const message = `Reset failed on the server: ${e.message}. The conversation and lab state were not reset.`;
      setResetError(message); setAnnounce(message);
      return false;
    }
  }, []);
  useEffect(() => { getTalkTrack().then((t) => setTalk(t.talkTrack ?? [])).catch(() => {}); }, []);
  useEffect(() => {
    const onHash = () => setTab(hashParts().tab);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const loadAll = useCallback(async () => {
    const [c, i] = await Promise.all([getCatalog(), getInfo()]);
    // Mode and its known flag update together: resume and Story never guess from the bar's Mock fallback.
    setCatalog(c); setInfo(i);
  }, []);
  useEffect(() => { loadAll().catch((e) => { setLoadError(e.message); setInfo(null); }); }, [loadAll]);
  useEffect(() => { if (theme === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { if (present) document.documentElement.dataset.present = "1"; else delete document.documentElement.dataset.present; }, [present]);
  const [fontStep, setFontStep] = useState(() => { const f = read("jitl.font", "M"); return ["S", "M", "L"].includes(f) ? f : "M"; });
  useEffect(() => { applyFontSize(fontStep); write("jitl.font", fontStep); }, [fontStep]);
  useEffect(() => {
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === "p" || e.key === "P") setPresent((v) => { write("jitl.present", v ? "0" : "1"); return !v; });
      else if (e.key === "Escape") setPresent((v) => { if (v) write("jitl.present", "0"); return false; });
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const onMode = useCallback(async (next) => {
    try {
      const r = await requestModeSwitch(next);
      setInfo(r);
      setAnnounce(r.message ?? `Mode: ${r.source}.`);
      const c = await getCatalog(); setCatalog(c);
    } catch (e) { setAnnounce(e.message); }
  }, []);
  const modal = <ModeModal key="mode-modal" mode={info ? (info.source === "real" ? "real" : "mock") : null} lines={MODE_LINES} storageKey="jit-mode" suppress={storyView === "story"} />;
  const ready = catalog && (info?.source === "mock" || info?.source === "real");
  const run = useAgentRun({ catalog: ready ? catalog : null, resetKey, onStartOver: reset, mode: info?.source ?? null, modeKnown: ready });
  if (loadError || !catalog || !ready) return <><a className="skip" href="#main">Skip to content</a><main className="page" id="main" tabIndex={-1}>{loadError ? <p className="alert" role="alert">Could not reach the lab server: {loadError}</p> : <p className="muted" role="status">Loading the credential broker...</p>}</main>{modal}</>;
  // An old direct Broker link keeps opening the full Broker, not just the consumer site.
  if (tab === "broker" && !new URLSearchParams(window.location.search).has("full")) {
    const url = new URL(window.location.href); url.searchParams.set("details", "1");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }
  const story = { runHops: () => run.run.hops, held: run.live.held, answerHold: () => {}, mode: info?.source ?? null, modeKnown: info?.source === "mock" || info?.source === "real", overrides: null };
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <ServerResetBoundary onStartOver={run.startOver}>
      <ConsumerViews
        labId="/jit-lab/" site={site} user={catalog.story?.person ?? "Emma Hartley"} prompts={PROMPTS}
        busy={run.working} onAsk={run.say} agent={run.agent} layoutProps={run.layoutProps} story={story}
        shellBar={{
          brand: { mark: "JIT", name: "JIT Ephemeral Credentials LAB" }, nav: { items: TABS, current: tab },
          mode: { value: info?.source === "real" ? "real" : "mock", onChange: onMode, realAvailable: info ? info.realAvailable === true : null, realHint: info?.realReason || undefined },
          theme: { value: theme, onChange: (t) => { setTheme(t); write("jitl.theme", t); } }, fontSize: { value: fontStep, onChange: setFontStep },
          present: { active: present, onToggle: () => setPresent((v) => { write("jitl.present", v ? "0" : "1"); return !v; }), label: "Present (P)" },
          talkTrack: { active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }, help: { onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" },
          version: LAB_VERSION, onReset: reset, returnTo: returnTo ? { href: returnTo.href, label: returnTo.label } : undefined, shelf: true,
        }}
        overlays={<>{modal}<div aria-live="polite" className="sr-only">{announce}</div><TalkTrackDialog isOpen={talkOpen} onClose={() => setTalkOpen(false)} talk={talk} /><HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/jit-lab-LAB#readme" /></>}
        details={(slot) => <>
          <main className="page" id="main" tabIndex={-1}>
            <h1 className="sr-only">JIT Ephemeral Credentials LAB</h1>
            {resetError && <p className="alert" role="alert" data-testid="reset-error">{resetError}</p>}
            {!returnTo && <ReturnLink app="jit-lab" />}
            <div className="page-status"><VerifyMark id="jit-lab" /><span data-testid="mode-badge">{info?.source === "real" ? "Real: the standing credential comes from the configured issuer" : "Mock: in-process mock issuer, no tenant contacted"}</span><p className="muted small" data-testid="mode-notice">{catalog.banner}</p></div>
            {tab === "broker" ? <BrokerTab catalog={catalog} history={history} setHistory={setHistory} busy={busy} setBusy={setBusy} error={error} setError={setError} onNotify={setAnnounce} source={info?.source} /> : slot}
          </main>
          <footer><p className="muted small">A captured credential is the question: how long does it stay useful? Standing: days. JIT: minutes. The tools table shows who is holding what right now.</p></footer>
        </>}
      />
      </ServerResetBoundary>
    </>
  );
}
