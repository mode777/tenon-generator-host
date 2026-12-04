# TENON Generator Host

> A standalone, embeddable browser runtime for TENON generators, plus the canonical `TENON_generator` glTF extension specification.

**Status:** v1 implementation complete in this repository: specification, M0 spike, host broker, execution realm, output validator, SDK, sample embedder, acceptance suite, deployment docs and a GitHub Pages deployment workflow. Chromium `131` is automated; Firefox/WebKit/Safari remain a documented residual risk. The host specification is Draft 0.1 (`SPEC.md`); the extension is a standalone draft and is not a Khronos-registered glTF extension (`TENON_generator.md`).

## Scope

- In: the host system specification, its security model, protocol, generator contract, client SDK contract, hosting and self-hosting requirements (`SPEC.md`).
- In: the v1 implementation under `apps/`, `packages/`, `tools/` and `docs/`.
- In: the canonical `TENON_generator` glTF 2.0 extension specification, JSON schema and example payload (`TENON_generator.md`, `TENON_generator.schema.json`, `TENON_generator.example.json`).
- In: the M0 specification and spike checklist that must answer the open questions before implementation (`SPEC.md` §15.1).
- Out: operating a public host, choosing a hosting provider or publishing a release. The feature history is archived under `changes/archive/`.
- Out: shipping a server-side/headless runner, a host-side library registry or local runtime fallback, a visible editor/playground in embedded mode, persistence, accounts or quotas (`SPEC.md` §§3.2-3.3).
- Out: applying generated results to a document, workspace access, file reads/writes or Exo SDK use inside the host (`SPEC.md` §3.2).
- Caveat: the reference host is static and browser-based. Server-side and headless-browser execution are operator-supplied options that must provide equivalent isolation and output validation (`SPEC.md` §3.3).

## Users

- Embedder developer (first: `exo-gltf`): needs a small SDK that runs a generator cross-origin, returns a validated GLB, and keeps consent and source acquisition in the embedder (`SPEC.md` §§11-12).
- Generator author: needs one documented source, runtime, ABI and parameter model that can rebuild a baked asset (`TENON_generator.md` §§Overview, Generator).
- Asset-pipeline/tooling implementer: needs a canonical payload, schema and example to export or inspect `TENON_generator` without executing it (`TENON_generator.md` §§Payload, Conformance).
- Host operator/self-hoster: needs a static build with documented headers, CORS, privacy behaviour and versioned assets (`SPEC.md` §§10, 13).
- glTF reviewer: needs a precise, testable extension draft that does not make the baked mesh unusable when ignored (`TENON_generator.md` §§Extension placement, Publishing and promotion).

## Goals

- A host specification precise enough to implement M1-M3 without re-deciding the security model (`SPEC.md` §§7-10, 15).
- Untrusted generator code executes only in an opaque origin with no storage or parent DOM access; its network is limited to HTTPS CDN modules and optional HTTPS fetch from the validated import map (`SPEC.md` §§7.3, 8.4).
- A warm host session can run the same generator repeatedly with fresh execution realms and transferred GLB output (`SPEC.md` §6.2, §9.4).
- One canonical `TENON_generator` specification, schema and example that consumers can reference instead of copying (`README.md`, `AGENTS.md`).
- `exo-gltf` integrates as the first consumer without changing its manifest permissions or losing its existing consent and output validation (`SPEC.md` §12).
- The M0 spike produces measurements that resolve or narrow the open questions before implementation (`SPEC.md` §15.1, §16).

## Non-goals

- Proving that a source SHA-256 makes a generator trusted; it is integrity only (`SPEC.md` §7.5).
- A host-side library registry, source rewriting, a local runtime fallback or host-side source fetching (`SPEC.md` §§3.2, 8.4).
- Hard CPU or memory isolation in the browser; those require process-level isolation such as a server-side sandbox, which the browser host does not provide (`SPEC.md` §7.6).
- Mobile-specific support; desktop browsers are the target (`SPEC.md` §3.2).
- Khronos ratification; the realistic `TENON_generator` target is vendor or multi-vendor status (`TENON_generator.md` §Publishing and promotion).

## Glossary

- Host / broker: the trusted static app served from the dedicated origin that validates protocol, source and output and owns execution isolation. It is not an editor (`SPEC.md` §4).
- Embedder: the trusted web app that creates the iframe, owns the user and consent, and uses the result (`SPEC.md` §4).
- Execution realm: the untrusted nested opaque-origin iframe that imports and runs generator code. It has no storage or parent DOM access and loads HTTPS CDN modules from the session import map (`SPEC.md` §4).
- Session: a host-side object holding one generator descriptor, runtime profile and import map; it can run many times (`SPEC.md` §4).
- Run: one invocation with a values object producing one GLB (`SPEC.md` §4).
- Runtime profile: an advertised library and ABI profile, v1 `three@0.180.0` plus `tenon-generator-v1`; the modules come from `generator.imports` (`SPEC.md` §4, §§8.2, 8.4).
- Source: generator ESM text plus SHA-256 and optional URL/origin metadata; the text is authoritative (`SPEC.md` §4, §8.1).
- Values: a parameter object containing only string, finite number or boolean values (`SPEC.md` §4).
- Result: a validated GLB plus stats, warnings and metadata (`SPEC.md` §4).
- `TENON_generator`: a provisional glTF extension on a generated asset's root node carrying the generator, parameters, ABI and provenance. It is not the glTF `asset.generator` string (`TENON_generator.md` §§Overview, Extension placement).
- Isolated profile: execution in a separate realm with serialized, validated output; required for untrusted or unauthenticated source (`TENON_generator.md` §Isolated profile).
- Trusted profile: same-realm execution after explicit consent for a source the host already trusts. It is not a security boundary (`TENON_generator.md` §Trusted profile).
