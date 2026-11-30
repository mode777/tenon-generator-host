# Embedding

The host is a static, cross-origin iframe that runs a `TENON_generator` ESM module and returns a validated GLB. Use `@tenon/sdk`; do not speak raw `postMessage` in application code.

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
  license: { name: 'Example' },
  provenance: { title: 'Example box' },
});

const result = await session.run([
  ['width', 2],
  ['height', 1],
]);
```

`createSession` returns a `TenonSession` with `run`, `cancel` and `dispose`. `client.dispose()` closes the port and removes the iframe. Source acquisition and user consent stay with the embedder; the SDK never fetches source.

## Consent

Show the host origin, source hash, runtime, licence and provenance before the first run. The session exposes `sourceSha256`, `runtime`, `license`, `provenance` and `warnings`. A source hash is integrity, not trust; do not describe it as a reputation signal.

## Embedder CSP

Allow the host origin in `frame-src`:

```text
Content-Security-Policy: frame-src https://generator.example;
```

The SDK sets `sandbox="allow-scripts"` on the iframe and never adds `allow-same-origin`. The host also self-sandboxes with its own CSP response header.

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

## GitHub Pages demo

The repository workflow deploys a non-production demo to Pages using the §10.5 profile (meta CSP plus the embedder iframe sandbox). Do not use it for sensitive source, values or credentials; see [hosting](hosting.md#github-pages-demo-profile).
