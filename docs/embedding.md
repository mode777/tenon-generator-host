# Embedding

The reference host is a static, cross-origin iframe that runs a `TENON_generator` ESM module and returns a validated GLB. Use `@tenon/sdk`; do not speak raw `postMessage` in application code.

This guide covers the browser iframe. A server-side or headless-browser runner is not shipped by this repository and must supply equivalent isolation; see `SPEC.md` §3.3.

## Host URL

```text
https://<dedicated-host-origin>/v1/embed.html
```

The host must be on a dedicated origin, not a path on the embedder origin or a shared multi-app origin.

## SDK

```ts
import { TenonHostClient, TenonError } from '@tenon/sdk';

const client = new TenonHostClient({
  src: 'https://generator.example/v1/embed.html',
});

const sourceText = await fetch('/generators/box.js').then((response) => response.text());
const sourceSha256 = await sha256Hex(sourceText); // @tenon/protocol

const session = await client.createSession({
  format: 'javascript-esm',
  formatVersion: 1,
  entry: 'entry',
  source: { text: sourceText, sha256: sourceSha256, kind: 'inline' },
  runtime: { name: 'three', version: '0.180.0' },
  imports: {
    three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
    'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
  },
  license: { name: 'Example' },
  provenance: { title: 'Example box' },
});

const result = await session.run([
  ['width', 2],
  ['height', 1],
]);
```

`createSession` returns a `TenonSession` with `run`, `cancel` and `dispose`. `client.dispose()` closes the port and removes the iframe. Source acquisition and user consent stay with the embedder; the SDK never fetches source or CDN modules.

## Import map

`imports` is required for `javascript-esm`. It is the authoritative HTML
Import Maps fragment for `three` and `three/addons/`:

- Values must be absolute `https://` URLs without credentials.
- No specific keys are required. Define every bare specifier the generator
  imports, including `three` and any addons it uses.
- A prefix key (for example `three/addons/`) must map to a URL ending in `/`.
- The host rejects `http:`, relative, `data:`, `blob:`, `javascript:`,
  credentialed, empty and oversized maps before execution.
- The host does not merge defaults and has no local runtime fallback.

Every `three` and `three/addons/` request goes from the opaque execution realm
to the supplied CDN. A missing module returns the stable `import` error naming
the failed specifier or URL.

`runtime.version` should match the three.js version the map provides. The host
accepts any well-formed `three` `0.x.y` version and echoes the declared
version/revision; `ready.runtimes` is the reference profile, not an exclusive
allowlist.

## Presets

`parameters.presets` is a partial map of values. If the user selects a value
that names a preset, for example a `colorway` selector, apply the preset to the
dependent controls before calling `run`. Sending the selector value together
with stale explicit colour values can override the preset and make the selector
appear to do nothing. The sample embedder demonstrates this behaviour with its
`box-colorway.glb` fixture.

## Consent

Show the host origin, source hash, runtime, licence, provenance and the CDN
origins from `imports` before the first run. The session exposes
`sourceSha256`, `runtime`, `license`, `provenance` and `warnings`. A source hash
is integrity, not trust; do not describe it as a reputation signal.

CDN modules are unverified and can change over time. They run in the same
sandbox as the generator and can exfiltrate source or values over HTTPS. Warn
users and do not send secrets to an untrusted generator. The sandbox still
blocks storage, the parent DOM, HTTP, workers, frames and forms.

## Embedder CSP

Allow the host origin in `frame-src`:

```text
Content-Security-Policy: frame-src https://generator.example;
```

The SDK sets `sandbox="allow-scripts"` on the iframe and never adds `allow-same-origin`. The host also self-sandboxes with its own CSP response header. The execution realm's CSP allows HTTPS CDN modules and `connect-src https: blob:` by design; the sandbox remains the boundary.

## Lifecycle

- One active run per session. Calling `run` while a run is active replaces the pending values; pending callers receive the latest run's result.
- `cancel()` cancels the active run; the session can run again.
- `dispose()` rejects later runs and releases the realm.
- Idle sessions expire; the SDK surfaces the resulting `session-expired` error.
- `TenonError` carries `code`, `retryable`, `requestId`, `runId` and `sessionId`.

## Debug

`debug: true` keeps the host iframe visible. `onDebug` receives only direction, message type and IDs; source text and values are never included.

## Web Component

```ts
import { defineTenonGenerator } from '@tenon/sdk/web-component';
defineTenonGenerator();
```

```html
<tenon-generator src="https://generator.example/v1/embed.html"></tenon-generator>
```

The element exposes `createSession`, `run`, `cancel` and `dispose`; removing it disposes its session and client.

## Self-hosting

Pass the self-hosted `v1/embed.html` URL as `src`. The embedder CSP must allow that origin. See [hosting](hosting.md).

## GitHub Pages deployment

The repository workflow deploys to Pages using the §10.5 profile (meta CSP plus the embedder iframe sandbox). GitHub Pages cannot send response headers, so this deployment does not claim dedicated-origin or response-header isolation; see [hosting](hosting.md#github-pages-deployment-profile).
