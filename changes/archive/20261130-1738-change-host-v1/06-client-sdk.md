# Change: 06-client-sdk

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Add `@tenon/sdk`, the typed embedder API that hides the host iframe and protocol. It performs the handshake with timeouts and nonce checks, exposes sessions, coalesces rapid runs to the latest values, maps host errors to typed errors, exposes consent metadata and cleans up on dispose. A thin `<tenon-generator>` Web Component wraps the same client.

## 2. Goals & Non-Goals

- Goals:
  - Typed client with configurable host `src`, handshake/request/run timeouts and safe debug events.
  - `createSession`, `run`, `cancel`, `dispose` with one active run per session.
  - Latest-wins coalescing and rejection of pending work on dispose.
  - Typed consent metadata and `TenonError` mapping.
  - Web Component wrapper with lifecycle cleanup.
  - Browser e2e against the real host with iframe-leak checks.
- Non-Goals:
  - Sample application UI or global acceptance suite (stage 07).
  - Deployment packaging/docs (stage 08).
  - Fetching source or owning consent UI.
  - A second protocol implementation outside `@tenon/protocol`.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage implements the `SDK-*` requirements.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `packages/sdk` (`@tenon/sdk`) with `client.ts`, `session.ts`, `errors.ts` and `web-component.ts`.
- `TenonHostClient` owns the iframe, port, handshake, request/run maps and sessions.
- `TenonSession` owns latest-wins coalescing, cancel and dispose; the client exposes `runOnce`/`cancelRun`/`disposeSession`.
- The Web Component is a separate `@tenon/sdk/web-component` export so Node imports do not evaluate `HTMLElement`.
- Add an SDK harness page and Playwright runner on the embedder origin; the host remains on the dedicated test origin.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Pending runs race after dispose | Session marks disposed, rejects active/pending work and the client rejects all run/request maps before closing the port. |
| Coalescing drops a result for an older caller | Pending callers share one deferred; the latest values start after the active run finishes. |
| Handshake leaves an iframe behind | Every connect failure calls transport cleanup; the e2e asserts the iframe count returns to its pre-connect value. |
| Debug output leaks source/values | Debug events contain only direction, message type and IDs. |
| SDK invents its own protocol | All message shapes and validators come from `@tenon/protocol`. |
| Web Component import breaks Node | It is a separate export and is only imported by the browser harness. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `CONNECT`: The SDK creates a sandboxed cross-origin iframe, completes the handshake, validates the nonce and exposes host info — validate: SDK e2e `ready`.
- [x] AC2 `SESSION`: `createSession` returns source hash, runtime, licence, provenance and warnings without fetching source — validate: SDK e2e `sessionAndRun`.
- [x] AC3 `RUN`: A run returns GLB bytes, stats, hashes and warnings — validate: SDK e2e `sessionAndRun`.
- [x] AC4 `COALESCE`: Three rapid runs start the first immediately, use the latest values for the next run, and share the latest result — validate: SDK e2e `coalesce`.
- [x] AC5 `CONTROL`: Cancellation returns `cancelled` and the session recovers; dispose rejects later runs with `session-disposed` — validate: SDK e2e `cancel`, `dispose`.
- [x] AC6 `ERRORS`: Source hash, unsupported runtime and handshake timeout map to typed errors; a failed handshake removes its iframe — validate: SDK e2e `sourceHash`, `unsupportedRuntime`, `handshakeTimeout`.
- [x] AC7 `COMPONENT`: `<tenon-generator>` creates a session, runs and disposes — validate: SDK e2e `webComponent`.
- [x] AC8 `CLEANUP`: `client.dispose()` leaves zero iframes — validate: SDK e2e `iframesAfterDispose`.
- [x] AC9 `BUILD`: SDK build, unit tests, host typecheck and full workspace commands pass — validate: `npm run build && npm test && npm run typecheck`.

## 7. Questions & Decisions

- [x] Q1: Session API shape? → `client.createSession()` returns a `TenonSession` with `run`, `cancel`, `dispose`; the client owns transport.
- [x] Q2: Coalescing? → One active run; later calls replace pending values and all pending callers share the latest result.
- [x] Q3: Client run timeout? → Explicit option wins; otherwise host `runTimeoutMs` plus 5 s.
- [x] Q4: Error type? → `TenonError` carries the protocol code, retryable flag and request/run/session IDs.
- [x] Q5: Debug? → `debug` shows the iframe; `onDebug` emits only direction, type and IDs.
- [x] Q6: Web Component? → Separate `@tenon/sdk/web-component` export; one session/client per element, disposed on removal.

## 8. Implementation Plan

- [x] T1 Add the SDK package, errors and session coalescing — files: `packages/sdk/src/*.ts` — verify: `npm test -w @tenon/sdk`.
- [x] T2 Add the client transport, handshake, request/run maps and cleanup — files: `packages/sdk/src/client.ts` — verify: `npm run typecheck -w @tenon/sdk`.
- [x] T3 Add the Web Component export and SDK README — files: `packages/sdk/src/web-component.ts`, `packages/sdk/README.md` — verify: browser e2e.
- [x] T4 Add the SDK harness, server route and Playwright runner — files: `apps/host/v1/sdk-harness.html`, `apps/host/src/sdk-harness/main.ts`, `apps/host/test/sdk.mjs` — verify: `TENON_CDP_URL=… npm run test:e2e:sdk -w @tenon/host`.
- [x] T5 Run build/test/typecheck and sync — verify: commands exit 0; then `nsx-sync`.

## 9. Results

- `npm test -w @tenon/sdk` passed 4 unit tests (error metadata, coalescing, cancel, dispose).
- `TENON_CDP_URL=… npm run test:e2e:sdk -w @tenon/host` passed in Chromium `131.0.6778.264`.
- Valid box: 2,008-byte GLB, 12 triangles, licence/provenance metadata preserved.
- Coalescing: first width-1 result resolved; the next run used width 3; the second and third callers shared the same latest output hash.
- Cancel returned `cancelled` and a later run succeeded; dispose returned `session-disposed` for later runs.
- Source hash and unsupported runtime returned `source-hash`/`runtime-unsupported`; a failed handshake returned `host-ready-timeout` and removed its iframe.
- Web Component run returned a 2,008-byte GLB; `client.dispose()` left zero iframes.
- The SDK revalidates every returned GLB with `@tenon/output-validator` before resolving.
- `npm run build`, `npm test` (53 unit tests) and `npm run typecheck` pass across the workspace; broker and SDK e2e both pass.

## 10. Sync

Synced 2026-11-30. Updated `specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md` and `specs/architecture/module-client-sdk.md`.
The stage remains in `changes/change-host-v1/` until every stage is synced.
