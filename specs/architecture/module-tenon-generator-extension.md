# Module: TENON_generator extension

Purpose: canonical glTF 2.0 extension carrying a generator, parameters, ABI and provenance so a baked asset can be rebuilt. | Code: `TENON_generator.md`, `TENON_generator.schema.json`, `TENON_generator.example.json`.

**Status:** standalone draft, version 1 feature-complete, not Khronos-registered (`TENON_generator.md` §Publishing and promotion).

## Responsibilities

- Place the extension on the generated asset's stable root node; the child subtree is the baked output (`TENON_generator.md` §Extension placement).
- Carry the generator format, source or HTTPS reference, required SHA-256, runtime, ABI, parameter schema, values and optional presets (`TENON_generator.md` §§Generator, Parameters).
- Define parameter descriptors and validation: scalar values only, stable keys, defaults, enums, numeric bounds and colour format (`TENON_generator.md` §Parameter descriptors).
- Define the `javascript-esm` version 1 contract: `entry` export, plain scalar input, `Object3D` or `Promise<Object3D>` output, no `Scene` (`TENON_generator.md` §§ABI, Input, Output).
- Define rebuild behaviour that replaces the node's children only after the new output is validated and preserves the node transform, name, extras and other extensions (`TENON_generator.md` §Rebuild).
- Define import resolution through a local runtime or an import map, without rewriting source (`TENON_generator.md` §Import resolution).
- Define trusted and isolated execution profiles and isolated output validation (`TENON_generator.md` §§Execution profiles, Isolated output validation).
- Keep the extension optional: list it in `extensionsUsed`, never in `extensionsRequired`; the baked mesh remains renderable (`TENON_generator.md` §Extension placement).

## Interface

- Extension value: `{ version, generator, parameters, provenance?, metadata? }` on `nodes[i].extensions.TENON_generator` (`TENON_generator.md` §Payload).
- Generator call: `entry(input)` where `input` is a plain object of JSON scalars; returns a three.js `Object3D` or a promise of one (`TENON_generator.md` §§ABI, Input, Output).
- Isolated transport: serialized GLB (or restricted scene-graph JSON) across a realm boundary, then validated before rehydration (`TENON_generator.md` §Isolated output and transport).
- Rebuild: validate values, call, validate output, replace children atomically; failure keeps the previous subtree (`TENON_generator.md` §Rebuild).

## Relevant details (optional)

- `sha256` authenticates the generator source only, not the runtime or import URLs (`TENON_generator.md` §§Generator, Import resolution).
- `generator.imports` is a resolution map, not a trust anchor. A consumer may use its own runtime; the reference host requires the map, validates it and treats CDN modules as untrusted (`TENON_generator.md` §Import resolution; `SPEC.md` §8.4).
- The extension is not a rendering or behaviour extension and is unrelated to the glTF `asset.generator` string (`TENON_generator.md` §Overview).
- The name and `TENON` prefix are provisional until Khronos registration (`TENON_generator.md` §Publishing and promotion).

## Dependencies (optional)

- Uses: glTF 2.0, ECMAScript modules, HTML Import Maps, three.js `0.180.0`, SHA-256.
- Used by: `exo-gltf` rebuild path, Exo Polyfork exporter, future consumers (`TENON_generator.md` §§Known implementations, Polyfork adapter).

## Decisions (optional)

| Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|
| 2026-11-30 | Keep the extension optional and never in `extensionsRequired` | Viewers that ignore it must still render the baked mesh (`TENON_generator.md` §Extension placement) | Required extension; rejected | Active (draft) |
| 2026-11-30 | Isolated execution for untrusted or unauthenticated source | Same-realm execution is not a security boundary (`TENON_generator.md` §Execution profiles) | Trust an extension-supplied "safe" flag; rejected | Active (draft) |
