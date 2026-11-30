# System architecture

**Status:** v1 implementation complete: specification, M0 spike, host broker, execution realm, output validator, SDK, sample embedder, acceptance suite and deployment tooling/docs (`SPEC.md`; history under `changes/archive/`).

## Context

| Neighbour | Direction | Data / protocol |
|---|---|---|
| Embedder app (first: `exo-gltf`) | both | Creates the host iframe; transfers a private `MessagePort` with `host-init`; sends source, values and control messages; receives `ready`, `sessionReady`, `result` (GLB plus metadata) and errors (`SPEC.md` §9). |
| Host / broker | in from embedder; out to execution realm | Validates protocol and source; owns sessions; creates a fresh execution realm per run; returns a validated GLB (`SPEC.md` §§6, 9). |
| Execution realm | in from host; out to host | Receives source, entry and values; imports and runs the generator; returns an exported GLB or a failure; has no network or storage (`SPEC.md` §§6.2, 7). |
| Runtime catalog (host origin) | out to host and execution realm | Immutable pinned three.js `0.180.0` assets; CORS enabled so module imports work from an opaque origin (`SPEC.md` §§8.2, 10.2-10.3). |
| Generator author | out to embedder | Supplies source and metadata; not trusted by the host (`SPEC.md` §5.1). |
| Host operator / self-hoster | both | Deploys the static build and headers under a dedicated origin; configures base path, allowlist, runtime profiles and limits (`SPEC.md` §§10, 13). |

## Constraints

- Dedicated origin required; a path on a shared origin is not an isolation boundary (`SPEC.md` §§5.3, 7.4; D-02).
- Static client-side app; no server-side execution in v1 (`SPEC.md` §10.1; D-01).
- Host and execution realm are opaque via CSP `sandbox allow-scripts`; no `allow-same-origin` (`SPEC.md` §7.1; D-03).
- Embedder acquires and verifies source and owns consent; the host accepts text plus SHA-256 and never fetches source (`SPEC.md` §§7.5, 8.1; D-04).
- Fixed runtime catalog; no arbitrary library URLs or import maps in v1 (`SPEC.md` §8.4; D-05).
- GLB output only, validated before return (`SPEC.md` §8.5; D-06, D-12).
- Warm broker session with a fresh nested realm per run (`SPEC.md` §6.2; D-07).
- Header-capable host required for production/beta; GitHub Pages is insufficient (`SPEC.md` §10.1; D-10). The non-production Pages demo uses meta CSP plus the embedder iframe sandbox (`SPEC.md` §10.5; D-17).
- The execution realm authorizes its inline import map with a build-time CSP SHA-256; `script-src 'self' blob:` alone blocks it (`SPEC.md` §7.3; D-14; `spikes/m0/report.md`).
- Browser memory and CPU limits are best-effort; hard isolation is out of scope (`SPEC.md` §7.6).
- `TENON_generator` is optional and must not be in `extensionsRequired`; the baked mesh is the fallback (`TENON_generator.md` §Extension placement).

## Building blocks

| Module | Responsibility | Depends on | Code / spec |
|---|---|---|---|
| `@tenon/protocol` | Message types, validators, limits, error codes and SHA-256 helpers (`SPEC.md` §§8.1, 8.6, 9) | none | `packages/protocol/` |
| `@tenon/runtime-three` | Immutable pinned three.js `0.180.0` assets, import-map helper and hash manifest (`SPEC.md` §§8.2, 8.4, 10.3) | npm `three@0.180.0` | `packages/runtime-three/` |
| `@tenon/output-validator` | GLB container/JSON/content validation, stats and hash (`SPEC.md` §8.5; D-16) | `@tenon/protocol` | `packages/output-validator/` |
| Execution realm | Sandboxed document: blob import, entry call, ABI/material checks, GLTF export and transferred result (`SPEC.md` §§6.2, 8.2-8.3) | `@tenon/protocol`; `@tenon/runtime-three`; import map | `apps/host/src/execution/`; `apps/host/v1/execution.html` |
| Host broker | Implemented trusted static app: handshake/transport, session manager, source verifier, execution supervisor, output validator integration and result channel (`SPEC.md` §6.1) | Embedder via `MessageChannel`; `@tenon/protocol`; `@tenon/runtime-three`; `@tenon/output-validator`; execution realm | `apps/host/src/host/`; `apps/host/v1/embed.html`; `SPEC.md` §§6, 9-10; [module-host-broker.md](module-host-broker.md) |
| Client SDK / Web Component | Implemented public embedder API; iframe and port lifecycle; latest-wins coalescing; typed errors; consent metadata (`SPEC.md` §11) | Host broker; `@tenon/protocol` | `packages/sdk/`; `SPEC.md` §11; [module-client-sdk.md](module-client-sdk.md) |
| Sample embedder | Second-origin demo/acceptance surface: source fetch/hash, consent display, GLB preview and isolation probes | SDK; sample static server | `apps/sample-embedder/`; `SPEC.md` §12, §14 |
| `TENON_generator` extension | Canonical glTF payload, parameter model, ABI and isolated-output contract (`TENON_generator.md`) | glTF 2.0; ESM; three.js `0.180.0`; SHA-256 | `TENON_generator.md`, `TENON_generator.schema.json`, `TENON_generator.example.json`; [module-tenon-generator-extension.md](module-tenon-generator-extension.md) |

## Other concerns

- **Trust boundaries:** trusted embedder → trusted host (dedicated origin) → untrusted execution realm (opaque origin). The host never executes generator source in its own realm (`SPEC.md` §5.2).
- **Nested realm:** the host's own CSP sandbox protects it when an embedder forgets the iframe `sandbox`; sandbox flags propagate to the nested execution realm (`SPEC.md` §6.3).
- **Network and storage denial:** CSP is the network boundary and sandbox is the storage/DOM boundary; both are required (`SPEC.md` §7.3).
- **Output validation:** the host validates the GLB container, JSON, URIs, extensions, animations, extras, structure and prototype-polluting keys; the embedder/SDK validates again before preview (`SPEC.md` §8.5; `TENON_generator.md` §Isolated output validation).
- **Privacy:** the host must not log, persist or transmit source, values, GLB or metadata, and must not use third-party analytics in the execution path (`SPEC.md` §10.4).
- **Deployment surface:** production builds include only the host/execution pages, hashed assets, runtime and `build-manifest.json`; harness pages are `build:test` only. `apps/host/security-policy.mjs` is the single CSP/import-map-hash source, and `tools/serve-host.mjs` implements the header/CORS/cache/base-path policy (`docs/hosting.md`).
- **Demo deployment:** the Pages workflow assembles host and sample under the Pages base path and relies on meta CSP plus the embedder iframe sandbox; it is explicitly non-production (`SPEC.md` §10.5; `.github/workflows/pages.yml`).
- **Open M0 questions:** opaque-origin `crypto.subtle`, `'self'` module matching, import maps with `Origin: null`, CSP sandbox effectiveness, `MessageChannel` transfer, startup/memory measurements, browser coverage and hidden-iframe throttling (`SPEC.md` §15.1).

## Decisions

| Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|
| 2026-11-30 | D-01 Static client-side host; no server-side execution in v1 | Avoids backend execution and keeps source/values out of server logs; enables static and self-hosted deployment (`SPEC.md` §§10.1, 10.4) | Server-side or headless-browser sandbox; out of v1 scope (`SPEC.md` §3.2) | Proposed |
| 2026-11-30 | D-02 Dedicated origin, not a path on a shared origin | Per-origin storage and same-origin policy; a path is not an isolation boundary (`SPEC.md` §§5.3, 7.4) | Path on the embedder or a shared multi-app origin; rejected (`SPEC.md` §7.4) | Proposed |
| 2026-11-30 | D-03 Opaque-origin execution with `sandbox="allow-scripts"` and CSP `sandbox allow-scripts`; no `allow-same-origin` | Prevents generator access to host/embedder storage, DOM and credentials (`SPEC.md` §§7.1-7.2) | Same-origin iframe or worker; rejected as a boundary (`TENON_generator.md` §Browser mechanism) | Proposed |
| 2026-11-30 | D-04 Embedder fetches/verifies source; host accepts text plus SHA-256 and re-verifies; no host fetch | Keeps source acquisition and consent with the trusted embedder (`SPEC.md` §§7.5, 8.1) | Host fetches the source URL; rejected for v1 (`SPEC.md` §8.1) | Proposed |
| 2026-11-30 | D-05 Fixed runtime catalog; no arbitrary library URLs; `generator.imports` informational | Bounds the runtime and prevents arbitrary code loading (`SPEC.md` §8.4) | Arbitrary library URLs or import maps; rejected (`SPEC.md` §§3.2, 8.4) | Proposed |
| 2026-11-30 | D-06 GLB output; no custom serialization in v1 | One portable, validated output for consumers (`SPEC.md` §8.5) | Custom serialization or scene-graph JSON; not v1 (`SPEC.md` §8.5) | Proposed |
| 2026-11-30 | D-07 Warm broker plus fresh execution realm per run; resident mode deferred | Prevents globals, module state, timers and memory leaking between runs (`SPEC.md` §6.2) | Resident realm; deferred (`SPEC.md` §6.2) | Proposed |
| 2026-11-30 | D-08 Client SDK/Web Component is the public API; the iframe is an implementation detail | Hides `postMessage` and iframe lifecycle from embedders (`SPEC.md` §11) | Raw `postMessage` as the public API; rejected (`SPEC.md` §11) | Proposed |
| 2026-11-30 | D-09 No storage and no network in the execution realm | Storage and network are the main exfiltration paths (`SPEC.md` §§7.2-7.3) | Grant `allow-same-origin` to obtain storage; rejected (`SPEC.md` §7.2) | Proposed |
| 2026-11-30 | D-10 Header-capable host; GitHub Pages insufficient for self-sandboxing | CSP `sandbox` and `frame-ancestors` are header-only (`SPEC.md` §§10.1-10.2) | GitHub Pages; insufficient (`SPEC.md` §10.1) | Proposed |
| 2026-11-30 | D-11 Host returns data only; no document or workspace writes | The host is a runtime, not an editor (`SPEC.md` §§1, 3.2) | Host applies results to documents; out of scope (`SPEC.md` §3.2) | Proposed |
| 2026-11-30 | D-12 Host validates output; client/SDK also enforces limits | Defense in depth before parsing or preview (`SPEC.md` §§8.5, 11) | Trust host output only; rejected (`SPEC.md` §8.5) | Proposed |
| 2026-11-30 | D-13 Public beta may use an embedder allowlist/registry before fully public access | A public any-generator host is a code-execution endpoint (`SPEC.md` §7.6) | Fully public from day one; deferred product decision (`SPEC.md` §§7.6, 16.1) | Proposed |
| 2026-11-30 | D-14 Execution realm authorizes its inline import map with a build-time CSP SHA-256; no `unsafe-inline` | The literal `script-src 'self' blob:` blocks the import map in Chromium 131; the hash fixes it without weakening the sandbox (`SPEC.md` §7.3; `spikes/m0/report.md`) | `'unsafe-inline'` (rejected); per-response nonce (requires dynamic headers, conflicts with static v1) | Proposed |
| 2026-11-30 | D-15 TypeScript npm workspace with `@tenon/protocol` and `@tenon/runtime-three`; `tsc` for libraries, Vite for browser apps | Keeps protocol/runtime contracts shared and testable before the host and SDK exist (`specs/tech-stack.md`; stage 02) | Duplicate types per app (rejected); bundler-only package build (rejected for declarations) | Proposed |
| 2026-11-30 | D-16 v1 output allowlist is core glTF 2.0 plus `KHR_materials_unlit`; other extensions are rejected | `KHR_materials_unlit` is emitted by `GLTFExporter` for `MeshBasicMaterial`; broader support needs a documented consumer requirement (`SPEC.md` §8.5; `packages/output-validator`) | Allow every exported extension (rejected); reject unlit (breaks the sample) | Proposed |
| 2026-11-30 | D-17 GitHub Pages demo profile: meta CSP plus embedder iframe sandbox, non-production only | Pages cannot send `sandbox`/`frame-ancestors`/other headers and shares `*.github.io`; a clearly labelled demo is useful without weakening the production profile (`SPEC.md` §10.5; `.github/workflows/pages.yml`) | Treat Pages as production (rejected); no demo (less useful) | Proposed |
