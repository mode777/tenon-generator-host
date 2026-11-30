# Change: 01-m0-spike

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Answer the M0 questions in `SPEC.md` §15.1 before any host implementation. The repository currently has no implementation and `AGENTS.md` requires the spike to settle the browser, CSP, sandbox, import-map, transport and resource assumptions first.

The spike is a throwaway-quality but checked-in harness under `spikes/m0/`. It serves a host document with the specified CSP, a nested execution document, a pinned three.js runtime and an embedder on a separate origin. It records results for Chromium, Firefox and WebKit and produces a go/no-go report.

## 2. Goals & Non-Goals

- Goals:
  - Answer every M0 question with observable evidence, not inference.
  - Measure cold/warm startup, 20-run memory and hidden-iframe throttling.
  - Test the exact CSP/sandbox shape proposed by `SPEC.md` §7.
  - Record browser coverage and environment limitations.
  - Produce a go/no-go recommendation and any required specification changes.
- Non-goals:
  - A production host, SDK, validator or deployment.
  - Final TypeScript/workspace structure; stage 02 owns that.
  - Changing `SPEC.md` or the decision log before sync.
  - Real macOS Safari; Playwright WebKit is the available proxy.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage is an investigation; it adds no baseline requirements.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `spikes/m0/` with a static server, host/execution/embedder pages, a pinned three.js `0.180.0` runtime copy and a Playwright runner.
- Add minimal root `package.json` tooling for the spike only. Stage 02 replaces it with the real workspace.
- No production module boundaries are fixed by this stage.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| CSP `'self'` does not match module assets under an opaque origin | Test `'self'` and an explicit-origin variant; if `'self'` fails, record it and stop for a specification decision. |
| Inline import maps are blocked by `script-src 'self' blob:` | Test inline and dynamically inserted import maps; if blocked, record the exact failing directive and recommend a nonce/external-resolution change. |
| Firefox or WebKit binaries cannot launch in this container | Record `launchError`, use Chromium evidence, and document the environment limitation; do not claim browser coverage that did not run. |
| `performance.memory` is Chromium-only | Use host-reported memory where available and CDP metrics for Chromium; explicitly mark other engines as unmeasured. |
| A probe navigates or crashes the test realm | Use short timeouts, catch all errors, monitor probe endpoints, and destroy each realm after the run. |
| Hidden-iframe throttling distorts timings | Measure visible and `display:none` variants separately and report both, without treating one as the baseline. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `M0-DIGEST`: The opaque host computes the known SHA-256 with `crypto.subtle.digest` — validate: `npm run m0` and inspect `results/m0-results.json`.
- [x] AC2 `M0-SELF`: `'self'` module loading under an opaque origin is recorded, with an explicit-origin comparison — validate: `npm run m0`, scenarios `host-self` and `host-explicit`.
- [x] AC3 `M0-IMPORTS`: A blob module imports `three` and `GLTFExporter` through an import map with `Origin: null` and `Access-Control-Allow-Origin: *` — validate: successful GLB bytes in the execution result. **The literal execution CSP blocks the inline import map; the hash-authorized variant succeeds. See the blocking decision below.**
- [x] AC4 `M0-SANDBOX`: The host is opaque with no iframe `sandbox` attribute and with `allow-scripts allow-same-origin`; storage remains denied — validate: `isOpaque` and storage probes.
- [x] AC5 `M0-CHANNEL`: `MessageChannel` and GLB `ArrayBuffer` transfer work between the opaque host and nested execution realm — validate: non-zero transferred GLB and detached sender buffer.
- [x] AC6 `M0-TIMING`: Cold/warm startup and 20-run memory are recorded — validate: `timings` and `memory` arrays in the results.
- [x] AC7 `M0-STORAGE`: `localStorage`, `sessionStorage`, cookies, IndexedDB, CacheStorage, service workers, `SharedWorker`, `parent.document`, `top.location`, popups and downloads fail or are denied — validate: storage/navigation probes.
- [x] AC8 `M0-NETWORK`: `fetch`, dynamic `import()`, `img`, form, `sendBeacon`, `eval` and `Worker` are blocked; no probe endpoint is requested — validate: probe results plus server probe log.
- [x] AC9 `M0-BROWSERS`: Chromium results are recorded; Firefox/WebKit launch failures are documented — validate: browser sections in the results JSON and `report.md`.
- [x] AC10 `M0-THROTTLE`: Hidden and visible host run durations are recorded — validate: `hidden` and `visible` timing arrays.
- [x] AC11 `M0-REPORT`: `spikes/m0/report.md` contains the per-question answers, environment, limitations and a go/no-go recommendation — validate: report review.

## 7. Questions & Decisions

- [x] Q1: Spike stack? → Plain ES modules, a Node static server and Playwright; TypeScript and the workspace are deferred to stage 02.
- [x] Q2: Runtime source? → `three@0.180.0` from npm, copied into `spikes/m0/runtimes/three-0.180.0/`.
- [x] Q3: Cross-origin layout? → Embedder on `http://localhost:4173`, host on `http://127.0.0.1:4173`.
- [x] Q4: Browser coverage? → Playwright Chromium, Firefox and WebKit; real Safari remains a documented manual gap.
- [x] Q5: Memory measurement? → Host-reported `performance.memory` where available plus Chromium CDP page metrics; mark unsupported engines.
- [x] Q6: Hidden throttling? → Compare three visible runs with three `display:none` runs under the same host build.
- [x] Q7: If `'self'` or the import map fails under the specified CSP, stop and propose a specification change; do not silently add `'unsafe-inline'`, `allow-same-origin` or arbitrary URL loading. → The import map fails; the proposed change is a static CSP hash. `'self'` itself works.

## 8. Implementation Plan

- [x] T1 Scaffold the spike and root tooling — files: `package.json`, `.gitignore`, `spikes/m0/` — verify: `npm install` and `npx playwright --version`.
- [x] T2 Add runtime preparation and the header-aware static server — files: `spikes/m0/prepare-runtime.mjs`, `spikes/m0/server.mjs` — verify: `curl -I` shows the host/execution CSPs and runtime CORS headers.
- [x] T3 Add host, execution and embedder pages with isolation/network/storage probes — files: `spikes/m0/public/v1/host.html`, `execution.html`, `embedder.html`, `spikes/m0/public/v1/assets/host.js`, `execution.js`, `embedder.js` — verify: one Chromium scenario produces GLB bytes.
- [x] T4 Add the Playwright runner and result capture — files: `spikes/m0/run.mjs` — verify: `npm run m0` writes `spikes/m0/results/m0-results.json`.
- [x] T5 Run the available browser and write the M0 report — files: `spikes/m0/report.md`, result JSON — verify: every AC above is checked or explicitly recorded as a blocker; then run `nsx-sync`.

## 9. Results

`spikes/m0/report.md` records the full evidence. Summary:

- Chromium `131.0.6778.264`: all isolation, storage, network, digest, sandbox-union and `MessageChannel` checks pass.
- Host ready 21-38 ms; warm run median 89.2 ms; host JS heap +43,857 bytes over 20 runs; hidden vs visible runs showed no material throttling.
- The literal execution CSP blocks the inline import map; adding `sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU=` to `script-src` makes imports work without `unsafe-inline` or `allow-same-origin`.
- Firefox/WebKit are unverified because the local image is Alpine and the remote build host has no free disk for browser installs. This is a documented residual risk for stage 07/CI.

## Blocking decision

Approved on 2026-11-30: add the static import-map hash to the execution CSP.

- `SPEC.md` §7.3 and §10.2 now include the hash in `script-src` for the execution realm.
- The hash covers the exact one-line import map in `spikes/m0/public/v1/execution.html`; regenerate it if the map changes.
- No other CSP directive changed; no `unsafe-inline`, no `allow-same-origin`, no network.

## 10. Sync

Synced 2026-11-30. Updated `SPEC.md` §§7.3, 10.2, 15.2 and 17 (D-14);
`README.md`; `specs/project.md`; `specs/tech-stack.md`;
`specs/architecture/system.md`; and
`specs/architecture/module-host-broker.md`. The stage remains in
`changes/change-host-v1/` until every stage is synced.
