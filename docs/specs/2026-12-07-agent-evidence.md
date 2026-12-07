# Agent + Evidence refresh spec: jit-lab-LAB

**Status:** implemented, isolated-Mock/stubbed-Real verified and independently reviewed; PR pending  **Owner:** curtismu7  **Tier:** 2  **Canonical kit:** AI-DEMO-Standalone `d268374e69db5a63edbcd593bf29b73760a81e4f`

## Goal
Bring the existing JIT passenger chat to the approved Agent + Evidence standard without changing its mint, replay or revocation engine, and without replacing its Broker controls. The landing view gains all five shared evidence views, the Run record, movable/resizable agent, functional Start over, page-scroll chord and standard shell.

## Acceptance criteria
1. `Agent` remains the landing tab; typed/chip/picker text still reaches the existing engine, with unchanged Mint/Attack behavior and truthful returned values.
2. Evidence shows Sequence, Movie reel, Topology, Tokens and Flow in that order; Sequence opens first and Run record is off until selected. The agent has resize/float/pop-out controls.
3. Required shared folders, stylesheet, JsonPane and pins match canonical `d268374e` byte for byte. No lab styling overrides shared Agent/Evidence components. `elkjs` is exactly 0.12.2 and has an EPL-2.0 notice. Consumer Story and its tests are vendored for reuse but are not wired into JIT in this pass.
4. Current repository tests and the standards/pin/UI-pattern/CSS scans pass. UI tests initially fail on the five-view and page-scroll contracts before implementation, then pass.
5. A locally served Mock browser check exercises all five views, agent resize, shared shell controls, Sequence at 1600 and 1100, desktop/mobile light/dark, no horizontal overflow, no meaningful-step clipping, no external requests or unexpected page errors. Screenshots are inspected.
6. The ready PR includes exact verification counts/evidence and receives independent review of its actual diff before opening. It remains unmerged without owner authorization.
8. The shared `Start over` control waits for `/api/reset`: success clears server and UI state; failure leaves the run visible and announces that no reset occurred.
9. The default shell exposes one VerifyMark and one return link; Broker remains the original full control screen.

## Unhappy paths
- Catalog/server failure retains the existing honest error/loading UI; no credential result is invented.
- Unknown or ambiguous prompt sends no engine request.
- Reset/server failure is announced and not misreported as a successful reset.
- With no browser available, do not claim visual acceptance; report the missing criterion and leave the work unfinished.
- No credential-bearing demos or raw token values appear in docs, tests or screenshots.

## Out of scope
Live Real calls or credentials; tenant objects; shell/deploy/container work; Broker behavior changes; lab-specific Sequence/Reel styling; Story wiring; merges or meta pins; fixing unrelated pre-existing failures.

## Protected / must not break
Mock-only network boundaries; existing prompt engine routing and Broker tab; Mock/Real labeling; component redaction; vendored files remain canonical; AI-Control and other labs untouched.

## Verification plan
Local Node 26 fallback because air-test exits 3 (Air unreachable). Run repository tests, build, doctor, mutation-check, host/pin/UI/CSS checks and the two canonical standards scripts. Chromium via Playwright against an isolated local Mock server with all external requests blocked. Owner performs any Real check; this lab has no new door requirement. Owner authorizes merge separately.

## Verification result (2026-12-07)

- Node 26.8.2: `1,162/1,162` pass (216 Node plus 946 DOM tests in 43 Vitest files, no skips/todos); doctor `14/14` pass with no default `real-mint`; mutation, build and content-pack pass.
- Canonical recursive audit: every compared kit file equals detached `d268374e`; all recognized pin checks pass. No lab override or vendor-only edit was used for wiring or hygiene findings.
- Playwright against the owned isolated Mock server: 14 named checks pass (six widths measured within one check), plus four placement/step checks covering Show each step, keyboard/drag resize, pop-out/Put back and narrow-layout controls; 29 screenshots inspected, no live issuer request and no unexpected console error. The expected console resource error is only the deliberately intercepted reset 503. Fresh screenshots and POST capture live outside the repo in `jit-browser-evidence/`.
- `check-agent-standard.mjs --enforce` pass; `check-ui-patterns` advisory retained Broker `T5, S1, U1`; `check-shelf-link` static SKIP because it does not recognize ShellBar -> TopMenu, with live Shelf/route browser PASS. Canonical CSS findings and the stale root Motion scanner are recorded in `docs/FINAL-UI-CONVERSION.md` rather than editing vendored code or changing pins.
- Story and ConsumerViews remain packaged but deliberately unwired; the canonical Story fixture suite passes `5/5` separately. Stale-turn protection is covered at the adapter's `say` seam, separate from Start-over invalidation.
- Exact-diff independent review is done. It found PingOne-only Real enablement and a fixed “30 days” Real title; new failing-first regressions cover PF-only availability/no issuer fallback and a `3600s` Real TTL. The reviewer’s final verdict is **Ready — yes**, with no new concrete P0/P1 findings. The PR itself remains pending at this update; owner-only Real and deployment checks are explicitly not claimed.
