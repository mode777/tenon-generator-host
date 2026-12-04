# Generator contract requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `GEN-SOURCE` — Accepts only bounded `javascript-esm` version 1 source.
  Rationale: The source is untrusted and must be imported without HTML interpolation or a reusable module URL (`SPEC.md` §§8.1, 8.4).
  The host shall accept only `javascript-esm` format version 1 source of at most 2 MiB UTF-8, import it through a fresh blob module URL per run and revoke the URL after the run.
  Fit: Source size and format are enforced, and each run uses and revokes a fresh blob URL (`SPEC.md` §§8.1, 14.3).

- `GEN-ABI` — Calls the generator through the version 1 ABI.
  Rationale: Embedders need one predictable input and output shape across generators (`SPEC.md` §8.3; `TENON_generator.md` §ABI).
  The host shall call the named `entry` export or default export with one null-prototype object of scalar values and shall accept only a three.js `Object3D` or a promise resolving to one; it shall reject a `Scene`.
  Fit: A valid box generator returns an `Object3D`, and a `Scene` return is rejected with `abi-scene` (`SPEC.md` §14.6).

- `GEN-OBJECT-CONSTRAINTS` — Rejects object content that cannot be represented safely.
  Rationale: Custom shaders, animations, extras, recursion and external references either cannot be serialized faithfully or widen the attack surface (`SPEC.md` §8.3).
  The host shall reject `ShaderMaterial`/`RawShaderMaterial`, animations, `extras`, `TENON_generator` recursion and external URIs, and shall clear `userData` before export.
  Fit: Each prohibited case is rejected with its stable error (`SPEC.md` §14.6).

- `GEN-IMPORTS` — Resolves bare specifiers from the supplied CDN import map.
  Rationale: The embedder supplies the authoritative `three`/addon URLs; the host must not vendor a runtime or silently use local defaults (`SPEC.md` §8.4; D-05).
  The host shall require a non-empty `generator.imports` map with absolute HTTPS values without credentials and bounded sizes, install it before module resolution, and reject relative, absolute-path or URL imports, `import.meta`, dynamic `import()`, `eval` and `new Function`. It shall not require specific keys; the generator declares its own libraries and versions, including a well-formed `three` `0.x.y` version, and the host exporter uses the same `three` mapping.
  Fit: `ConvexGeometry` and its `ConvexHull.js` dependency resolve from the CDN, while an unsafe map or prohibited evaluation fails (`SPEC.md` §§14.5, 14.15, 14.16).

- `GEN-EXPORT` — Exports one deterministic GLB root.
  Rationale: The embedder preview expects a single root and portable binary glTF (`SPEC.md` §8.3).
  The host shall export GLB with `trs: true`, `onlyVisible: false`, `includeCustomExtensions: false` and `maxTextureSize: 2048`, and the result shall contain exactly one root node under the scene.
  Fit: The exported GLB has one root and the pinned exporter options (`SPEC.md` §8.3).

- `GEN-OUTPUT-VALIDATION` — Validates the GLB before returning it.
  Rationale: A malicious generator can return a crafted container, external references or prototype-polluting JSON (`SPEC.md` §8.5; D-12).
  The host shall validate the GLB container and JSON chunk, `asset.version === "2.0"`, at most one BIN buffer, no external buffer/image URIs, supported extensions only (v1: core glTF 2.0 plus `KHR_materials_unlit`), no `TENON_generator`, no animations, no `extras`, a valid scene, bounded JSON depth and no prototype-polluting keys.
  Fit: Each invalid output is rejected with a stable error and never reaches the embedder (`SPEC.md` §14.6).

- `GEN-LIMITS` — Enforces source, input, output and time limits.
  Rationale: Browser limits are best-effort, but the host can still bound its own work (`SPEC.md` §7.6, §8.6).
  The host shall enforce source 2 MiB, GLB 8 MiB, 256 value entries, 32 import-map entries, 256-character import keys, 2048-character import URLs, load timeout 5 s, run timeout 12 s, JSON chunk 2 MiB and the node, mesh, primitive, triangle, material, texture, image and accessor limits, and shall report its limits in `ready`.
  Fit: Oversized or over-budget inputs and outputs are rejected, and `ready` advertises the effective limits (`SPEC.md` §§8.6, 14.6).

- `GEN-DETERMINISM` — Requires reproducible, side-effect-free construction.
  Rationale: The same values and runtime must rebuild the same output, and the host provides no DOM or rendering surface (`TENON_generator.md` §Determinism and side effects).
  The generator shall not read the current time, use unseeded randomness, access the network, filesystem, DOM, `window`, `document` or host globals, mutate state outside the returned tree or require a WebGL renderer.
  Fit: Repeated runs with the same values and runtime produce equivalent output, and no host side effect is observed (`TENON_generator.md` §Determinism and side effects).
