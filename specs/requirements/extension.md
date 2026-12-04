# TENON_generator extension requirements

**Status:** standalone draft; version 1 is feature-complete but not Khronos-registered (`TENON_generator.md`).

## Requirements

- `EXT-PLACEMENT` — Attaches the extension to the generated asset root.
  Rationale: The node is the stable instance root and the baked child subtree is the fallback (`TENON_generator.md` §Extension placement).
  The writer shall place `TENON_generator` on the generated asset's stable root node, list it in `extensionsUsed`, not list it in `extensionsRequired`, and ensure the baked child subtree matches the exported values.
  Fit: A consumer that ignores the extension still renders the baked mesh, and the payload validates against the schema.

- `EXT-PAYLOAD` — Uses the versioned envelope.
  Rationale: Consumers need a stable envelope before they can read any generator data (`TENON_generator.md` §Payload).
  The extension value shall contain required `version`, `generator` and `parameters`, with optional `provenance` and `metadata`.
  Fit: The example payload and schema require the three core properties and accept the optional ones.

- `EXT-SOURCE` — Carries an authoritative, hashed source.
  Rationale: A rebuild needs the exact bytes that produced the baked asset (`TENON_generator.md` §Generator).
  The writer shall provide `source` or `url`, with `source` authoritative when both exist, a 64-character lowercase SHA-256 and absolute `https://` URLs for `url` and every import value.
  Fit: Source-only, URL-only and both-present payloads validate, and an invalid hash or non-HTTPS URL is rejected.

- `EXT-PARAMETERS` — Defines validated scalar parameters.
  Rationale: The values must reproduce the baked output and must not inject non-scalar input (`TENON_generator.md` §§Parameters, Parameter descriptors).
  The extension shall define ordered descriptors and scalar `values`; consumers shall validate values against the schema before calling the generator and shall not replace a present value with its default.
  Fit: Invalid types, unknown keys, bad enum values and out-of-range numbers are rejected before execution.

- `EXT-ABI` — Declares the version 1 input and output kinds.
  Rationale: A consumer must know how to call the generator and what it returns before rebuilding (`TENON_generator.md` §ABI).
  The extension shall declare `abi.input.kind: parameter-object` and `abi.output.kind: object3d` for format version 1, and a consumer shall not rebuild when `format`, `formatVersion` or either kind is unknown.
  Fit: A valid payload rebuilds; an unknown format or kind keeps the baked mesh and reports the problem.

- `EXT-PRESETS` — Applies partial presets before execution.
  Rationale: Presets are UI conveniences; stale explicit values can override a
  selector such as `colorway` and make it appear unused (`TENON_generator.md` §Parameters).
  A consumer that presents preset selectors should apply the matching
  `parameters.presets` values to the dependent controls before calling the
  generator; keys absent from a preset keep their current values.
  Fit: Selecting `slate-depot` updates the dependent colour controls and changes
  the rebuilt output hash; selecting `fleet-blue` restores its colours.

- `EXT-SECURITY` — Treats executable source as untrusted.
  Rationale: Opening or rendering a GLB must not execute embedded source (`TENON_generator.md` §Security).
  The consumer shall require explicit user action before execution, verify SHA-256, validate values, use the isolated profile for untrusted or unauthenticated source and keep the baked subtree on any failure.
  Fit: A malicious or unverified source is not executed without consent, and a failed rebuild leaves the previous subtree intact.

- `EXT-VERSIONING` — Versions the envelope, format and ABI independently.
  Rationale: New payload fields and new ABI kinds have different compatibility consequences (`TENON_generator.md` §Versioning).
  The extension shall keep envelope `version` and generator `formatVersion` independent, ignore unknown optional properties and require a new version for breaking payload or ABI changes.
  Fit: An older consumer ignores unknown optional fields and refuses an unknown format version instead of guessing.
