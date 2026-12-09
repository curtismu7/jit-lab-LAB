# Console preparation: jit-lab-LAB

**Status:** preparation only, blocked on a merged first-viewport Console kit
**Owner:** curtismu7 · **Tier:** 2
**Contract:** AI-DEMO-Standalone `docs/specs/2026-12-08-console-then-details.md`, fetched at `a7c10780140d55ddd0223e454deb38cda9877584` (#1189 plus #1195/#1199), and the owner's 2026-12-09 first-viewport decision

## Goal

On the existing `feat/consumer-agent` draft PR, remove the unmerged consumer view wiring and prepare the lab's existing run for the shared `ConsoleViews`: its real hops, the same five categorized prompts, and trace/tokens derived from the same `agent-run/1` record as Details. Retain non-consumer fixes: reload/reset safety, environment-isolated Real capture/replay, Broker mode protection and scoped evidence styling.

Once a committed kit is named to this session, Console is the landing UI and **Show details** opens today's unchanged Agent + Evidence page. One mounted conversation/run survives Console → Details → Back without re-running it. The complete Broker tab remains available. Until then the current Agent + Evidence page remains the temporary landing view; no Console layout is hand-built.

## Acceptance criteria

1. With no published Console kit, App renders today's Agent + Evidence page and retains the complete Broker controls. It has no `ConsumerViews` or `site.js` wiring. No lab-owned Console JSX or CSS is created.
2. `promptGroups()` supplies exactly trip, refund, replay, standing and revoke, with the same strings and categories used by Agent's picker. Every item supplies the actual outcome and stops flag. A Console preset puts its text in the prompt box and submits at once; used presets stay highlighted. Typing still requires Send. The landed Console kit must expose or accept this behaviour; do not invent an API for an unnamed kit.
3. `consoleDataFor({ turns, hops })` keeps the supplied hops; its `runRecord` is produced by the shared `runToJson`, and its trace is exactly that record's hops. Tokens come from the shared `tokensOf`, never a second decoder; Console renders Active tokens through the vendored shared `agent-run/TokensView` (including its `RawToken`), never a lab viewer. Activity keeps separate Request and Response disclosures. The intro, one-line explanation, four steps and collapsed API guide belong to the shared Console. Its Activity and token panels must collapse and resize, with narrow-width stacking.
4. Mock carries a labelled raw fixture token; a supplied redacted Real standing mint keeps its source and hash-only display. An empty run has no rows and explicitly says it has no tokens. A denial remains in its own row.
5. Every new Real regression fails when the Real provenance branch is removed. Upstreams remain stubbed; there is no tenant, shared-PF or network request and no committed Real recording.
6. Preparation tests and the retained applicable suites, doctor, mutation checks, standards/pins/security checks and build run from an empty environment. Only preparation and the tested non-layout standard repairs are committed and normally pushed; the PR stays draft and unmerged.
7. Before Console wiring or visual acceptance, re-vendor the **later merged kit** carrying the 2026-12-09 first-viewport standard: actor boxes use the available width and remain readable; the diagram section is as short as possible; Chat's prompt and Send are entirely within the initial viewport before a run and after Reset; the lead sentence is immediately below the title and above the four steps. Verify actual actor/composer/Send geometry at 1600×1000 and 375×812 in light and dark, with zero initial page scroll, not only wrapper screenshots. The currently published kit at fetched `a7c107801` still documents 280/360px defaults and `.console-diagram__canvas { height: 320px }`, so it is not the selected first-viewport revision. Do not hand-edit a vendored copy.

## Review and CI repair followed preparation

The first exact-diff review found two P1 lifecycle defects and two P2 evidence defects; all four have failing-first regression coverage. A later CI standards run introduced enforcement against the retired AgentColumn `chips=` surface. This lab already supplies the all-prompts picker, so `AgentRunTab` passes only that picker and preserves all five prompt handlers. The checker is red before that non-layout migration and green after it; the new no-`chips=` source regression also fails on the retained pre-fix component.

## Unhappy paths

- ConsoleViews is now published by #1195 plus #1199, but its 2026-12-09 first-viewport correction is not merged. Agent + Evidence stays the temporary landing page until the revised kit lands; report `BLOCKED: kit, first-viewport ConsoleViews not merged` and do not invent or locally patch its sizing. A draft revision is not a selection or permission to vendor.
- The pinned AgentColumn imports the consumer context and the pin covers every Consumer/Story file and test: deleting pinned files requires a canonical non-consumer AgentRun kit. Retain those files byte-for-byte and report the blocker rather than editing their contents or pin locally.
- Empty, malformed or recorded runs: no synthetic hop, token, raw Real credential or answer.
- Real provenance stripped or raw-token display introduced: tests fail.
- Consumer removal must not drop Real/mode/reload/capture fixes or alter Broker expiry, replay or revocation behavior.
- Never set `overflow` or a fixed `max-height` on `.agentcol__dock` (#1143: it hides Jump to latest). Lab checks find neither; no vendored CSS edit is needed. Tall Console content scrolls inside its beat or panel.

## Out of scope

Console wiring and 29.1–29.9 browser proof, an unpublished kit API, edits to vendored files, a local Console substitute, live issuer configuration or calls, Privilege objects, deployment, review sign-off and merge.

## Verification plan

Write the data and Details regressions first and record their failure. Implement only the data adapter and consumer disconnection. Preserve the retained integration suite under its new name. With the Air unreachable, use one isolated local command at a time with empty `HOME` and `STANDALONE_ENV`; capture exact counts and blockers. Required completion-blocked screenshots are Details only, in light/dark at 1600 and 375; they do not constitute Console proof.
