# Change: 05-host-broker

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Build the trusted host broker: the static `v1/embed.html` document that completes the `host-init` handshake, manages sessions, verifies source and runtime, supervises fresh execution realms, validates the GLB and returns the result. It is the implementation of `SPEC.md` §§6, 9 and 10 for v1.

## 2. Goals & Non-Goals

- Goals:
  - One `host-init` from the parent, private `MessagePort`, nonce and `ready` advertisement.
  - Session create/run/cancel/dispose/idle lifecycle with one active run.
  - Source UTF-8 size/hash verification and runtime-profile rejection.
  - Fresh execution realm per run, host-owned timeout/cancel and realm destruction.
  - Output validation, stats, source/output hashes and warnings.
  - Stable errors for protocol, source, runtime, busy, cancel, timeout, dispose and expiry.
  - Cross-origin broker e2e in Chromium.
- Non-Goals:
  - SDK/Web Component (stage 06).
  - Sample embedder and full acceptance suite (stage 07).
  - Deployment headers/self-hosting docs (stage 08).
  - Resident execution realms or hard CPU/memory limits.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage implements `HOST-*`, `PROTO-*`, `GEN-*` and `ISO-*` requirements.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `apps/host/v1/embed.html` and `src/host/main.ts` for the handshake, session manager, dispatch and result path.
- Add `src/host/execution-supervisor.ts` for fresh-realm creation, internal execution protocol, timeout and cancellation.
- Integrate `@tenon/output-validator` before returning any GLB.
- Add a test-only `v1/broker-harness.html` + `src/broker-harness/main.ts` on a second origin and a Playwright broker runner.
- Session IDs are tracked as disposed/expired tombstones so later runs return `session-disposed`/`session-expired` rather than `session-unknown`.
- A clamped `runTimeoutMs` query override exists only to make timeout tests fast; the effective limit is always reported in `ready`.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| A run result arrives after dispose/expiry | Tombstone checks and session identity checks suppress stale results. |
| A second run races the first | `session.active` is set synchronously before the execution promise resolves; second run returns `busy`. |
| Cancel/timeout leaves a realm alive | The supervisor removes the iframe and closes the port on every terminal path. |
| Source or values leak in errors | Only stable codes and public messages are returned; raw source, values and stacks are never echoed. |
| Host fetches runtime metadata and CSP blocks it | The host uses bundled `@tenon/runtime-three` constants, not `fetch`. |
| Vite bundles a second three copy | The execution build keeps `three` external; the host only bundles protocol/validator constants. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `HANDSHAKE`: Cross-origin host iframe completes `host-init` and returns `ready` with protocol, nonce, host version, runtime, limits and features — validate: broker e2e.
- [x] AC2 `SESSION`: `createSession` verifies source size/hash/runtime and returns `sessionReady` without executing — validate: broker e2e `createSession`, `sourceHash`, `unsupportedRuntime`, `missingSource`.
- [x] AC3 `RUN`: A run returns a validated GLB with stats, extensions, warnings, runtime revision, source hash and output hash — validate: broker e2e `run`.
- [x] AC4 `REUSE`: One session runs twice with different values; each run uses a fresh realm and the output hashes differ — validate: broker e2e `secondRun`, `realmFreshness`.
- [x] AC5 `CONTROL`: A concurrent run returns `busy`; cancel returns `cancelled`; timeout returns `timeout`; the session recovers — validate: broker e2e `busy`, `cancel`, `timeout`.
- [x] AC6 `LIFECYCLE`: Dispose returns `disposed` and later runs return `session-disposed`; idle expiry sends `sessionExpired` and later runs return `session-expired` — validate: broker e2e `dispose`, `idle`.
- [x] AC7 `PROTOCOL`: Unknown messages return `protocol`; malformed source/runtime inputs return their stable codes — validate: broker e2e `malformed` and error cases.
- [x] AC8 `BUILD`: Host build, unit tests and typecheck pass — validate: `npm run build && npm test && npm run typecheck`.
- [x] AC9 `CSP`: The host runs in a `sandbox="allow-scripts"` iframe under the host CSP; the execution realm uses the hashed execution CSP — validate: broker e2e page errors empty and execution results valid.

## 7. Questions & Decisions

- [x] Q1: Session result delivery on dispose? → Dispose cancels the active realm and sends `disposed`; stale run results are suppressed.
- [x] Q2: Busy response? → A second run while active returns a `result` with `ok:false`, code `busy`, retryable `true`.
- [x] Q3: Cancel response? → The active run resolves as `result` `ok:false`, code `cancelled`; no separate cancel ack.
- [x] Q4: Unknown vs disposed vs expired? → Tombstone sets distinguish `session-unknown`, `session-disposed` and `session-expired`.
- [x] Q5: Idle timeout source? → `createSession.options.idleTimeoutMs` clamped to the host default; otherwise the host default (`DEFAULT_LIMITS.sessionIdleTimeoutMs`).
- [x] Q6: Test timeout? → `?runTimeoutMs=` clamps down to at most the default and is advertised in `ready`; used only by the broker test.

## 8. Implementation Plan

- [x] T1 Add the host page, handshake and `ready` advertisement — files: `apps/host/v1/embed.html`, `apps/host/src/host/main.ts` — verify: broker e2e `ready`.
- [x] T2 Add session manager, source/runtime verification and lifecycle — same files — verify: `createSession`, dispose and idle cases.
- [x] T3 Add the execution supervisor with timeout/cancel and integrate the output validator — files: `apps/host/src/host/execution-supervisor.ts`, `apps/host/src/host/main.ts` — verify: `run`, `busy`, `cancel`, `timeout`.
- [x] T4 Add the cross-origin broker harness, test server routes and Playwright runner — files: `apps/host/v1/broker-harness.html`, `apps/host/src/broker-harness/main.ts`, `apps/host/test/server.mjs`, `apps/host/test/broker.mjs` — verify: `TENON_CDP_URL=… npm run test:e2e:broker -w @tenon/host`.
- [x] T5 Run build/test/typecheck and sync — verify: commands exit 0; then `nsx-sync`.

## 9. Results

- `TENON_CDP_URL=… npm run test:e2e:broker -w @tenon/host` passed in Chromium `131.0.6778.264` with no page errors.
- Valid box: 2,008-byte GLB, 12 triangles, stats and both hashes present; second values run returned a 2,000-byte GLB with a different output hash.
- Realm freshness: two runs with a `globalThis` marker both succeeded, proving a fresh realm per run.
- Busy/cancel/timeout cases returned `busy`, `cancelled` and `timeout`; each session recovered and a subsequent run succeeded.
- Dispose/idle returned `disposed`/`sessionExpired`; later runs returned `session-disposed`/`session-expired`.
- Source hash, unsupported runtime, missing source and malformed messages returned `source-hash`, `runtime-unsupported`, `source-missing` and `protocol`.
- `npm run build`, `npm test` (46 unit tests) and `npm run typecheck` pass.

## 10. Sync

Synced 2026-11-30. Updated `specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md`, `specs/architecture/module-host-broker.md` and
`specs/memory.md`. The stage remains in `changes/change-host-v1/` until every
stage is synced.
