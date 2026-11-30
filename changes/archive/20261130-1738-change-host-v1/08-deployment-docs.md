# Change: 08-deployment-docs

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Finish the v1 feature with a production-ready static build, base-path/self-host support, required-header policy, build manifest and operator/embedder documentation. This closes `SPEC.md` §14 AC12 and AC14 and records the Chromium-only browser limitation for AC13.

## 2. Goals & Non-Goals

- Goals:
  - Production build contains only the host and execution pages, assets, runtime and manifest.
  - Test harness pages are excluded from production and available through `build:test`.
  - A reusable header-aware static server with configurable base path and `frame-ancestors`.
  - Relative import map so the same build works under a base path; hash regenerated and verified.
  - `/tenon/` self-host build and real run.
  - `build-manifest.json` with file hashes.
  - Embedding, hosting and protocol docs; README and agent guidance updated.
- Non-Goals:
  - Operating a public host, buying a domain or choosing a hosting provider.
  - Firefox/WebKit/Safari execution in this container.
  - A registry, playground or editor.
  - Changing the extension specification.

## 3. Added / Changed / Removed Requirements

### Added
- None. Closes AC12/AC14 and documents AC13 residual risk.

### Changed
- Execution import map paths changed from root-absolute to `../runtimes/...` so a base path works; the CSP hash was regenerated to `sha256-5680tsUJeAN6copbNM40/OHyhv4Y8Huhhg+c6AdDQ84=` and updated in `SPEC.md` §§7.3/10.2.

### Removed
- None.

## 4. Architecture Changes

- `apps/host/security-policy.mjs` is the single source for host/execution CSPs and the import-map hash.
- `apps/host/v1/execution.html` uses a relative import map; `execution-supervisor` uses Vite `BASE_URL` for the execution iframe.
- `apps/host` build supports `TENON_BASE` and `TENON_OUT_DIR`; production excludes harness pages, `build:test` includes them.
- `scripts/write-manifest.mjs` writes `build-manifest.json` with SHA-256 hashes.
- `tools/serve-host.mjs` serves the build with headers, CORS, cache policy, base path and `frame-ancestors` configuration.
- Add `docs/embedding.md`, `docs/hosting.md` and `docs/protocol.md`; update `README.md` and `AGENTS.md`.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Base path breaks runtime imports | Relative import map plus `import.meta.env.BASE_URL`; self-host e2e builds and runs under `/tenon/`. |
| Import-map hash drifts from the CSP | `copy-runtime.mjs` fails the build unless the hash matches `security-policy.mjs`. |
| Test harnesses ship in production | Production Vite inputs are embed/execution only; `build:test` opts in. |
| Provider cannot set headers | Docs require header-capable hosting; self-host server is included; GitHub Pages is explicitly insufficient. |
| Self-host header policy diverges | Both test server and serve tool use `apps/host/security-policy.mjs`. |
| Browser matrix overstated | README/docs state Chromium-tested and Firefox/WebKit/Safari residual risk. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `PRODUCTION-BUILD`: `npm run build -w @tenon/host` emits embed/execution, hashed assets, runtime and manifest, but no harness pages — validate: inspect `apps/host/dist`.
- [x] AC2 `HEADERS`: Host/execution CSPs, CORS, immutable runtime cache and no-cache HTML are served correctly — validate: `test:e2e:selfhost` header checks.
- [x] AC3 `BASE-PATH`: The `/tenon/` build serves the host and completes a real run — validate: `test:e2e:selfhost`.
- [x] AC4 `MANIFEST`: `build-manifest.json` records base and per-file SHA-256 — validate: manifest read in self-host test.
- [x] AC5 `DOCS`: Embedding, CSP, headers, protocol, errors, limits and self-hosting are documented — validate: `docs/` review.
- [x] AC6 `GUIDANCE`: README and AGENTS describe the implemented state and verification commands — validate: review.
- [x] AC7 `FULL-SUITE`: Build, unit tests, typecheck, execution/broker/SDK/sample/self-host e2e pass — validate: commands below.

## 7. Questions & Decisions

- [x] Q1: How to support base paths? → Relative import map and Vite `BASE_URL`; no rewrite of generator source.
- [x] Q2: How to keep the hash authoritative? → One `security-policy.mjs` constant, build-time verification, docs.
- [x] Q3: Deployment provider? → Provider-neutral build/manifest/server; operator chooses provider. GitHub Pages excluded by header requirement.
- [x] Q4: Allowlist? → `TENON_FRAME_ANCESTORS` / equivalent CDN header; default `*` for public static build.
- [x] Q5: Harness pages? → `build:test` only; production build excludes them.

## 8. Implementation Plan

- [x] T1 Make the execution import map relative and update the CSP hash/policy — files: `apps/host/v1/execution.html`, `apps/host/security-policy.mjs`, `SPEC.md` — verify: `copy-runtime` hash check.
- [x] T2 Add base-path/out-dir build support, production/test inputs, manifest and serve tool — files: `apps/host/vite.config.ts`, `scripts/*.mjs`, `tools/serve-host.mjs` — verify: production/self-host builds.
- [x] T3 Add the self-host e2e `/tenon/` run and header checks — files: `apps/host/test/self-host.mjs` — verify: `npm run test:e2e:selfhost`.
- [x] T4 Write embedding/hosting/protocol docs and update README/AGENTS — verify: review.
- [x] T5 Run the full suite and sync/archive — verify: commands below.

## 9. Results

- Production build: 12 files including `v1/embed.html`, `v1/execution.html`, hashed assets, runtime and `build-manifest.json`; no harness HTML.
- Self-host `/tenon/` build passed in Chromium `131.0.6778.264`: host ready, 2,012-byte GLB, 12 triangles.
- Header checks: host `sandbox allow-scripts` + `frame-ancestors *`; execution CSP with the relative-import-map hash; runtime `Access-Control-Allow-Origin: *` and `public, max-age=31536000, immutable`; manifest base `/tenon/` with 12 files.
- `npm run build`, `npm test` (53 unit tests), `npm run typecheck`, execution/broker/SDK/sample/self-host e2e all pass.
- Browser matrix: Chromium 131 automated; Firefox/WebKit/Safari remain documented residual risk.

## 10. Sync

Synced 2026-11-30. Updated `specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md`, `README.md` and `AGENTS.md`. All stages are
synced; the feature folder is archived under `changes/archive/`.
