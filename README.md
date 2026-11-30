# tenon-generator-host

Standalone, embeddable TENON generator runtime and the canonical `TENON_generator` glTF extension specification.

**Status:** v1 implementation with the host broker, execution realm, output validator, client SDK, sample embedder and self-host/deployment documentation. Chromium `131` passes the automated browser suites; Firefox/WebKit/Safari verification remains a documented gap.

The host is a public, static web application that runs `TENON_generator` JavaScript modules in an opaque-origin sandbox and returns binary glTF (GLB). Embedders use it through an invisible cross-origin iframe and a versioned `MessageChannel` protocol. A host instance can run one generator once, or keep a session and run the same generator with new parameter values repeatedly.

It is a runtime, not an editor. It does not read or write workspaces, does not own consent UI, does not persist data, and does not mutate glTF documents.

The repository also owns the canonical `TENON_generator` glTF extension specification, its JSON schema and its example payload.

## Quick start

```sh
npm install
npm run build
npm run serve:host
```

The host entry is then `http://127.0.0.1:4180/v1/embed.html`.

For the sample embedder, run the host above and:

```sh
npm run dev -w @tenon/sample-embedder
```

The sample fetches and hashes its generator on the sample origin, displays consent metadata, runs through `@tenon/sdk` and renders the returned GLB. It is a test/demo surface, not the embedder product.

## GitHub Pages demo

`.github/workflows/pages.yml` builds the host and sample with the Pages base
path and deploys them as a public demo. GitHub Pages cannot send response
headers, so this uses the non-production [§10.5 demo profile](SPEC.md#105-github-pages-demo-profile):
meta CSPs plus the embedder iframe sandbox, with no dedicated-origin,
`frame-ancestors` or allowlist guarantees. Do not use it for sensitive source,
values or credentials.

## Development

```sh
npm run build       # packages, host production build, sample build
npm test            # unit tests
npm run typecheck   # TypeScript checks
```

Browser e2e suites (Playwright; use `TENON_CDP_URL` when the local image cannot launch Chromium):

```sh
npm run test:e2e           # execution realm
npm run test:e2e:broker    # host broker
npm run test:e2e:sdk       # client SDK + Web Component
npm run test:e2e:sample    # sample embedder + acceptance probes
npm run test:e2e:selfhost  # /tenon/ base-path deployment and headers
```

## Documents

- [System specification](SPEC.md)
- [TENON_generator extension specification](TENON_generator.md) — canonical glTF 2.0 payload and parameter format
- [Extension JSON schema](TENON_generator.schema.json)
- [Extension example payload](TENON_generator.example.json)
- [Embedding guide](docs/embedding.md)
- [Hosting and headers](docs/hosting.md)
- [Protocol and error reference](docs/protocol.md)
- [Agent guidance](AGENTS.md)
- [v1 implementation history](changes/archive/20261130-1738-change-host-v1/) — the completed feature and its eight synced stages.

## Related repositories

- [`mode777/exo-gltf`](https://github.com/mode777/exo-gltf) — first consumer; current local TENON sandbox and validator.
- [`mode777/tenon`](https://github.com/mode777/tenon) — TENON authoring model and generator definitions.
- [`mode777/exo-polyfork`](https://github.com/mode777/exo-polyfork) — Polyfork asset browser and `TENON_generator` exporter.

## M0 evidence

The pre-implementation M0 spike and measurements remain in [`spikes/m0/`](spikes/m0/), including the import-map/CSP finding that led to the execution-realm hash.
