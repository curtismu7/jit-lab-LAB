import React, { useCallback, useEffect, useState } from "react";
import fs from "node:fs";
import TopMenu, { applyFontSize } from "./top-menu/TopMenu.jsx";
import { getCatalog, getInfo, requestModeSwitch, resetServer, getTalkTrack } from "./lib/api.js";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import HelpDialog from "./help-dialog/HelpDialog.jsx";
import { HELP_SECTIONS } from "./helpContent";
import ShelfLink from "./components/ShelfLink.jsx";
import VerifyMark from "./components/VerifyMark.jsx";
// Opened from Customer Agent LAB (UC17 routes here): strip + header Back only. Nothing is preselected.
import ReturnLink from "./return-link/ReturnLink.jsx";
import BrokerTab from "./tabs/BrokerTab.jsx";
import AgentRunTab from "./AgentRunTab.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";

// Tabs: "Agent run" is first and the default (standard criterion 21, chat-driver sweep); the
// lab's broker keeps its tab, unchanged. Old hashes still open what they opened.
const TABS = [
  { id: "agent", label: "Agent run" },
  { id: "broker", label: "Credential broker" },
];
const hashParts = () => {
  const h = window.location.hash.replace("#", "");
  return { tab: TABS.some((t) => t.id === h) ? h : "agent" };
};

const LAB_VERSION = (() => { try { return JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version || null; } catch { return null; } })();

// Real-or-mock modal lines. Real is limited: only the standing-pattern credential from the shared local PingFederate is real (the attack and the replay run on the mock engine). netguard's allowedHosts() adds only that PF host, so the PingOne tenant path is blocked (verified: realStanding() throws 'network blocked: auth.pingone.com').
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
  const [loadError, setLoadError] = useState(null);
  const [theme, setTheme] = useState(() => (["light", "dark"].includes(read("jitl.theme", "")) ? read("jitl.theme", "") : "system"));
  const [present, setPresent] = useState(() => read("jitl.present", "0") === "1");
  const [talkOpen, setTalkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [talk, setTalk] = useState([]);
  useEffect(() => { getTalkTrack().then((t) => setTalk(t.talkTrack ?? [])).catch(() => {}); }, []);
  const [fontStep, setFontStep] = useState(() => { const f = read("jitl.font", "M"); return ["S", "M", "L"].includes(f) ? f : "M"; });
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [announce, setAnnounce] = useState("");
  const [tab, setTab] = useState(() => hashParts().tab);
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => {
    const onHash = () => setTab(hashParts().tab);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const loadAll = useCallback(async () => {
    const [c, i] = await Promise.all([getCatalog(), getInfo()]);
    setCatalog(c); setInfo(i);
  }, []);
  useEffect(() => { loadAll().catch((e) => setLoadError(e.message)); }, [loadAll]);
  useEffect(() => { if (theme === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { if (present) document.documentElement.dataset.present = "1"; else delete document.documentElement.dataset.present; }, [present]);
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
      const c = await getCatalog(); setCatalog(c); // reload all data after a switch (rule 19)
    } catch (e) { setAnnounce(e.message); }
  }, []);

  // Keyed and rendered in both returns, so the modal is not remounted when the loading page gives way to the loaded one.
  // mode={null} until /api/info has answered (and if it never does): nothing is shown rather than a guessed MOCK.
  const modal = <ModeModal key="mode-modal" mode={info ? (info.source === "real" ? "real" : "mock") : null} lines={MODE_LINES} storageKey="jit-mode" />;

  if (loadError || !catalog) {
    return (
      <>
        <a className="skip" href="#main">Skip to content</a>
        <main className="page" id="main" tabIndex={-1}>
          {loadError ? <p className="alert" role="alert">Could not reach the lab server: {loadError}</p> : <p className="muted" role="status">Loading the credential broker...</p>}
        </main>
        {modal}
      </>
    );
  }

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <ReturnLink app="jit-lab" />
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="shell-logo" aria-hidden="true">JIT</span>
          <h1>JIT Ephemeral Credentials LAB</h1>
          {info?.source === "real"
            ? <span className="shell-badge shell-badge--real" data-testid="mode-badge">Real<span className="sr-only">: the standing credential comes from the configured issuer</span></span>
            : <span className="shell-badge" data-testid="mode-badge">Mock<span className="sr-only">: in-process mock issuer, no tenant contacted</span></span>}
        </span>
        <nav className="shell-nav" aria-label="Views">
          {TABS.map((t) => <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}>{t.label}</a>)}
        </nav>
        <TopMenu
          mode={{ value: info?.source === "real" ? "real" : "mock", onChange: onMode, realAvailable: info ? info.realAvailable === true : null, realHint: info?.realReason || undefined }}
          theme={{ value: theme, onChange: (t) => { setTheme(t); try { localStorage.setItem("jitl.theme", t); } catch { /* not remembered */ } } }}
          fontSize={{ value: fontStep, onChange: setFontStep }}
          present={{ active: present, onToggle: () => setPresent((v) => { write("jitl.present", v ? "0" : "1"); return !v; }), label: "Present (P)" }}
          talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
          help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
          version={LAB_VERSION}
          onReset={async () => { await resetServer(); setHistory([]); setResetKey((k) => k + 1); setAnnounce("Reset: the conversation and the lab's state are cleared."); }}
        >
          <ShelfLink />
          <VerifyMark id="jit-lab" />
          <ReturnLink app="jit-lab" variant="header" />
        </TopMenu>
      </header>
      <main className="page" id="main" tabIndex={-1}>
        {tab === "broker" ? (
          <BrokerTab
            catalog={catalog} history={history} setHistory={setHistory}
            busy={busy} setBusy={setBusy} error={error} setError={setError}
            onNotify={setAnnounce} source={info?.source}
          />
        ) : (
          <AgentRunTab catalog={catalog} resetKey={resetKey} />
        )}
      </main>
      <footer><p className="muted small">A captured credential is the question: how long does it stay useful? Standing: days. JIT: minutes. The tools table shows who is holding what right now.</p></footer>
      <div aria-live="polite" className="visually-hidden">{announce}</div>
      {modal}
      <TalkTrackDialog isOpen={talkOpen} onClose={() => setTalkOpen(false)} talk={talk} />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/jit-lab-LAB#readme" />

    </>
  );
}
