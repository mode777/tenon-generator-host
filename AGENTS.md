# AGENTS.md

## What this repository is

`tenon-generator-host` is a **specification-only** repository for a standalone,
embeddable TENON generator runtime. There is no implementation yet. It also owns
the canonical `TENON_generator` glTF extension specification, its JSON schema and
its example payload.

`SPEC.md` is authoritative for the host. `TENON_generator.md` is authoritative
for the glTF extension. Do not implement, scaffold, or deploy the host until the
user asks for implementation and the M0 spike has answered the open questions in
the specification.

## Rules

- Keep the specification and README consistent. If a decision changes, update
  the decision log and every affected section.
- Keep `TENON_generator.md`, its schema and its example canonical here. Other
  repositories reference them; do not copy the specification back into a
  consumer repository.
- Do not silently turn a proposed decision into an implemented one. The
  decision log marks items as `Proposed`; implementation starts only after the
  user accepts the relevant decisions.
- Do not add arbitrary library loading, service-side source fetching, browser
  storage, or `allow-same-origin` to the design. Those are deliberate
  exclusions; changing them requires a new decision and a security review.
- Do not treat a source SHA-256 as trust. It is integrity only; the embedder
  owns user consent.
- Keep the host on a dedicated origin. A path on a shared origin is not an
  isolation boundary.
- When implementation begins, record the chosen stack, repository layout,
  hosting provider, and package boundaries in the decision log before writing
  code.

## Related repositories

- `mode777/exo-gltf` — first consumer and current local sandbox.
- `mode777/tenon` — TENON authoring model.
- `mode777/exo-polyfork` — Polyfork `TENON_generator` exporter; references the
  canonical extension specification here.

## Nanospec docs

Read the [project](specs/project.md), [tech stack](specs/tech-stack.md) and
[memory](specs/memory.md) first; read other specs only when relevant.

- [Project](specs/project.md)
- [Tech stack](specs/tech-stack.md)
- [Memory](specs/memory.md)
- [Requirements](specs/requirements/)
- [System architecture](specs/architecture/system.md)
- [Module architecture](specs/architecture/)
- [Active changes](changes/)
- [Archived changes](changes/archive/)

Baseline specs are updated only through `nsx-init`, `nsx-explore` and
`nsx-sync`; `nsx-retro` may update `memory.md` only.
