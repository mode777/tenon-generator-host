# Hosting and integration requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `DEPLOY-STATIC` — Deploys as a static HTTPS site on a dedicated origin.
  Rationale: No backend is required for v1, a dedicated origin is the isolation boundary, and server-side/headless execution is an operator-supplied profile (`SPEC.md` §§3.3, 10.1, 13; D-01, D-02).
  The host shall be deployable as a static HTTPS site on a dedicated origin with no backend, and the same build shall be deployable under another origin.
  Fit: The self-hosted build works under a different origin and base path (`SPEC.md` §14.12).

- `DEPLOY-HEADERS` — Sends the required security headers.
  Rationale: CSP `sandbox` and `frame-ancestors` are header-only and are the self-sandboxing mechanism (`SPEC.md` §10.2).
  The host and execution documents shall send the CSP, `Referrer-Policy`, `X-Content-Type-Options` and `Permissions-Policy` headers in `SPEC.md` §10.2; the execution CSP shall allow HTTPS CDN modules, `blob:` source modules and `'unsafe-inline'` for the dynamic import map, and the execution entry/chunks should allow cross-origin module imports.
  Fit: A header audit shows every required directive, the host remains opaque without an iframe `sandbox` attribute and the execution realm loads CDN modules (`SPEC.md` §§14.8, 14.15).

- `DEPLOY-CACHE` — Keeps HTML fresh and assets immutable.
  Rationale: A pinned version path must not change behaviour, while assets can be cached aggressively (`SPEC.md` §10.3).
  The host shall serve HTML with `no-cache` or a short cache, immutable content-hashed assets with a long cache, the fixed-name execution entry/bootstrap with `no-cache`, no service worker in embedded mode and versioned paths, and should publish a build manifest or hash.
  Fit: Cache headers and paths match the policy, no runtime files appear in the manifest, and a pinned path does not change after deployment (`SPEC.md` §§10.3, 14.10).

- `DEPLOY-PRIVACY` — Does not handle generator data as a data controller.
  Rationale: Source and values can be sensitive; static hosting and CDNs may still log requests (`SPEC.md` §10.4).
  The host shall not log, persist or transmit source, values, GLB or metadata, and shall not use third-party analytics in the execution path. It shall disclose that CDN requests go directly to the import-map origins.
  Fit: Network and log inspection shows no source/values/GLB in host-controlled telemetry, and documentation discloses CDN request visibility (`SPEC.md` §10.4).

- `EXO-INTEGRATION` — Integrates `exo-gltf` without changing its permissions.
  Rationale: `exo-gltf` is the first consumer and must keep its existing consent, source verification and output validation (`SPEC.md` §12).
  The `exo-gltf` plugin shall consume the SDK, keep its consent UI and source verification, revalidate output before preview or apply, scope sessions to the generator panel, respect the 20-handler-frame limit and keep its manifest permissions unchanged.
  Fit: The plugin completes a host-backed run, disposes on panel close or file change and passes its existing manifest review (`SPEC.md` §12).

- `SELF-HOST` — Supports configuration without a backend.
  Rationale: Sensitive source/values and offline environments need a self-hosted deployment (`SPEC.md` §13).
  The self-hosted build shall support configuration of base path, allowed embedder origins, limits, branding and an optional CDN-origin allowlist without a backend; it shall ship no runtime catalog.
  Fit: A self-hosted deployment changes origin and base path without code changes and loads modules from the generator import map (`SPEC.md` §§13, 14.12, 14.15).
