# Change: 07-acceptance

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Add the sample cross-origin embedder and the acceptance evidence for v1. The sample fetches and hashes a generator on its own origin, uses the SDK, shows consent metadata and renders the returned GLB. The acceptance suite adds UI, 10/20-run, malicious-generator, oversized-output, no-sandbox and strict-`frame-src` checks, then maps every `SPEC.md` §14 criterion to automated evidence.

## 2. Goals & Non-Goals

- Goals:
  - A real second-origin sample embedder with a rendered GLB preview.
  - Source acquisition and hashing on the embedder side.
  - Consent metadata display and parameter controls.
  - UI and acceptance checks for 10 and 20 sequential runs.
  - Malicious generator probes and embedder storage/popup/download checks.
  - Oversized, Scene and ShaderMaterial output checks.
  - No-sandbox host and blocked-`frame-src` checks.
  - An acceptance matrix that cites existing stage/M0 evidence.
- Non-Goals:
  - Deployment packaging and self-host docs (stage 08).
  - Firefox/WebKit/Safari execution in this container.
  - A public playground, registry or workspace editor.
  - Exo plugin integration in this repository.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage verifies the approved requirements and acceptance criteria.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `apps/sample-embedder` (`@tenon/sample-embedder`) with:
  - `index.html` and `src/main.ts` for the consent/parameter/preview UI.
  - `public/generators/box.js` fetched and hashed on the embedder origin.
  - `no-sandbox.html` for the CSP-self-sandboxing check.
  - `frame-blocked.html` for the strict `frame-src` failure check.
- Add a second-origin static server and Playwright acceptance runner.
- Add the acceptance matrix in this document; stage 08 owns self-host and docs.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Headless WebGL unavailable | The sample still parses and counts the GLB; the acceptance checks `previewTriangles`; remote Chrome reported software WebGL available. |
| A generator's popup call returns a proxy even when blocked | Assert no Playwright `popup` event, not the `window.open` return value. |
| Malicious probes are masked by generator errors | Each probe uses `mustBlock`; a success throws `ACCESSIBLE:name` and the generator result is `generator`, failing the check. |
| Oversized output hangs the realm | One 300-segment box run under the 12 s timeout; the validator returns `output-size`. |
| AC6 cases not representable by GLTFExporter | Scene/ShaderMaterial/oversized are end-to-end; animation/extras/URI/TENON are covered by validator fixtures and cited in the matrix. |
| Browser matrix incomplete | Chromium is automated; Firefox/WebKit/Safari are documented as stage 08/CI residual risk. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `SAMPLE-UI`: The sample loads cross-origin, fetches and hashes `box.js`, creates a session, runs, renders and counts 12 preview triangles — validate: `TENON_CDP_URL=… npm run test:e2e:sample`.
- [x] AC2 `SERIES`: 10 value sets produce 10 distinct output hashes; 20 sequential runs all succeed — validate: acceptance `series10`, `series20`.
- [x] AC3 `SOURCE-RUNTIME`: Source-hash and unsupported-runtime errors remain stable — validate: broker/SDK e2e and acceptance matrix.
- [x] AC4 `MALICIOUS`: Storage, cookie, IDB, caches, service worker, SharedWorker, parent/top, popup, download, fetch, import, eval, Function and Worker probes are blocked; embedder storage is unchanged; no popup/download event fires — validate: acceptance `malicious` plus M0 evidence.
- [x] AC5 `OUTPUT`: Scene, ShaderMaterial and oversized output are rejected; animation/extras/URI/TENON cases are covered by `@tenon/output-validator` fixtures — validate: acceptance + validator tests.
- [x] AC6 `CONTROL`: Busy/cancel/timeout sessions recover — validate: broker/SDK e2e.
- [x] AC7 `NO-SANDBOX`: The host works when the embedder omits the iframe `sandbox` attribute — validate: acceptance `noSandbox`.
- [x] AC8 `FRAME-SRC`: The sample's strict `frame-src` allows the host; a `frame-src 'none'` page is blocked with a CSP violation — validate: acceptance `frameBlocked`.
- [x] AC9 `NETWORK`: Malicious `fetch`/`import()` are blocked; M0 recorded no server probe arrival — validate: acceptance + `spikes/m0/report.md`.
- [x] AC10 `MEMORY`: M0 measured a stable host heap over 20 runs; the acceptance suite completes 20 sequential runs without failure — validate: M0 report + `series20`.
- [x] AC11 `BUILD`: Sample build, full unit tests, typecheck and all browser e2e suites pass — validate: commands below.

## 7. Questions & Decisions

- [x] Q1: Where does source live? → `apps/sample-embedder/public/generators/box.js`; the sample fetches and hashes it locally.
- [x] Q2: How is the preview proved? → Parse the GLB with `GLTFLoader`, add it to the scene, count triangles and render; acceptance asserts `previewTriangles`.
- [x] Q3: How are popups proved blocked? → Playwright `popup` events, because `window.open` may return a proxy even when blocked.
- [x] Q4: How are AC6 cases covered? → End-to-end where the exporter can represent them; validator fixtures for animation/extras/URI/TENON.
- [x] Q5: Where is memory measured? → M0's precise host-heap run; the sample proves 20-run completion, not a second heap measurement.

## 8. Implementation Plan

- [x] T1 Add the sample app, source fetch/hash, consent metadata and preview — files: `apps/sample-embedder/index.html`, `src/main.ts`, `public/generators/box.js` — verify: UI e2e.
- [x] T2 Add no-sandbox and frame-blocked probes — files: `no-sandbox.html`, `frame-blocked.html`, `src/*.ts` — verify: acceptance `noSandbox`, `frameBlocked`.
- [x] T3 Add the second-origin server and acceptance runner — files: `apps/sample-embedder/test/server.mjs`, `test/acceptance.mjs` — verify: `TENON_CDP_URL=… npm run test:e2e:sample`.
- [x] T4 Run all unit/e2e suites and write the matrix — verify: commands below; then `nsx-sync`.
- [x] T5 Sync — updated project/tech-stack/system/memory.

## 9. Results

- `TENON_CDP_URL=… npm run test:e2e:sample` passed in Chromium `131.0.6778.264` with no page errors.
- UI: 2,012-byte GLB, 12 triangles, `previewTriangles: 12`, `rendererAvailable: true` (software WebGL fallback).
- Series: 10 distinct output hashes; 20 sequential runs all succeeded.
- Malicious generator: all probes blocked; embedder storage unchanged; no popup or download event.
- Scene `abi-scene`, ShaderMaterial `material`, oversized `output-size`.
- No-sandbox host: `ready`, 2,012-byte GLB.
- `frame-src 'none'`: `Refused to frame … frame-src 'none'`.
- `npm run build`, `npm test` (53 unit tests) and `npm run typecheck` pass; execution, broker and SDK e2e also pass.

## 10. Acceptance matrix

| SPEC §14 | Evidence |
|---|---|
| 1. Sample embedder handshake/session/run/preview | This stage, `ui` |
| 2. 10 value sets, fresh realms | This stage `series10`; broker `realmFreshness` |
| 3. Source hash rejected | Broker and SDK e2e |
| 4. Unsupported runtime rejected | Broker and SDK e2e |
| 5. Storage/DOM/popup/fetch/import/eval/Worker blocked | This stage `malicious`; M0 isolation probes |
| 6. Scene/ShaderMaterial/animation/extras/URI/TENON/oversize rejected | This stage `scene`/`shader`/`oversized`; output-validator fixtures |
| 7. Timeout/cancel destroys realm and recovers | Broker and SDK e2e |
| 8. Host opaque without iframe sandbox | This stage `noSandbox`; M0 CSP-union probes |
| 9. Strict frame-src allows host and fails clearly | This stage UI + `frameBlocked` |
| 10. No execution network; host no source/library fetch | This stage `malicious`; M0 probe log |
| 11. Memory stable over 20 runs | M0 memory measurement; this stage `series20` |
| 12. Self-host different origin/base path | Stage 08 |
| 13. Chrome/Firefox/Safari desktop | Chromium pass; Firefox/WebKit/Safari documented residual risk |
| 14. Documentation | Stage 08 |

## 11. Sync

Synced 2026-11-30. Updated `specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md` and `specs/memory.md`. The stage remains in
`changes/change-host-v1/` until every stage is synced.
