# Change: cdn-import-maps

Status: synced
Created: 2026-12-04

## 1. Proposal

The host currently vendors three.js under `packages/runtime-three` and exposes a
fixed `/runtimes/three-0.180.0/` catalog through a static import map. That
makes the host responsible for shipping and hashing the runtime, pins every
generator to host-operated assets, and prevents generators from using addons or
a different three.js distribution.

The `TENON_generator` payload already carries `generator.imports`. Make that
map authoritative: the embedder supplies absolute HTTPS CDN URLs, the host
validates and forwards them to a fresh execution realm, and every `three` /
`three/addons/` module resolves from the CDN. Delete the vendored runtime and
the local fallback.

## 2. Goals & Non-Goals

- Goals: apply the descriptor import map per run; validate and bound it; remove
  the vendored three.js runtime and all `/runtimes/` assets; keep the opaque
  sandbox, storage denial and output validation; update the sample embedder,
  tests, specification and operator docs.
- Non-goals: a host-side module registry, source rewriting, a local fallback,
  integrity pinning of CDN bytes, browser storage or `allow-same-origin`.

## 3. Added / Changed / Removed Requirements

### Added

- `HOST-IMPORTS` — Applies the generator import map: When `createSession`
  carries a `javascript-esm` generator, the host shall require `generator.imports`,
  validate it, store it with the session and pass it to the execution realm
  before any module resolution.
  Fit: a generator importing `three/addons/geometries/ConvexGeometry.js` resolves
  the addon and its relative `ConvexHull.js` dependency from the supplied CDN.
- `HOST-IMPORTS-VALIDATE` — Rejects unsafe import maps: The host shall require a
  non-empty map with absolute HTTPS values without credentials, non-empty
  bounded keys/values and a bounded entry count. No specific specifier keys are
  required; the map is generator-owned.
  Fit: `http:`, relative, `data:`, `blob:`, `javascript:`, credentialed, empty
  and oversized maps are rejected with `protocol` before execution; maps
  without `three` or `three/addons/` are accepted.
- `HOST-CDN-IMPORT-ERROR` — Names failed module loads: On a module-load failure,
  the host shall return the stable `import` error with the failed specifier or
  URL in the message.
  Fit: an unresolvable addon specifier returns `import` and names it.

### Changed

- `HOST-RUNTIME-PIN` — Uses the advertised `three@0.180.0` profile but loads its
  modules from the session import map rather than host files; an unsupported
  runtime is still rejected before execution.
- `HOST-STATELESS` — Persists no source, values, GLB, metadata, cookies or CDN
  module bytes; module requests go directly from the opaque execution realm to
  the supplied CDN.
- `HOST-FRESH-REALM` — Each run still uses a fresh realm; the realm now builds
  its import map from the session descriptor before importing the generator.

### Removed

- Local runtime catalog requirements: `@tenon/runtime-three`, `/runtimes/`,
  `runtime.json`, runtime hashes and the build-time import-map CSP hash.
- The "no network in the execution realm" and "no arbitrary library URLs"
  exclusions; the opaque sandbox remains the boundary.

## 4. Architecture Changes

- `@tenon/protocol`: add required `GeneratorDescriptor.imports`, import limits
  and validation; update the `ready` limits.
- `@tenon/sdk`: expose the protocol descriptor type so embedders see `imports`;
  `createSession` continues to validate through `@tenon/protocol`.
- Execution realm: `v1/execution.html` becomes a classic bootstrap page with no
  static import map. The bootstrap receives `exec-init.imports`, inserts one
  import map element before any module script, then dynamically imports the
  fixed execution entry. The host's GLTF exporter is bundled host code whose
  bare `three` import resolves through the same map. Decision: dynamically inserted import map — the map is
  per descriptor, static hosting cannot vary the HTML, and the map must precede
  the first module resolution. Alternatives: local runtime fallback (rejected);
  source/template rewriting (rejected); a data/blob document (CSP inheritance
  and origin constraints).
- Execution CSP: allow `script-src 'self' blob: https: 'unsafe-inline'` so the
  dynamic inline import map, host execution module, generator blob and CDN
  modules load; allow `connect-src https: blob:` for generator fetch and texture reads. The sandbox
  stays `allow-scripts` without `allow-same-origin`; storage, DOM and output
  validation are unchanged. Decision: weakened execution CSP — the sandbox and
  output validator are the boundary; the task explicitly permits this tradeoff.
- Host broker: advertise the `three@0.180.0` profile without local files, pass
  the session import map to the supervisor, and drop `@tenon/runtime-three`.
- Build: remove `copy-runtime.mjs`, the runtime assets, `runtime.json`, runtime
  hashes and manifest entries; emit a fixed `v1/execution-main.js` entry beside
  a classic `v1/execution-bootstrap.js`.
- Sample embedder: send the jsDelivr `three@0.180.0` import map, show its
  origins, and add a ConvexGeometry accept case.
- Documentation: update `SPEC.md` §§3.2, 5, 7, 8.4, 8.6, 9, 10, 11, 12, 14, 15,
  17; README; embedding/hosting docs; extension note.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| CDN bytes are unverified and can change | Document the tradeoff; show CDN origins in consent; keep source hashing, output validation and the opaque sandbox. |
| CDN modules can exfiltrate source/values over HTTPS | Document it; `connect-src https: blob:` is deliberate; no fallback; host and embedder own consent. |
| Dynamic import map is blocked by CSP or inserted too late | Insert it in the classic bootstrap before the execution entry; e2e asserts `three` and addon resolution. |
| CDN outage breaks generation | Return a stable `import` error naming the URL; no local fallback by design. |
| Fixed execution entry filename defeats immutable caching | Serve `v1/execution-main.js` with `no-cache`; hashed shared chunks stay immutable. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `HOST-IMPORTS`: ConvexGeometry and `math/ConvexHull.js` load from the
  supplied CDN and a run succeeds — validate: sample acceptance suite.
- [x] AC2 No `/runtimes/` request; all `three`/addon requests go to the CDN —
  validate: Playwright request log in the sample acceptance suite.
- [x] AC3 Non-HTTPS, relative, `data:`, `blob:`, `javascript:`, credentialed,
  empty and oversized maps are rejected; maps without `three` or
  `three/addons/` are accepted — validate: protocol unit tests and broker
  harness.
- [x] AC4 Storage/DOM access remains blocked; the iframe stays opaque —
  validate: existing sample isolation probes.
- [x] AC5 Sample embedder sends a CDN map and shows CDN origins — validate:
  sample UI/e2e.
- [x] AC6 `npm run build`, `npm test`, `npm run typecheck`, all browser e2e suites
  and the Pages build pass — validate: commands below.

## 7. Questions & Decisions

- [x] Q1: Local fallback when the CDN fails? → None; CDN import maps are required
  and the map is authoritative. Why: explicit user requirement and avoids a
  second runtime copy.
- [x] Q2: Keep the execution CSP? → Keep a restrictive CSP with HTTPS scripts,
  blob source modules and `'unsafe-inline'` for the dynamic import map. Why:
  simpler than removing it, still blocks HTTP, workers, frames and forms.
- [x] Q3: Where does the import map live? → One dynamically inserted map per
  fresh realm, installed by a classic bootstrap before the execution module.
  Why: static HTML cannot contain a per-descriptor map, and the map must precede
  module resolution.

### Verification evidence

- Local: `npm test` (31 protocol, 16 output-validator, 6 SDK, 5 host tests),
  `npm run typecheck` and `npm run build` pass.
- Chrome `131.0.6778.264` (remote build host): execution, broker, SDK, sample
  acceptance and `/tenon/` self-host e2e suites pass.
- The sample acceptance log shows `ConvexGeometry.js` and `math/ConvexHull.js`
  requests to `cdn.jsdelivr.net`, successful GLBs and no `/runtimes/` request.
- The execution suite's `noAddons` case runs a box with only a `three` mapping;
  the host exporter is bundled and does not require `three/addons/`.
- `storageDenied: true`, no page errors and no `/runtimes/` entries in the host
  build manifest.

## 8. Implementation Plan

- [x] T1 Add `imports` type, limits and validation plus protocol tests — files:
  `packages/protocol/src/{types,limits,validate,index}.ts`,
  `packages/protocol/test/protocol.test.ts` — verify: `npm test -w @tenon/protocol`.
- [x] T2 Expose the descriptor type from the SDK — files: `packages/sdk/src/index.ts`,
  `packages/sdk/README.md` — verify: `npm run typecheck -w @tenon/sdk`.
- [x] T3 Replace the execution realm bootstrap and import-map installation —
  files: `apps/host/v1/execution.html`,
  `apps/host/public/v1/execution-bootstrap.js`,
  `apps/host/src/execution/main.ts`, `apps/host/src/execution-protocol.ts`,
  `apps/host/src/host/execution-supervisor.ts`, `apps/host/vite.config.ts` —
  verify: `npm run build -w @tenon/host` and execution e2e.
- [x] T4 Pass the map through the broker and advertise no local files — files:
  `apps/host/src/host/main.ts`, `apps/host/package.json` — verify: broker e2e.
- [x] T5 Delete `packages/runtime-three` and the copy-runtime/runtime assets;
  update root scripts, lockfile and Pages workflow — files:
  `package.json`, `package-lock.json`, `.github/workflows/pages.yml`,
  `apps/host/scripts/`, `apps/host/security-policy.mjs` — verify:
  `npm install && npm run build`.
- [x] T6 Update CSP/serving and remove runtime CORS/cache paths — files:
  `apps/host/security-policy.mjs`, `tools/serve-host.mjs`,
  `apps/host/test/server.mjs`, `apps/host/test/self-host.mjs` — verify:
  self-host e2e.
- [x] T7 Update harnesses and sample embedder with CDN maps, origins and
  ConvexGeometry/request checks — files: `apps/host/src/{harness,broker-harness,sdk-harness}/main.ts`,
  `apps/sample-embedder/src/{main,no-sandbox}.ts`,
  `apps/sample-embedder/test/acceptance.mjs`, `apps/host/test/*.mjs` — verify:
  `npm run test:e2e:sample`.
- [x] T8 Update `SPEC.md`, README and docs — files: `SPEC.md`, `README.md`,
  `docs/embedding.md`, `docs/hosting.md`, `docs/protocol.md`,
  `TENON_generator.md` — verify: review for stale `/runtimes/`/hash references.
