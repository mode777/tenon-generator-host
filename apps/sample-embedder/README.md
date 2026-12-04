# Sample embedder

Second-origin acceptance surface for the host. It owns source acquisition and
consent display; the host runs the generator.

## What it does

- Loads a GLB URL (default `generators/box.glb`) and reads the
  `TENON_generator` extension from a node.
- Uses the extension's `generator.source` inline, or fetches
  `generator.url` and verifies `generator.sha256`.
- Passes `generator.imports` and `generator.runtime` to `createSession`.
- Builds controls from `parameters.schema`, initialised from
  `parameters.values` and descriptor defaults.
- When a select value matches a `parameters.presets` entry, applies that preset
  to the dependent controls (for example a `colorway` selector updating the
  colour fields).
- Runs through `@tenon/sdk`, previews the result and reports consent metadata,
  including the CDN origins from the import map.

The `?glb=` query parameter selects the initial asset, for example:

```text
http://localhost:4181/?glb=generators/box.glb
```

## Fixtures

- `public/generators/box.glb` — inline source, `three@0.180.0`.
- `public/generators/box-url.glb` — source fetched from `box.js`, then hashed.
- `public/generators/box-0181.glb` — inline source with a
  `three@0.181.0` import map.
- `public/generators/box-textured.glb` — baked asset with an embedded PNG
  texture; exercises `connect-src blob:` in the preview.

Regenerate them with:

```sh
npm run fixture -w @tenon/sample-embedder
```

## Commands

```sh
npm run dev -w @tenon/sample-embedder
npm run build -w @tenon/sample-embedder
npm run test:e2e -w @tenon/sample-embedder
```
