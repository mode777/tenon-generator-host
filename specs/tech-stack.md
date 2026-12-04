# Technical choices

**Status:** foundation stack chosen in stage 02; host and SDK applications are not implemented yet. Hosting provider, domain and production build layout remain `TBD`. Record any later stack or package-boundary change in the decision log before writing code (`AGENTS.md`).

## Stack

- Language/runtime: TypeScript `5.9.3` targeting ES2022; Node `>=22` (verified with 24.22.1). Browser apps use Vite `7.3.8`; library packages compile with `tsc`.
- Frameworks/libraries: Vitest `5.1.2`, Playwright `1.65.1`, and three.js `0.180.0` as the reference build/exporter. The runtime ABI is `tenon-generator-v1`; generators may select another well-formed three `0.x.y` version through `generator.imports` (`SPEC.md` §8.2).
- Data/storage: none. The host is stateless and may use in-memory state and HTTP cache only; no cookies, `localStorage`, IndexedDB, CacheStorage or service workers (`SPEC.md` §7.2).
- Infrastructure/platform: static HTTPS site on a dedicated origin with response-header support; GitHub Pages is insufficient; the same build must be self-hostable under another HTTPS origin (`SPEC.md` §§10.1, 13). Server-side/headless execution is an operator-supplied option outside this stack (`SPEC.md` §3.3). Hosting provider, domain and operator are `TBD` (`SPEC.md` §16.7).

## Workspace

- `packages/protocol` (`@tenon/protocol`) — protocol types, validators, limits, import-map validation, error codes and SHA-256 helpers.
- `packages/output-validator` (`@tenon/output-validator`) — GLB container/JSON/content validation, stats and hash; v1 allowlist is core plus `KHR_materials_unlit`.
- `packages/sdk` (`@tenon/sdk`) — typed embedder client, latest-wins session coalescing, import-origin helper and `<tenon-generator>` Web Component.
- `apps/host` (`@tenon/host`) — Vite multi-page app with the execution realm, host broker (`v1/embed.html`) and execution/broker/SDK test harnesses.
- `apps/sample-embedder` (`@tenon/sample-embedder`) — second-origin acceptance surface: loads a GLB URL, reads `TENON_generator`, verifies source, builds parameter controls, uses the SDK, renders the GLB and runs the acceptance probes.
- `tools/serve-host.mjs` and `docs/` — header-aware static serving, base-path/self-host support and operator/embedder documentation.
- `.github/workflows/pages.yml` and `deploy/pages/index.html` — GitHub Pages deployment (meta CSP + embedder sandbox; see `SPEC.md` §10.5).

## Commands

- Install: `npm install`
- Build: `npm run build`
- Test all: `npm test`
- Test one: `npm test -w @tenon/protocol`
- Lint/typecheck: `npm run typecheck`
- Run: `npm run serve:host` serves the production build at `http://127.0.0.1:4180/v1/embed.html`; the M0 spike runs with `npm run m0` (see `spikes/m0/README.md`).
- Test one package: `npm test -w @tenon/output-validator`
- Browser e2e (execution realm): `TENON_CDP_URL=… npm run test:e2e -w @tenon/host`; Playwright launch is the default in a browser-capable environment.
- Browser e2e (broker): `TENON_CDP_URL=… npm run test:e2e:broker -w @tenon/host`.
- Browser e2e (SDK): `TENON_CDP_URL=… npm run test:e2e:sdk -w @tenon/host`.
- Browser e2e (sample/acceptance): `TENON_CDP_URL=… npm run test:e2e:sample`.
- Browser e2e (self-host `/tenon/`): `TENON_CDP_URL=… npm run test:e2e:selfhost`.
- Base-path build: `TENON_BASE=/tenon/ TENON_OUT_DIR=dist-selfhost npm run build -w @tenon/host` (`TENON_BASE_PATH=/tenon/` when serving).

## Conventions

- `SPEC.md` is authoritative for the host; `TENON_generator.md` is authoritative for the extension (`AGENTS.md`).
- Keep the specification and README consistent; update the decision log and affected sections when a decision changes (`AGENTS.md`).
- Keep `TENON_generator.md`, its schema and its example canonical here; consumers reference them (`AGENTS.md`).
- Mark decisions in the decision log as `Proposed` until the user accepts them; do not present proposed decisions as implemented (`AGENTS.md`, `SPEC.md` §17).
- Requirements use stable, non-numeric IDs; planned behaviour stays in `changes/` until implemented and verified (nanospec shared rules, `.opencode/skills/nsx-init/references/rules.md`).
- Protocol message shapes and limits live in `@tenon/protocol`; do not duplicate them in host or SDK code.
- The host ships no three.js runtime. `generator.imports` is required for `javascript-esm`, must be non-empty, and every value must be an absolute HTTPS URL without credentials; no specific specifier keys are required. The map is authoritative and there is no local fallback.
- The execution build externalizes only bare `three` and bundles the host's GLTF exporter; the classic bootstrap installs the per-session import map before the execution entry and generator blob module resolve. The generator and exporter share the map's `three` instance; do not bundle a runtime copy or require `three/addons/`.
- GLB output goes through `@tenon/output-validator`; the v1 extension allowlist is core glTF 2.0 plus `KHR_materials_unlit` (D-16).
- Embedders use `@tenon/sdk`; it never fetches source, never uses `allow-same-origin`, and debug events exclude source/values (`packages/sdk/README.md`).
- `apps/sample-embedder` is a test/acceptance surface, not an editor or production workspace; it owns source acquisition and consent display for the sample.
- Include only allowlisted imports; a generator needing another library must bundle it into its source, and the bundle hash covers it (`SPEC.md` §8.4).

## Boundaries

- Always: keep the host on a dedicated origin; keep execution opaque-origin with no storage or parent DOM access; allow only HTTPS import-map modules and optional HTTPS fetch in the realm; validate source and output; preserve the baked mesh as the extension fallback.
- Ask first: implementation beyond the approved stage, hosting/provider changes, package-boundary changes, security-model changes, or any change to the deliberate exclusions in `AGENTS.md`.
- Never: add a host-side library registry, service-side source fetching, browser storage, a local runtime fallback or `allow-same-origin`; treat a source SHA-256 as trust; serve the host from a path on a shared origin.
