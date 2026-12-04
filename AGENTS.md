# AGENTS.md

## What this repository is

`tenon-generator-host` holds the specification and v1 implementation of a
standalone, embeddable TENON generator runtime. It also owns the canonical
`TENON_generator` glTF extension specification, its JSON schema and its example
payload.

`SPEC.md` is authoritative for the host. `TENON_generator.md` is authoritative
for the glTF extension. Implementation lives in `apps/`, `packages/`, `tools/`
and `docs/`; the v1 feature workflow is tracked under `changes/`. Do not deploy,
publish or operate a public host without explicit user approval.

## Rules

- Keep the specification and README consistent. If a decision changes, update
  the decision log and every affected section.
- Keep `TENON_generator.md`, its schema and its example canonical here. Other
  repositories reference them; do not copy the specification back into a
  consumer repository.
- Do not silently turn a proposed decision into an implemented one. The
  decision log marks items as `Proposed`; implementation starts only after the
  user accepts the relevant decisions.
- Do not add a host-side library registry, service-side source fetching, browser
  storage, a local runtime fallback, or `allow-same-origin` to the design.
  CDN import maps are allowed only through validated `generator.imports` under
  D-05/D-18; changing that security model requires a new decision and review.
- Do not treat a source SHA-256 as trust. It is integrity only; the embedder
  owns user consent.
- Keep the header-capable production/beta profile on a dedicated origin. A path
  on a shared origin is not an isolation boundary. The GitHub Pages deployment
  (`SPEC.md` §10.5) uses meta CSP plus the embedder iframe sandbox and does not
  claim dedicated-origin/header/allowlist isolation. Document its actual
  constraints.
- Record any stack, repository-layout, hosting-provider or package-boundary
  change in the decision log before writing code.
- Verify with `npm run build`, `npm test` and `npm run typecheck`; run the
  relevant browser e2e suite when changing host, execution, SDK or protocol
  behaviour.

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
