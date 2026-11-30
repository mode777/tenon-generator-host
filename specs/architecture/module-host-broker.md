# Module: Host broker

Purpose: trusted static application that brokers sessions and isolates generator execution. | Code: `apps/host/src/host/`, `apps/host/v1/embed.html`.

**Status:** implemented for the v1 broker (stage 05); SDK pending.

## Responsibilities

- Accept exactly one `host-init` from the parent, verify `event.source === window.parent`, and bind the private `MessagePort` (`SPEC.md` §9.1).
- Validate every message shape and request ID; reject unknown or malformed traffic with a stable error (`SPEC.md` §9.1, §9.5).
- Manage session creation, idle expiry and disposal; allow one active run per session (`SPEC.md` §9.4).
- Re-encode source text as UTF-8, enforce the size limit and verify SHA-256 before execution; never fetch source (`SPEC.md` §8.1).
- Create a fresh nested opaque-origin execution realm per run; send source, entry, values and runtime profile; destroy the realm on completion, cancel, timeout or error (`SPEC.md` §6.2, §9.4).
- Serve and report the pinned runtime profile (`three@0.180.0`, `tenon-generator-v1`) and reject unsupported runtimes (`SPEC.md` §8.2).
- Validate the exported GLB and compute stats, warnings and output hash before returning it (`SPEC.md` §8.5).
- Transfer the GLB `ArrayBuffer` and metadata over the private port (`SPEC.md` §9.1, §9.3).

## Interface

- Embedder → host: `host-init`, `createSession`, `run`, `cancel`, `dispose` (`SPEC.md` §9.3).
- Host → embedder: `ready`, `sessionReady`, `progress`, `result`, `disposed`, `error`, `sessionExpired` (`SPEC.md` §9.3).
- Host → execution realm: source text, entry, values, runtime profile; returns a serialized GLB or failure (`SPEC.md` §§6.2, 8.3).
- Input: generator descriptor with source text plus SHA-256, entry, runtime and metadata; `run` values as scalar pairs (`SPEC.md` §9.3).
- Output: validated GLB plus `stats`, `extensionsUsed`, `extensionsRequired`, `warnings`, `runtimeRevision`, `sourceSha256`, `outputSha256`; or a structured error (`SPEC.md` §9.3, §9.5).

## Relevant details (optional)

- The host document is warm and long-lived for a session; the execution realm is never reused in v1 (`SPEC.md` §6.2; D-07).
- Constants: source 2 MiB, GLB 8 MiB, 256 value entries, load timeout 5 s, run timeout 12 s, session idle 5 min, one active run per session, JSON chunk 2 MiB (`SPEC.md` §8.6).
- The host self-sandboxes with a CSP `sandbox allow-scripts` header, so it remains opaque even when the embedder omits the iframe `sandbox` attribute (`SPEC.md` §7.1; D-03).
- The execution realm authorizes its inline import map with a build-time CSP SHA-256; the hash covers the exact import-map text and must be regenerated when it changes (`SPEC.md` §7.3; D-14; `spikes/m0/report.md`).
- Host-to-realm transport uses `exec-init`/`exec-ready`/`exec-run`/`exec-result`/`exec-error` over a private port with a nonce and run ID (`apps/host/src/execution-protocol.ts`).
- `apps/host/src/host/main.ts` owns the handshake, session manager, source/runtime verification, idle timers and disposed/expired tombstones; `execution-supervisor.ts` owns the fresh realm, timeout and cancel path.
- The host imports `@tenon/runtime-three` constants instead of fetching the runtime manifest; the host CSP `connect-src 'none'` and opaque origin make network reads unavailable.
- A clamped `runTimeoutMs` query override is available for fast timeout tests; the effective limits are always reported in `ready`.
- The execution build externalizes `three` and `three/addons/*`, so the generator and `GLTFExporter` share the pinned runtime through the import map (`apps/host/vite.config.ts`).
- Basic ABI/material checks run in the execution realm; the output validator (`@tenon/output-validator`) then enforces GLB/JSON/content limits, the core-plus-`KHR_materials_unlit` allowlist and computes stats (`packages/output-validator`; D-16).
- The host must remain stateless: in-memory state and HTTP cache only, no cookies, storage or analytics in the execution path (`SPEC.md` §§7.2, 10.4).
- A public any-generator host is a code-execution endpoint; beta deployment should use an embedder allowlist or registry (`SPEC.md` §7.6; D-13).

## Dependencies (optional)

- Uses: runtime catalog, browser CSP/sandbox, nested execution realm.
- Used by: client SDK / embedder.

## Decisions (optional)

| Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|
| 2026-11-30 | Warm broker with a fresh realm per run | Prevents state, timer and memory leakage between runs (`SPEC.md` §6.2) | Resident realm; deferred | Proposed |
| 2026-11-30 | Host validates output and enforces limits | Rejects malicious or malformed GLB before the embedder parses it (`SPEC.md` §8.5) | Trust the generator output; rejected | Proposed |
