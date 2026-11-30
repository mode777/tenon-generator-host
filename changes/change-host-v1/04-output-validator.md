# Change: 04-output-validator

Status: synced
Created: 2026-11-30
Parent: change-host-v1

## 1. Proposal

Add `@tenon/output-validator`, the pure package that decides whether a generator's GLB is safe and within the v1 limits. It parses the GLB container and JSON, rejects external URIs, unsupported extensions, animations, extras, recursion, oversized structures and prototype-polluting keys, and returns stats, extension lists and warnings.

The package is independent of the browser host so it can be unit-tested with fixtures and reused by the broker and SDK.

## 2. Goals & Non-Goals

- Goals:
  - Parse GLB 2.0 container/chunks and JSON.
  - Enforce `SPEC.md` §8.5 and §8.6 limits.
  - Reject external buffer/image URIs; allow only embedded image data URIs with PNG/JPEG/WebP/KTX2 MIME types.
  - Reject `TENON_generator` recursion, animations, extras, unsupported extensions, multiple roots, invalid scene/node/accessor references and prototype-polluting keys.
  - Compute stats and a deterministic output hash.
  - Provide a fixture suite for valid and malicious outputs.
- Non-Goals:
  - Host broker integration (stage 05).
  - Client-side preview/validation (stage 06/07).
  - Adding new glTF extensions beyond the documented v1 allowlist.
  - Decoding texture pixels or validating mesh binary contents beyond lengths and references.

## 3. Added / Changed / Removed Requirements

### Added
- None. Implements `GEN-OUTPUT-VALIDATION`, `GEN-LIMITS` and the output part of `ISO-NO-STORAGE`/`ISO-NO-NETWORK` defence in depth.

### Changed
- None.

### Removed
- None.

## 4. Architecture Changes

- Add `packages/output-validator` (`@tenon/output-validator`) depending on `@tenon/protocol`.
- Export `validateGlb(input, limits)` and `hashGlb(input)`.
- v1 extension allowlist starts with `KHR_materials_unlit` only, because the sample default generator uses `MeshBasicMaterial`; every other extension is rejected until a consumer requirement is documented.
- Add D-16 to the specification decision log for the conservative extension allowlist.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| False rejection of valid GLTFExporter output | Fixtures include `MeshStandardMaterial` and `MeshBasicMaterial`/`KHR_materials_unlit`; stage 05 re-runs a real generator output through the validator. |
| Parser accepts a crafted chunk layout | Validate magic, version, declared length, chunk order, 4-byte alignment, JSON size and BIN cardinality. |
| Deep/duplicated JSON causes CPU or stack problems | Bound JSON depth and reject prototype-polluting keys before structural traversal. |
| URI scan misses a nested external reference | Recursively scan every `uri` key and allow only image data MIME types; buffers are separately forbidden from having URIs. |
| Stats disagree with the host result | Return the exact stats object the host writes into `result`; tests assert counts on fixtures. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `VALID`: A minimal core glTF 2.0 GLB and a `KHR_materials_unlit` GLB validate with correct stats — validate: `npm test -w @tenon/output-validator`.
- [x] AC2 `CONTAINER`: Bad magic, bad version, length mismatch, missing JSON chunk, unknown chunk and malformed JSON return `output-invalid` — validate: fixture cases.
- [x] AC3 `URI`: External buffer/image URIs and non-image data URIs return `output-uri`; PNG/JPEG/WebP/KTX2 data URIs pass — validate: fixture cases.
- [x] AC4 `CONTENT`: Animations return `output-animations`, extras `output-extras`, `TENON_generator`/unknown extensions `output-extension`, multiple roots/invalid indices/over-limit counts `output-structure` — validate: fixture cases.
- [x] AC5 `LIMITS`: GLB size, JSON chunk size and node/mesh/primitive/triangle/material/texture/image/accessor limits return the documented codes — validate: fixture cases with small limits.
- [x] AC6 `HASH`: `hashGlb` returns the SHA-256 of the exact bytes and is stable — validate: test vector.
- [x] AC7 `TYPECHECK`: `npm run typecheck` passes for the package — validate: command exit 0.

## 7. Questions & Decisions

- [x] Q1: Extension allowlist? → Core glTF 2.0 plus `KHR_materials_unlit`; reject all others until a consumer requirement exists.
- [x] Q2: URI policy? → Buffers must use the BIN chunk; image data URIs allow only PNG, JPEG, WebP and KTX2; everything else is `output-uri`.
- [x] Q3: Root policy? → Exactly one root node in the active scene.
- [x] Q4: Stats source? → JSON structure and accessor counts, not decoded buffers.
- [x] Q5: Hash? → `hashGlb` hashes the exact GLB bytes with SHA-256 `@tenon/protocol` helper.
- [x] Q6: Depth limit? → 64 JSON levels; deeper output is `output-invalid`.

## 8. Implementation Plan

- [x] T1 Scaffold the package and exports — files: `packages/output-validator/package.json`, `tsconfig.json`, `src/index.ts` — verify: `npm run build -w @tenon/output-validator`.
- [x] T2 Implement GLB/chunk/JSON parsing and structural limits — files: `packages/output-validator/src/validate.ts` — verify: valid fixture test.
- [x] T3 Implement URI, extension, extras, recursion, prototype and depth checks — same file — verify: malicious fixture tests.
- [x] T4 Add the fixture builder and full test suite — files: `packages/output-validator/test/validate.test.ts`, `test/gltf-exporter.test.ts` — verify: `npm test -w @tenon/output-validator`.
- [x] T5 Wire the package into the workspace build/test order and sync — verify: `npm run build && npm test && npm run typecheck`; then `nsx-sync`.

## 9. Results

- `npm test -w @tenon/output-validator` passed 16 tests across two files.
- A real `GLTFExporter` `MeshStandardMaterial` box (2,008 bytes, 12 triangles) validates with no extensions.
- A real `MeshBasicMaterial` box (2,092 bytes, 12 triangles) validates with `KHR_materials_unlit` and the expected warning.
- Fixtures cover bad magic/version/length/chunks, malformed JSON, external and SVG data URIs, unsupported/TENON extensions, animations, extras, multiple roots, invalid indices, small limits, prototype keys, deep JSON and hash stability.
- `npm run build`, `npm test` and `npm run typecheck` pass across the workspace (output-validator added to the explicit order).

## 10. Sync

Synced 2026-11-30. Updated `SPEC.md` §8.5 and §17 (D-16),
`specs/project.md`, `specs/tech-stack.md`,
`specs/architecture/system.md`,
`specs/architecture/module-host-broker.md` and
`specs/requirements/generator-contract.md`. The stage remains in
`changes/change-host-v1/` until every stage is synced.
