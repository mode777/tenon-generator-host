# Change: 02-workspace-protocol-runtime

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Establish the implementation workspace and the two contracts every later stage depends on:

- `@tenon/protocol`: message types, validators, limits, error taxonomy and hashing helpers from `SPEC.md` §§8.1, 8.6 and 9.
- `@tenon/runtime-three`: a reproducible copy of the pinned three.js `0.180.0` runtime and addons, with a hash manifest.

The M0 spike proved the browser mechanics but is intentionally plain JavaScript with root-level tooling. This stage replaces that with the real TypeScript workspace and deterministic build/test commands.

## 2. Goals & Non-Goals

- Goals:
  - npm workspace with TypeScript, Vite and Vitest tooling.
  - Protocol types and runtime validators that mirror `SPEC.md` §9 and the error taxonomy.
  - Pinned runtime package with copied `three.module.js`, `three.core.js`, the four allowed addons and a SHA-256 manifest.
  - Passing `npm run build`, `npm test` and `npm run typecheck`.
  - Preserve `npm run m0` and the checked-in M0 evidence.
- Non-goals:
  - Host pages, execution realm or broker behaviour (stages 03-05).
  - Output validation (stage 04).
  - SDK (stage 06).
  - Deployment packaging (stage 08).
  - Choosing the production hosting provider.

## 3. Added / Changed / Removed Requirements

### Added
- None. This stage implements existing `HOST-RUNTIME-PIN`, `GEN-IMPORTS`, `GEN-SOURCE`, `PROTO-*` and `ISO-*` requirements.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Root npm workspace with `packages/*` and `apps/*`.
- `packages/protocol` exports `PROTOCOL_VERSION`, `ABI_VERSION`, limits, error codes, runtime/generator/message types, validators and `sha256Hex`.
- `packages/runtime-three` exports the runtime descriptor/import map and builds `dist/three-0.180.0/` from the npm `three` package with a `runtime.json` hash manifest.
- `tsconfig.base.json` is shared; each package builds with `tsc` to `dist/`.
- Vite is installed for the later browser apps; Vitest is installed for package tests.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Validators drift from `SPEC.md` | Encode the table limits and error codes as constants; tests cover each message and malformed values. |
| `three` package contents change upstream | Build fails unless the installed version is exactly `0.180.0`; manifest records file hashes. |
| Runtime addon paths drift | Build copies the explicit four-file allowlist and fails on a missing path. |
| TypeScript/Vite major changes | Pin TypeScript `5.9.3`, Vite `7.3.8`, Vitest `3.2.7`, `@types/node` `24.19.4`. |
| Protocol validators accept unsafe objects | Values are validated as pairs, scalar types and finite numbers; the host builds a null-prototype input in stage 03/05. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `WORKSPACE`: `npm install` succeeds with the workspace and `npm run build` resolves `@tenon/protocol`/`@tenon/runtime-three` — validate: `npm install && npm run build`.
- [x] AC2 `PROTOCOL-TESTS`: Valid and invalid `host-init`, `createSession`, `run`, `cancel`, `dispose`, `ready` and `result` fixtures behave as specified; duplicate/invalid value keys and non-finite numbers are rejected — validate: `npm test -w @tenon/protocol`.
- [x] AC3 `LIMITS`: The defaults match `SPEC.md` §8.6 exactly — validate: protocol test compares `DEFAULT_LIMITS` to the documented table.
- [x] AC4 `RUNTIME`: `npm run build -w @tenon/runtime-three` copies exactly the allowed runtime files, reports three `0.180.0`, revision `180`, ABI `tenon-generator-v1`, and writes SHA-256 hashes — validate: `node -e` reads `dist/runtime.json`; `npm test -w @tenon/runtime-three`.
- [x] AC5 `TYPECHECK`: `npm run typecheck` and `npm test` pass across the workspace — validate: the commands exit 0.
- [x] AC6 `M0-PRESERVED`: `npm run m0` still points at the checked-in spike and the M0 report remains linked — validate: script inspection and report link check.

## 7. Questions & Decisions

- [x] Q1: Tooling versions? → TypeScript `5.9.3`, Vite `7.3.8`, Vitest `5.1.2`, `@types/node` `24.19.4`; Node 24.22.1 is available. Vitest `3.2.7` was rejected because its `tinypool` chain had critical advisories; `5.1.2` audits clean.
- [x] Q2: Package layout? → `packages/protocol` and `packages/runtime-three`; app packages arrive in later stages.
- [x] Q3: Library build? → `tsc` to ESM `dist/` per package; Vite is reserved for browser apps.
- [x] Q4: Runtime assets? → copy the explicit allowlist from the npm `three` package into `packages/runtime-three/dist/three-0.180.0/` and write hashes to `runtime.json`.
- [x] Q5: Protocol validation style? → pure `validate*` functions returning a discriminated `Validation<T>`; no throwing for untrusted input.

## 8. Implementation Plan

- [x] T1 Create the workspace root, shared TypeScript config and ignore rules — files: `package.json`, `tsconfig.base.json`, `.gitignore` — verify: `npm install`.
- [x] T2 Add `@tenon/protocol` types, constants, errors, validators and hash helper — files: `packages/protocol/src/*.ts` — verify: `npm run build -w @tenon/protocol`.
- [x] T3 Add protocol tests for every message and the limits table — files: `packages/protocol/test/*.test.ts` — verify: `npm test -w @tenon/protocol`.
- [x] T4 Add `@tenon/runtime-three` descriptor/import map and deterministic asset build — files: `packages/runtime-three/src/index.ts`, `packages/runtime-three/scripts/build.mjs` — verify: `npm run build -w @tenon/runtime-three` and inspect `dist/runtime.json`.
- [x] T5 Run the full workspace build, test and typecheck — verify: `npm run build && npm test && npm run typecheck`; then run `nsx-sync`.

## 9. Results

- `npm install` audits clean (0 vulnerabilities) after moving from Vitest 3.2.7 to 5.1.2.
- `npm run build` built `@tenon/protocol` and copied six pinned runtime files; the manifest reports `three 0.180.0`, revision `180`, ABI `tenon-generator-v1`.
- `npm test` passed 25 tests (22 protocol, 3 runtime).
- `npm run typecheck` passed both packages.
- Runtime manifest hashes: `three.module.js` 603,113 bytes; `three.core.js` 1,403,455; `GLTFExporter.js` 86,392; `ConvexGeometry.js` 1,710; `BufferGeometryUtils.js` 35,539; `LICENSE` 1,081.
- `npm run m0` and the checked-in M0 report are unchanged.

## 10. Sync

Synced 2026-11-30. Updated `SPEC.md` §17 (D-15), `specs/project.md`,
`specs/tech-stack.md` and `specs/architecture/system.md`. The stage remains in
`changes/change-host-v1/` until every stage is synced.
