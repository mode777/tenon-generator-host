# Hosting

## Build

```sh
npm install
npm run build
```

The production host is `apps/host/dist/`:

- `v1/embed.html` — host document
- `v1/execution.html` — execution realm
- `assets/` — content-hashed host JavaScript
- `runtimes/three-0.180.0/` — pinned three.js runtime and manifest
- `build-manifest.json` — file sizes and SHA-256 hashes

The production build deliberately excludes the execution/broker/SDK test harness pages. `npm run build:test -w @tenon/host` includes them for local verification.

## Serve locally

```sh
npm run serve:host
```

Environment:

| Variable | Default | Meaning |
|---|---|---|
| `TENON_HOST_DIR` | `apps/host/dist` | Static build directory |
| `TENON_PORT` | `4180` | Listen port |
| `TENON_BASE_PATH` | `/` | URL prefix, matching the Vite base |
| `TENON_FRAME_ANCESTORS` | `*` | `frame-ancestors` allowlist for a beta |

## Required headers

Host document (`/v1/embed.html`):

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' blob:; img-src 'none'; style-src 'none'; connect-src 'none'; frame-src 'self' blob:; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; media-src 'none'; font-src 'none'; frame-ancestors *
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
```

Execution realm (`/v1/execution.html`):

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' blob: 'sha256-5680tsUJeAN6copbNM40/OHyhv4Y8Huhhg+c6AdDQ84='; img-src blob: data:; style-src 'none'; connect-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; media-src 'none'; font-src 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

The execution hash covers the exact relative import map in `apps/host/v1/execution.html`. `apps/host/scripts/copy-runtime.mjs` verifies it during the build. If the import map changes, regenerate the hash in `apps/host/security-policy.mjs` and `SPEC.md` §§7.3/10.2.

`frame-ancestors` is header-only. For a beta, replace `*` with the embedder allowlist. GitHub Pages cannot set these headers; use a header-capable host or self-host.

## CORS and cache

- Runtime and asset responses should send `Access-Control-Allow-Origin: *` so module imports work from the opaque execution origin.
- Send `Cross-Origin-Resource-Policy: cross-origin` if an embedder uses COEP.
- HTML: `no-cache` or a short cache.
- Content-hashed assets and runtime files: immutable long cache.
- Do not add a service worker to embedded mode.

`tools/serve-host.mjs` implements this policy for local/self-host verification.

## Base path

Build and serve under a prefix with the same value:

```sh
TENON_BASE=/tenon/ TENON_OUT_DIR=dist-selfhost npm run build -w @tenon/host
TENON_HOST_DIR=apps/host/dist-selfhost TENON_BASE_PATH=/tenon/ TENON_PORT=4180 npm run serve:host
```

The host entry becomes `http://127.0.0.1:4180/tenon/v1/embed.html`. The execution iframe and relative import map resolve under the same prefix. `test:e2e:selfhost` builds and verifies a `/tenon/` deployment.

## Dedicated origin

Serve the host from its own origin. A path on the embedder origin or on a shared multi-app origin is not an isolation boundary; `localStorage` and cookies are origin-scoped, not path-scoped.

## Allowlist

For a beta, set `TENON_FRAME_ANCESTORS` to the embedder origins, or configure the equivalent header at the CDN. A public any-generator host is a code-execution endpoint; plan abuse controls before opening it broadly.

## Privacy

The host must not log, persist or transmit source, values, GLB or metadata, and must not use third-party analytics in the execution path. Static hosting/CDNs may still log IP, URL and referrer; document that in the operator's privacy policy.

## GitHub Pages demo profile

`.github/workflows/pages.yml` builds the host and sample for a project Pages
path and deploys `_site/` with `actions/deploy-pages`. Enable Pages with
**Source: GitHub Actions** in the repository settings.

This uses `SPEC.md` §10.5, not the production profile:

- GitHub Pages cannot send CSP, `frame-ancestors`, `X-Content-Type-Options` or
  `Permissions-Policy` headers.
- Project Pages share `*.github.io`; the host is not on a dedicated origin.
- The host and execution documents carry meta CSPs for the enforceable
  directives; `sandbox` and `frame-ancestors` cannot be set in meta.
- The SDK/embedder sets `sandbox="allow-scripts"`; the host ignores top-level
  `host-init`.
- The page is a public demo. Do not use it for sensitive source, values or
  credentials, and do not claim dedicated-origin/allowlist guarantees.

The workflow derives the Pages base path from `actions/configure-pages`; a
custom domain or a different base path changes the generated URLs and should be
verified with the same build commands locally.

## Verification

- `npm run test:e2e:sample` — sample embedder, UI preview, isolation probes, 10/20-run series.
- `npm run test:e2e:selfhost` — `/tenon/` build, headers, CORS and a real run.
- `npm run test:e2e:broker`, `npm run test:e2e:sdk`, `npm run test:e2e` — broker, SDK and execution suites.
