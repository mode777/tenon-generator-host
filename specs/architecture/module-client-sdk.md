# Module: Client SDK

Purpose: public embedder API that hides iframe and `MessageChannel` details. | Code: `packages/sdk/`.

**Status:** implemented for the v1 client and Web Component (stage 06).

## Responsibilities

- Create and remove the host iframe with `sandbox="allow-scripts"` (`SPEC.md` §11).
- Create a `MessageChannel`, transfer `port2` with `host-init`, and perform the handshake with a timeout and nonce validation (`SPEC.md` §§9.1-9.2, 11).
- Expose `createSession`, `run`, `cancel` and `dispose` (`SPEC.md` §11).
- Coalesce runs to the latest values, with one active run per session (`SPEC.md` §§9.4, 11).
- Transfer GLB buffers and reject pending runs on dispose or iframe removal (`SPEC.md` §11).
- Map host errors to typed errors and expose consent metadata: source hash, runtime, licence, provenance and CDN origins (`SPEC.md` §11).
- Export the `GeneratorDescriptor` type with required `imports`, validate the map through `@tenon/protocol` and expose `importOrigins` (`SPEC.md` §§8.4, 11).
- Document the embedder's CSP and `frame-src` requirements (`SPEC.md` §11).

## Interface

- Public API: `createSession`, `run`, `cancel`, `dispose`; configurable host `src`; `importOrigins` for consent (`SPEC.md` §11).
- Events/results: validated GLB plus stats, warnings and consent metadata including CDN origins; typed errors (`SPEC.md` §§9.3, 11).
- Debug mode: may keep the iframe visible and log protocol events, but must not expose source/values by default (`SPEC.md` §11).

## Relevant details (optional)

- The SDK is the public API; raw `postMessage` is not (`SPEC.md` §11; D-08).
- It must not fetch source or CDN modules itself unless explicitly asked; source acquisition and the import map remain the embedder's responsibility (`SPEC.md` §11).
- It validates the returned GLB with `@tenon/output-validator` before resolving, as defense in depth (`SPEC.md` §11; D-12).
- It rejects pending/active work and cleans up the port/iframe on dispose or removal (`SPEC.md` §11).
- `packages/sdk/src/client.ts` owns the iframe/port/handshake and request/run maps; `session.ts` owns latest-wins coalescing; `imports.ts` derives consent origins; `web-component.ts` is a separate export so Node imports do not evaluate `HTMLElement`.
- Debug events contain only direction, message type and request/run/session IDs; source and values are never included.

## Dependencies (optional)

- Uses: host broker, `@tenon/protocol`, `@tenon/output-validator`, browser iframe/`MessageChannel` APIs.
- Used by: embedder apps, first `exo-gltf` (`SPEC.md` §12).

## Decisions (optional)

| Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|
| 2026-11-30 | SDK/Web Component is the public API | Hides protocol and iframe lifecycle; centralizes coalescing and error mapping (`SPEC.md` §11) | Raw `postMessage`; rejected | Proposed |
