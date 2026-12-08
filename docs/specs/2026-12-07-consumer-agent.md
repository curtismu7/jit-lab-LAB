# Consumer-first agent spec: jit-lab-LAB

**Status:** agreed  **Owner:** curtismu7  **Tier:** 2

## Goal
JIT opens on its PingAir site with Emma Hartley's assistant in a corner panel. Expand gives the same chat full-page; Show details gives the existing Agent + Evidence and Broker tabs on the same conversation. Current shared kits supply the view, resume, Story and recorded-run surfaces; the mint/replay/revocation engine and its controls do not change.

## Acceptance criteria (each one a runnable check)
1. `ConsumerViews` owns site, full chat and details with one ShellBar, one AgentColumn and the same turns/hops. Switching or reloading in Mock makes no new turn; Real reload makes no run request. Start over clears the stored chat and controls do not reset.
2. `web/src/site.js` is data only. Site/nav/card prompts occur verbatim in the existing prompt list; every prompt has its actual Mock outcome. Sequence remains first of the five evidence views, Run record remains opt-in, and Broker retains mint, replay, revocation and age controls.
3. Agent-run, top-menu, mode-modal, evidence, Story, recordings and shared stylesheet copies/pins match merged AI-DEMO-Standalone `68ed4b1b0095c5702969d45ab488b42fb12c416d` byte for byte; lab code supplies only data, supported props and handlers.
4. The Mock engine asks the recording loader first and falls back to generated runs. Real-only capture retains memory-only raw hops; Start over clears it. No committed Real recording is produced. Real PF behavior remains limited to standing-credential provenance and is tested with upstreams stubbed; no live request.
5. Auto Story uses `site.story` and the shared script/route; no hand-written story driver or CSS. Play for me never approves a Real hold; this lab has no hold prompt and must not manufacture one.
6. Existing tests plus new consumer, reload, recording, Story and Real regression tests pass; doctor, build, standards/pins/security gates pass. Browser proof covers site → full → details/return, all evidence views, both Broker credentials and replay, light/dark at 1600 and 375, Mock reload/reset, and Story at 1920×1080 and 1800×1169. Screenshots are inspected. (This repo has no `npm run e2e` script; Playwright scripts and artifacts stay outside the repo.)
7. The ready lab PR includes test counts and check output, live-Real instructions/limitations, an independent exact-diff review, and no merge, container, credential or meta-pin action. `Doors for the owner: none`; `Real: wired and stub-tested (n Real tests)`.

## Unhappy paths (each needs a check too)
- No stored chat or Start over: empty consumer view; no re-run; Broker still works.
- A held/working/refused stored turn or Real mode: no reload rebuild; no JWT-shaped run/hop/token/header is persisted.
- Unmatched text and a stale/failed response: no invented credential or completed run; stale turns do not overwrite newer state.
- Recording directory empty, malformed/stale files, Mock replay disabled, Mock/hosted capture: honest fallback/refusal, no raw data written to disk or logged.
- Broken or unknown Story override: report/test failure; no made-up steps or automatic Real hold approval.
- Small/tall/short windows: corner-panel close and header controls remain reachable; no horizontal overflow; page scrolling remains usable.

## Out of scope
Live PF/PingOne calls, Privilege/tenant objects, new credentials, a Real recording or AI-generated replies, Broker/engine behavior changes, hand-written Story, changes outside this lab, pin PRs, merges, or container/deployment/rebuild actions.

## Protected / must not break
`passenger-chat-agent`, PingAir/Emma Hartley, minted-token redaction and replay/expiry/revocation semantics, only configured Real host, the five standard evidence views and all existing lab tests, canonical shared files, and any existing published take.

## Verification plan
Write regressions before implementation. Air is unreachable (`air-test` exit 3), so use one isolated local Node 26 command at a time with empty HOME/STANDALONE_ENV. Confirm `/api/info` source Mock before browser actions; block external browser requests. Owner performs live Real separately; author does not merge or deploy.
