# System architecture

**Status:** v1 implementation complete: specification, M0 spike, host broker, execution realm, output validator, SDK, sample embedder, acceptance suite and deployment tooling/docs (`SPEC.md`; history under `changes/archive/`).

## Context

| Neighbour | Direction | Data / protocol |
|---|---|---|
| Embedder app (first: `exo-gltf`) | both | Creates the host iframe; transfers a private `MessagePort` with `host-init`; sends source, values and control messages; receives `ready`, `sessionReady`, `result` (GLB plus metadata) and errors (`SPEC.md` §9). |
| Host / broker | in from embedder; out to execution realm | Validates protocol and source; owns sessions; creates a fresh execution realm per run; returns a validated GLB (`SPEC.md` §§6, 9). |
| Execution realm | in from host; out to host | Receives source, entry, import map and values; imports and runs the generator; returns an exported GLB or a failure; has no storage or parent DOM access (`SPEC.md` §§6.2, 7). |
| CDN module origin | out to execution realm | Serves the `three`/`three/addons/` modules from the session import map; CORS-enabled HTTPS modules; outside the host's trust boundary (`SPEC.md` §§8.2, 8.4, 10.2). |
| Generator author | out to embedder | Supplies source and metadata; not trusted by the host (`SPEC.md` §5.1). |
| Host operator / self-hoster | both | Deploys the static build and headers under a dedicated origin; configures base path, allowlist, runtime profiles and limits (`SPEC.md` §§10, 13). |

## Constraints

- Dedicated origin required; a path on a shared origin is not an isolation boundary (`SPEC.md` §§5.3, 7.4; D-02).
- Reference deployment is a static client-side app; server-side/headless execution is operator-supplied and must provide its own isolation (`SPEC.md` §§3.3, 10.1; D-01).
- Host and execution realm are opaque via CSP `sandbox allow-scripts`; no `allow-same-origin` (`SPEC.md` §7.1; D-03).
- Embedder acquires and verifies source and owns consent; the host accepts text plus SHA-256 and never fetches source (`SPEC.md` §§7.5, 8.1; D-04).
- `generator.imports` is required and authoritative; the host ships no runtime and adds no local fallback. Values are absolute HTTPS URLs without credentials; no specific specifier keys are required, so generators can choose their own libraries and versions (`SPEC.md` §8.4; D-05).
- GLB output only, validated before return (`SPEC.md` §8.5; D-06, D-12).
- Warm broker session with a fresh nested realm per run (`SPEC.md` §6.2; D-07).
- A deployment that claims response-header self-sandboxing requires a header-capable host on a dedicated origin (`SPEC.md` §10.1; D-10). The GitHub Pages deployment uses meta CSP plus the embedder iframe sandbox and documents its limitations (`SPEC.md` §10.5; D-17).
- The execution realm installs a per-session import map with a classic bootstrap before any module resolution. Its CSP allows `script-src 'self' blob: https: 'unsafe-inline'` and `connect-src https: blob:`; the opaque sandbox remains the boundary (`SPEC.md` §§7.3, 8.4; D-18).
- Browser memory and CPU limits are best-effort; hard isolation requires operator-supplied process isolation (`SPEC.md` §7.6).
- `TENON_generator` is optional and must not be in `extensionsRequired`; the baked mesh is the fallback (`TENON_generator.md` §Extension placement).

## Building blocks

| Module | Responsibility | Depends on | Code / spec |
|---|---|---|---|
| `@tenon/protocol` | Message types, validators, limits, import-map validation, error codes and SHA-256 helpers (`SPEC.md` §§8.1, 8.4, 8.6, 9) | none | `packages/protocol/` |
| `@tenon/output-validator` | GLB container/JSON/content validation, stats and hash (`SPEC.md` §8.5; D-16) | `@tenon/protocol` | `packages/output-validator/` |
| Execution realm | Sandboxed document: classic import-map bootstrap, blob import, entry call, ABI/material checks, GLTF export and transferred result (`SPEC.md` §§6.2, 8.2-8.4) | `@tenon/protocol`; session import map; CDN modules | `apps/host/src/execution/`; `apps/host/v1/execution.html`; `apps/host/public/v1/execution-bootstrap.js` |
| Host broker | Implemented trusted static app: handshake/transport, session manager, source verifier, import-map validation/forwarding, execution supervisor, output validator integration and result channel (`SPEC.md` §6.1) | Embedder via `MessageChannel`; `@tenon/protocol`; `@tenon/output-validator`; execution realm | `apps/host/src/host/`; `apps/host/v1/embed.html`; `SPEC.md` §§6, 9-10; [module-host-broker.md](module-host-broker.md) |
| Client SDK / Web Component | Implemented public embedder API; iframe and port lifecycle; latest-wins coalescing; typed errors; consent metadata (`SPEC.md` §11) | Host broker; `@tenon/protocol` | `packages/sdk/`; `SPEC.md` §11; [module-client-sdk.md](module-client-sdk.md) |
| Sample embedder | Second-origin acceptance surface: GLB `TENON_generator` extraction, source fetch/hash, schema-driven parameter controls, consent display, GLB preview and isolation probes | SDK; sample static server | `apps/sample-embedder/`; `SPEC.md` §12, §14 |
| `TENON_generator` extension | Canonical glTF payload, parameter model, ABI and isolated-output contract (`TENON_generator.md`) | glTF 2.0; ESM; three.js `0.180.0`; SHA-256 | `TENON_generator.md`, `TENON_generator.schema.json`, `TENON_generator.example.json`; [module-tenon-generator-extension.md](module-tenon-generator-extension.md) |

## Other concerns

- **Trust boundaries:** trusted embedder → trusted host (dedicated origin) → untrusted execution realm (opaque origin). The host never executes generator source in its own realm (`SPEC.md` §5.2).
- **Nested realm:** the host's own CSP sandbox protects it when an embedder forgets the iframe `sandbox`; sandbox flags propagate to the nested execution realm (`SPEC.md` §6.3).
- **Network and storage policy:** the execution CSP allows only HTTPS module loads plus optional HTTPS fetch; the opaque sandbox denies storage and parent DOM access. CDN modules are unverified (`SPEC.md` §§7.3, 8.4; D-18).
- **Output validation:** the host validates the GLB container, JSON, URIs, extensions, animations, extras, structure and prototype-polluting keys; the embedder/SDK validates again before preview (`SPEC.md` §8.5; `TENON_generator.md` §Isolated output validation).
- **Privacy:** the host must not log, persist or transmit source, values, GLB or metadata, and must not use third-party analytics in the execution path (`SPEC.md` §10.4).
- **Deployment surface:** production builds include only the host/execution pages, the fixed execution bootstrap/entry, hashed assets and `build-manifest.json`; there is no runtime directory. Harness pages are `build:test` only. `apps/host/security-policy.mjs` is the single CSP source, and `tools/serve-host.mjs` implements the header/CORS/cache/base-path policy (`docs/hosting.md`).
- **GitHub Pages deployment:** the Pages workflow assembles host and sample under the Pages base path and relies on meta CSP plus the embedder iframe sandbox; it does not claim dedicated-origin or response-header isolation (`SPEC.md` §10.5; `.github/workflows/pages.yml`).
- **Open M0 questions:** opaque-origin `crypto.subtle`, `'self'` module matching, import maps with `Origin: null`, CSP sandbox effectiveness, `MessageChannel` transfer, startup/memory measurements, browser coverage and hidden-iframe throttling (`SPEC.md` §15.1).

## Decisions

| Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|
| 2026-11-30 | D-01 Reference host is static/client-side; server-side/headless execution is operator-supplied with its own isolation | Keeps the shipped host backend-free and self-hostable while allowing batch/headless consumers; browser guarantees do not transfer (`SPEC.md` §§3.3, 10.1, 10.4) | Exclude server-side/headless (previous wording); ship a server runner (not provided) | Proposed |
| 2026-11-30 | D-02 Dedicated origin, not a path on a shared origin | Per-origin storage and same-origin policy; a path is not an isolation boundary (`SPEC.md` §§5.3, 7.4) | Path on the embedder or a shared multi-app origin; rejected (`SPEC.md` §7.4) | Proposed |
| 2026-11-30 | D-03 Opaque-origin execution with `sandbox="allow-scripts"` and CSP `sandbox allow-scripts`; no `allow-same-origin` | Prevents generator access to host/embedder storage, DOM and credentials (`SPEC.md` §§7.1-7.2) | Same-origin iframe or worker; rejected as a boundary (`TENON_generator.md` §Browser mechanism) | Proposed |
| 2026-11-30 | D-04 Embedder fetches/verifies source; host accepts text plus SHA-256 and re-verifies; no host fetch | Keeps source acquisition and consent with the trusted embedder (`SPEC.md` §§7.5, 8.1) | Host fetches the source URL; rejected for v1 (`SPEC.md` §8.1) | Proposed |
| 2026-11-30 | D-05 Embedder-supplied CDN import map is required and authoritative; no local runtime or fallback | Removes host runtime ownership, lets generators select addons/CDN while keeping the sandbox (`SPEC.md` §§8.4, 10.3) | Fixed local runtime (removed); arbitrary unvalidated URLs (rejected) | Proposed |
| 2026-11-30 | D-06 GLB output; no custom serialization in v1 | One portable, validated output for consumers (`SPEC.md` §8.5) | Custom serialization or scene-graph JSON; not v1 (`SPEC.md` §8.5) | Proposed |
| 2026-11-30 | D-07 Warm broker plus fresh execution realm per run; resident mode deferred | Prevents globals, module state, timers and memory leaking between runs (`SPEC.md` §6.2) | Resident realm; deferred (`SPEC.md` §6.2) | Proposed |
| 2026-11-30 | D-08 Client SDK/Web Component is the public API; the iframe is an implementation detail | Hides `postMessage` and iframe lifecycle from embedders (`SPEC.md` §11) | Raw `postMessage` as the public API; rejected (`SPEC.md` §11) | Proposed |
| 2026-11-30 | D-09 No storage or parent DOM access; HTTPS network is allowed for CDN modules and optional fetch | CDN execution needs HTTPS; the sandbox, storage denial and output validation remain the boundary (`SPEC.md` §§7.2-7.3, 8.4; D-18) | Grant `allow-same-origin`; rejected (`SPEC.md` §7.2) | Proposed |
| 2026-11-30 | D-10 Header-capable host; GitHub Pages insufficient for self-sandboxing | CSP `sandbox` and `frame-ancestors` are header-only (`SPEC.md` §§10.1-10.2) | GitHub Pages; insufficient (`SPEC.md` §10.1) | Proposed |
| 2026-11-30 | D-11 Host returns data only; no document or workspace writes | The host is a runtime, not an editor (`SPEC.md` §§1, 3.2) | Host applies results to documents; out of scope (`SPEC.md` §3.2) | Proposed |
| 2026-11-30 | D-12 Host validates output; client/SDK also enforces limits | Defense in depth before parsing or preview (`SPEC.md` §§8.5, 11) | Trust host output only; rejected (`SPEC.md` §8.5) | Proposed |
| 2026-11-30 | D-13 Public beta may use an embedder allowlist/registry before fully public access | A public any-generator host is a code-execution endpoint (`SPEC.md` §7.6) | Fully public from day one; deferred product decision (`SPEC.md` §§7.6, 16.1) | Proposed |
| 2026-11-30 | D-14 Superseded: the static local-runtime import map and its build-time CSP hash are removed | The per-session CDN map cannot use a static hash; D-18 records the replacement (`SPEC.md` §7.3; D-05) | Keep a local runtime and hash; rejected | Superseded |
| 2026-11-30 | D-15 TypeScript npm workspace with `@tenon/protocol`, `@tenon/output-validator` and `@tenon/sdk`; `tsc` for libraries, Vite for browser apps | Keeps protocol/output/SDK contracts shared and testable (`specs/tech-stack.md`; stage 02) | Duplicate types per app (rejected); bundler-only package build (rejected for declarations) | Proposed |
| 2026-11-30 | D-16 v1 output allowlist is core glTF 2.0 plus `KHR_materials_unlit`; other extensions are rejected | `KHR_materials_unlit` is emitted by `GLTFExporter` for `MeshBasicMaterial`; broader support needs a documented consumer requirement (`SPEC.md` §8.5; `packages/output-validator`) | Allow every exported extension (rejected); reject unlit (breaks the sample) | Proposed |
| 2026-11-30 | D-17 GitHub Pages deployment profile: meta CSP plus embedder iframe sandbox, no dedicated-origin/header/allowlist claims | Pages cannot send `sandbox`/`frame-ancestors`/other headers and shares `*.github.io`; the deployment documents its actual constraints (`SPEC.md` §10.5; `.github/workflows/pages.yml`) | Claim header isolation on Pages (rejected); no Pages deployment (less useful) | Proposed |

| 2026-12-04 | D-18 Execution CSP allows `script-src 'self' blob: https: 'unsafe-inline'` and `connect-src https: blob:`; the opaque sandbox remains the boundary | The dynamic per-session import map needs inline authorization, CDN modules need HTTPS, and blob reads support embedded textures; storage/DOM denial and output validation remain (`SPEC.md` §§7.3, 8.4; D-05) | Remove the execution CSP entirely; keep a static hash (impossible for per-session maps) | Proposed |
| 2026-12-04 | D-19 The generator import map selects the three runtime version; the host accepts any well-formed `three` `0.x.y` version and derives/reports its revision | The map and generator are authoritative; the bundled exporter is compatible with tested 0.180/0.181 runtimes and `ready.runtimes` is a reference profile (`SPEC.md` §§8.2, 9.2; D-05) | Pin to 0.180.0 only; rejected because the generator owns the map | Proposed |

D-01 was amended on 2026-12-03: server-side/headless execution is a deployment
caveat, not a v1 exclusion (`SPEC.md` §3.3).

D-05, D-09, D-14 and D-15 were amended on 2026-12-04 for the CDN import-map
change; D-14 is superseded and D-18 records the execution-CSP tradeoff. D-17
was reworded on 2026-12-04: the GitHub Pages deployment is a supported
deployment profile with its documented header/origin limitations.
