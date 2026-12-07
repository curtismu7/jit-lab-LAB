# JIT Ephemeral Credentials LAB

Tier: Demo
Repo: https://github.com/curtismu7/jit-lab-LAB
Catalog: D112

A long-lived agent credential is a standing risk: a captured copy stays useful until it expires. This lab mints both patterns — a 30-day standing credential the agent holds and reuses, and a 300-second tool-bound just-in-time credential minted per call — then replays the captured credential at capture + minutes-to-hours. The standing one keeps being accepted the whole time; the JIT one is dead within minutes. Revoking a tool at the issuer refuses even a fresh JIT credential.

The landing **Agent run** tab is a PingAir passenger chat backed by this engine. Its evidence column shows Sequence, Movie reel, Topology, Tokens and Flow, plus the Run record. The agent can be resized, floated or popped out. **Start over** clears the server before clearing the chat and evidence; a failed reset leaves the run visible and says it failed. **Credential broker** retains the original mint, replay, capture-age and revocation controls.

## The default story

The page tells its story as **PingAir Airlines** (from the byte-identical shared brand at `1f764b44`), a fictional airline (vertical `airlines`, the default): Emma Hartley's `passenger-chat-agent` holds the credential and the tools read a trip, read the PingAir Miles member profile and refund a fare. Each pack carries its own tools and scopes (`scopedTools` in `server/data/stories.json`): airlines offers `get_itinerary` (`itinerary:read`), `get_member_profile` (`loyalty:read`) and `issue_refund` (`refund:write`); the banking, healthcare and retail packs keep `get_balance`, `list_transactions` and `transfer` (`checking:read`, `transfer:write`). They are Mock-only labels: Real mode mints with the configured client's own scope, never these. To brand the lab differently, copy `customer.config.example.json` to `customer.config.json`: `vertical` picks a pack from `server/data/stories.json` (an unknown id falls back to `airlines`) and `cast` overrides the brand, agent, person and host. A saved `cast.brand` still wins; remove it to reveal the shared PingAir default.

## What is simulated

**Everything here is SIMULATED.** In Mock mode: in-process mock issuer (HS256 fixture key) and mock API; every token is mock and labelled; the replay clock is deterministic (no sleeping). Real mode mints the standing-pattern credential from the shared local PingFederate (claims and a sha256/8 hash only); a PingOne tenant configured alone is blocked by the lab's network guard. The MOCK or REAL modal that opens the page says so.

## Run from a clone

```bash
npm ci
npm test          # server (node --test) + web (vitest) + repo checks
npm run doctor    # preflight: ports, hosts, netguard, the replay comparison behaves as written
npm start         # http://localhost:7570
./scripts/run.sh  # same, checks the port first
```

Endpoints: `GET /api/health`, `GET /api/catalog`, `POST /api/mint`, `POST /api/attack`, `POST /api/revoke-tool`, `POST /api/reset`, `POST /api/mode`, `GET /api/info`.

## Settings file

Real mode reads the ONE shared settings file `~/Development/.env`. Two issuers, first match wins:

1. **Shared local PingFederate (rule 20)** — `JIT_LAB_PF_CLIENT_SECRET` (client `jit-lab-agent`, scope `agent:invoke:identity`; the one-time recipe is in the `ping-shared` README). Probed, reused, never spawned.
2. **Your PingOne tenant** — `PINGONE_ENVIRONMENT_ID` + Worker client id + secret. Today the runtime netguard allows only the shared PingFederate host, so this path makes the Real button selectable but Mint answers 502 "network blocked: auth.pingone.com".

With neither set the Real button is disabled with a how-to tooltip and Mock answers everything. See `.env.example`.

## Ports, and what to do if the port is taken

Default 7570, allowed range 7570-7579.

```bash
lsof -iTCP:7570 -sTCP:LISTEN -n -P
PORT=<other port> npm start
```

## Mock and Real modes (rule 19)

A visible Mock / Real toggle sits in the header; pressed = current mode, switching needs no restart. Real mints only the standing pattern from the configured issuer; its displayed `tokenSha` hash is passed through, never used to reconstruct a JWT. Chat, JIT issuance, replay and revocation remain simulated in both modes; replay responses explicitly report `source: "mock"` alongside the comparison mode. Real unconfigured: the Real button is disabled with a how-to tooltip and `POST /api/mode {source:"real"}` answers 409. Default source is Real if configured, else Mock.

## Health, doctor and reset

`GET /api/health` returns `demo-health/1`. `npm run doctor` runs the same checks plus the replay comparison (standing accepted, JIT dead at capture + 1 h) and the mode toggle contract. Health and doctor checks report whether Real is configured but **never mint a Real credential**. The owner may explicitly opt into a real doctor mint with `JIT_LAB_VERIFY_REAL=1 npm run doctor`; agents never do. `npm run reset` clears minted credentials, runs and revocations.

## Docker

```bash
HOST_PORT=7570 docker compose up --build -d
```

OrbStack only. Read-only container, cap-dropped, loopback publish only.

## Tests

```bash
npm test                    # server + web + repo checks
npm run content-pack        # rebuild content-pack.json
npm run mutation-check      # 7 mutants; every one must be killed
```

The suite pins: the standing credential is reused (rotating it would defeat the lesson), JIT is 300 s and tool-bound, expiry is enforced by the verifier, revocation is independent of TTL, the toggle contract, and cross-origin writes refused. `docs/architecture.md`, `docs/safety.md`, `docs/references.md` and `docs/talk-track.md` carry the details; `docs/shelf-entry.json` is the shelf registration (catalog D112, provisional).

## Troubleshooting

- **Port taken.** `PORT=<other port in 7570-7579> npm start`.
- **Real button disabled.** Provision the shared local PingFederate client per the `ping-shared` README, set `JIT_LAB_PF_CLIENT_SECRET` (and the documented client/CA settings if different) in `~/Development/.env`, and restart. PingOne-only configuration does not enable this lab's Real button.
- **Real run answers 502.** The issuer request failed; the error paragraph reports it without a credential or secret. Check the shared PingFederate probe, the client grant and the CA setting.

## Third-party notices

- **elkjs 0.12.2**, pinned exactly for the shared Flow evidence view, is licensed under the Eclipse Public License 2.0 (EPL-2.0). Its upstream copyright and license are reproduced in `THIRD-PARTY-NOTICES.md`.

All other direct dependencies retain their declared licenses in their packages and the lockfile.

## Ownership

Owned by the shelf-consolidation session (owner said go 2026-11-03). Ports 7570-7579. Catalog id D112 is provisional until the owner assigns a real one.
