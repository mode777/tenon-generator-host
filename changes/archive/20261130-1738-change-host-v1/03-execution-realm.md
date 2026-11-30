# Change: 03-execution-realm

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Build the sandboxed execution document that runs a generator in the nested opaque-origin iframe. It receives source, entry and values over a private port, imports the generator as a fresh blob module against the pinned three.js runtime, calls the entry, exports a GLB and returns the bytes or a stable error.

Stage 03 also adds `apps/host` as a Vite application and a browser harness that drives the execution realm without the full host broker (stage 05). The harness is the stage's proof surface.

## 2. Goals & Non-Goals

- Goals:
  - A production-shaped `v1/execution.html` with the hashed inline import map and the execution CSP.
  - A typed internal execution protocol and validation at the realm boundary.
  - Blob module import, entry invocation, ABI checks, GLTF export and buffer transfer.
  - Stable errors for import, entry, generator, ABI, material and export failures.
  - A harness that proves a valid run and each failure mode in Chromium.
- Non-goals:
  - The host broker, sessions, source verification or embedder protocol (stage 05).
  - Full GLB output validation and stats (stage 04).
  - SDK or sample embedder (stages 06-07).
  - Deployment headers or self-hosting (stage 08).
  - A hard CPU/memory limit; the host destroys the realm on timeout.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage implements `GEN-SOURCE`, `GEN-ABI`, `GEN-OBJECT-CONSTRAINTS`, `GEN-EXPORT` and part of `ISO-OPAQUE-REALM`.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `apps/host`, a Vite multi-page application with `v1/execution.html` and a temporary `v1/harness.html`.
- Add `src/execution/` runner and `src/execution-protocol.ts` for the host-to-realm messages.
- Add `src/harness/` as a test-only host that creates a fresh sandboxed iframe per run, drives the internal protocol and records results.
- Build output copies `@tenon/runtime-three/dist/three-0.180.0/` to `/runtimes/three-0.180.0/`.
- The execution HTML keeps the exact one-line import map covered by the M0 CSP hash.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Vite rewrites the inline import map and invalidates the CSP hash | Keep the import map as a literal one-line block; the e2e server applies the same hash; add a startup assertion that the HTML contains the expected block. |
| Vite injects scripts not covered by the execution CSP | Production build uses `'self'` for the hashed module asset; the e2e server sets the exact CSP. |
| A hung generator blocks the renderer | Test an unresolved Promise, not a tight CPU loop; the harness removes the iframe on timeout. CPU loops remain a documented browser limitation. |
| The local container cannot launch Playwright browsers | Use the remote Chrome CDP path from M0 when `TENON_CDP_URL` is set; document local launch limitations. |
| Runtime package build is stale | Host build copies from `packages/runtime-three/dist` and fails if the manifest is missing or the version is not `0.180.0`. |
| Execution errors leak source or stack traces | Return only a stable code and a short message; never echo source, values or stack traces. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `BUILD`: `npm run build -w @tenon/host` produces `dist/v1/execution.html`, `dist/v1/harness.html`, hashed assets and `/runtimes/three-0.180.0/runtime.json` — validate: inspect `apps/host/dist`.
- [x] AC2 `VALID-RUN`: A synthetic box generator imports `three`, receives a null-prototype values object, returns a `Mesh`, and the harness receives a non-empty GLB — validate: `npm run test:e2e -w @tenon/host`.
- [x] AC3 `DEFAULT-ENTRY`: A generator with only a default export runs — validate: e2e case.
- [x] AC4 `ERRORS`: Missing entry, throwing entry, `Scene`, non-`Object3D`, `ShaderMaterial` and an unresolvable import return the stable codes `entry-missing`, `generator`, `abi-scene`, `abi-output`, `material` and `import` — validate: e2e cases.
- [x] AC5 `TRANSFER`: The GLB is transferred as an `ArrayBuffer` and the blob module URL is revoked after the run — validate: e2e result plus execution cleanup flag.
- [x] AC6 `TIMEOUT`: An unresolved generator promise is terminated by the harness timing out and removing the realm — validate: e2e case returns `timeout`.
- [x] AC7 `ISOLATION`: The execution iframe is created with `sandbox="allow-scripts"` and runs under the hashed execution CSP — validate: harness inspection and a storage-denial probe in the execution runner.

## 7. Questions & Decisions

- [x] Q1: Internal protocol shape? → `exec-init`/`exec-ready`/`exec-run`/`exec-result`/`exec-error` over a private port, with a nonce and run ID.
- [x] Q2: How does the harness drive the realm? → A temporary top-level harness creates a fresh `sandbox="allow-scripts"` iframe per run and records results on `window.__EXECUTION_RESULTS__`.
- [x] Q3: Where do ABI/material checks live? → Basic ABI/material checks in the execution runner; full GLB validation moves to stage 04.
- [x] Q4: How is the import map authorized? → Keep the M0 one-line map and its `sha256-KeDx…` hash; the host server sends the CSP header, not a meta tag.
- [x] Q5: How to run the browser test here? → Playwright launch by default; `TENON_CDP_URL` connects to a remote Chrome over CDP when the local image cannot launch Chromium.

## 8. Implementation Plan

- [x] T1 Scaffold `apps/host`, Vite multi-page config, TypeScript config and runtime copy script — verify: `npm run build -w @tenon/host`.
- [x] T2 Add the execution HTML, internal protocol types/guards and execution runner — verify: unit checks for the guards.
- [x] T3 Add the test harness that creates a fresh realm per run and records valid/error cases — verify: harness loads under the production build.
- [x] T4 Add the e2e server with execution CSP/headers and the Playwright runner — verify: `npm run test:e2e -w @tenon/host` in Chromium.
- [x] T5 Run build, typecheck and e2e; then run `nsx-sync` — verify: all ACs checked or explicitly recorded as blockers.

## 9. Results

- `npm run build -w @tenon/host` built both pages and copied the pinned runtime; `copy-runtime.mjs` verified the execution import-map hash still matches `KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU=`.
- `npm run typecheck -w @tenon/host` and `npm test -w @tenon/host` pass (4 execution-protocol tests).
- `TENON_CDP_URL=… npm run test:e2e -w @tenon/host` passed in Chromium `131.0.6778.264`.
- Valid box: 2,008-byte GLB, null-prototype input accepted, blob URL revoked, storage denied; total 97 ms.
- Default export: 2,016-byte GLB, total 80.5 ms.
- Errors: `entry-missing`, `generator`, `abi-scene`, `abi-output`, `material`, `import`; unresolved Promise returned `timeout`.
- The execution build externalizes `three`/`three/addons/*`; the generator and `GLTFExporter` share the pinned runtime catalog instead of a bundled duplicate.

## 10. Sync

Synced 2026-11-30. Updated `specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md` and `specs/architecture/module-host-broker.md`. The
stage remains in `changes/change-host-v1/` until every stage is synced.
