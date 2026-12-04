# Client SDK requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `SDK-IFRAME` — Owns the iframe and port lifecycle.
  Rationale: Embedders should not reimplement sandbox attributes or port transfer (`SPEC.md` §11).
  The SDK shall create and remove the host iframe with `sandbox="allow-scripts"`, transfer the `MessagePort` and clean up the port and iframe on dispose or removal.
  Fit: The sample embedder never calls `postMessage` directly and the iframe is removed on dispose (`SPEC.md` §§11, 14.1).

- `SDK-HANDSHAKE` — Fails cleanly when the host does not become ready.
  Rationale: A missing or blocked host must not leave a dangling iframe or pending promise (`SPEC.md` §§9.2, 11).
  The SDK shall time out the handshake, validate the nonce and remove the iframe on failure.
  Fit: A blocked host origin produces a typed timeout error and no leftover iframe (`SPEC.md` §14.9).

- `SDK-API` — Exposes the session API, not raw messaging.
  Rationale: One small public API keeps the protocol an implementation detail (`SPEC.md` §11; D-08).
  The SDK shall expose `createSession`, `run`, `cancel` and `dispose`.
  Fit: A sample embedder can complete a run using only the documented API (`SPEC.md` §14.1).

- `SDK-COALESCE` — Coalesces rapid runs to the latest values.
  Rationale: Parameter sliders can emit updates faster than a run completes (`SPEC.md` §§9.4, 11).
  The SDK should allow one active run per session and coalesce requests made while a run is active to the latest values.
  Fit: Rapid updates produce at most one active run and a final result for the latest values (`SPEC.md` §14.2).

- `SDK-LIFECYCLE` — Rejects pending work and maps errors.
  Rationale: Disposing a session must not leave unresolved promises or leak host state (`SPEC.md` §11).
  The SDK shall reject pending runs on dispose or iframe removal and map host error codes to typed errors.
  Fit: Dispose during a run rejects the pending run and subsequent calls fail with a typed error (`SPEC.md` §11).

- `SDK-CONSENT` — Exposes metadata for the embedder's consent UI.
  Rationale: The embedder owns consent and must disclose the host origin, source hash, runtime, licence, provenance and CDN origins (`SPEC.md` §§7.5, 12).
  The SDK shall expose source hash, runtime, licence and provenance metadata, accept and validate the required generator import map, provide the CDN origins for display and document the host origin and CDN disclosure.
  Fit: The `exo-gltf` consent UI can render the metadata and CDN origins before the first run (`SPEC.md` §§11-12, 14.15).

- `SDK-CONFIG` — Supports self-hosting and safe debugging.
  Rationale: A self-hosted host uses a different origin, and debugging must not leak source or values by default (`SPEC.md` §11).
  The SDK should support a configurable host `src` and a debug mode that does not expose source or values by default, and it shall not fetch source or CDN modules unless explicitly asked.
  Fit: The SDK works against a self-hosted origin, and debug logs omit source/values by default (`SPEC.md` §§11, 14.12).

- `SDK-IMPORTS` — Types and surfaces the required import map.
  Rationale: Embedders must construct a valid CDN map and often want to show its origins (`SPEC.md` §§8.4, 11).
  The SDK shall export the `GeneratorDescriptor` type including required `imports`, validate the map through `@tenon/protocol` before sending `createSession` and expose an `importOrigins` helper.
  Fit: An embedder can type, validate and display a CDN import map without duplicating protocol rules (`SPEC.md` §§11, 14.15).

- `SDK-EMBED-CSP` — Documents the embedder's CSP requirement.
  Rationale: An embedder with a strict `frame-src` must allow the host origin or fail clearly (`SPEC.md` §14.9).
  The SDK documentation shall state the required `frame-src`/CSP configuration and the expected failure when the host origin is not allowed.
  Fit: The sample embedder documents the directive and shows a clear error when it is missing (`SPEC.md` §§11, 14.9, 14.14).
