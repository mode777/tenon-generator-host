# tenon-generator-host

Specification for a standalone, embeddable TENON generator runtime.

**Status:** specification only. No implementation yet.

The host is a public, static web application that runs `TENON_generator`
JavaScript modules in an opaque-origin sandbox and returns binary glTF (GLB).
Embedders use it through an invisible cross-origin iframe and a versioned
`MessageChannel` protocol. A host instance can run one generator once, or keep
a session and run the same generator with new parameter values repeatedly.

It is a runtime, not an editor. It does not read or write workspaces, does not
own consent UI, does not persist data, and does not mutate glTF documents.

The repository also owns the canonical `TENON_generator` glTF extension
specification, its JSON schema and its example payload.

## Documents

- [System specification](SPEC.md)
- [TENON_generator extension specification](TENON_generator.md) — canonical
  glTF 2.0 payload and parameter format
- [Extension JSON schema](TENON_generator.schema.json)
- [Extension example payload](TENON_generator.example.json)
- [Agent guidance](AGENTS.md)

## Related repositories

- [`mode777/exo-gltf`](https://github.com/mode777/exo-gltf) — first consumer;
  current local TENON sandbox and validator.
- [`mode777/tenon`](https://github.com/mode777/tenon) — TENON authoring model
  and generator definitions.
- [`mode777/exo-polyfork`](https://github.com/mode777/exo-polyfork) — Polyfork
  asset browser and `TENON_generator` exporter.

## Next step

The specification defines M0: a cross-origin sandbox/CSP/`MessageChannel`
spike and the measurements needed before implementation starts.
