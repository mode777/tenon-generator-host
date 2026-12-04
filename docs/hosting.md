# Hosting

## Build

```sh
npm install
npm run build
```

The production host is `apps/host/dist/`:

- `v1/embed.html` — host document
- `v1/execution.html` — execution realm
- `v1/execution-bootstrap.js` — classic script; installs the per-session import map
- `v1/execution-main.js` — fixed-name execution entry
- `assets/` — content-hashed host JavaScript
- `build-manifest.json` — file sizes and SHA-256 hashes

There is no `runtimes/` directory. The host ships no three.js files, and the
build manifest contains no runtime hashes. Every `three` and `three/addons/`
module comes from the CDN URLs in the generator's `imports` map.

The production build deliberately excludes the execution/broker/SDK test harness pages. `npm run build:test -w @tenon/host` includes them for local verification.

## Server-side and headless execution

The build in this repository is a static browser host; it does not include a
server-side or headless-browser runner. Running the generator contract outside
a browser does not inherit the CSP/sandbox protections in `SPEC.md` §7. Such a
deployment must supply equivalent process, network and resource isolation and
validate the GLB before use (`SPEC.md` §3.3).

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
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' blob: https: 'unsafe-inline'; img-src blob: data:; style-src 'none'; connect-src https: blob:; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; media-src 'none'; font-src 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

The execution realm deliberately allows HTTPS scripts and `connect-src https:
blob:` so CDN modules, optional generator fetches and in-memory embedded
textures work. `'unsafe-inline'` authorizes the per-session import map; the map
must be installed before the first module resolution. The opaque sandbox (`sandbox allow-scripts`, no
`allow-same-origin`) remains the storage/DOM boundary. CDN modules are
unverified and can change or exfiltrate data over HTTPS; see `SPEC.md` §7.3 and
D-18.

`frame-ancestors` is header-only. For a beta, replace `*` with the embedder allowlist. GitHub Pages cannot set these headers; use a header-capable host or self-host.

## CORS and cache

- `v1/execution-main.js`, `v1/execution-bootstrap.js` and the hashed `assets/` chunks should send `Access-Control-Allow-Origin: *` so module imports work from the opaque execution origin.
- `v1/execution-main.js` and `v1/execution-bootstrap.js` are fixed-name files and must be served `no-cache`.
- Hashed `assets/` files: immutable long cache.
- HTML: `no-cache` or a short cache.
- Do not add a service worker to embedded mode.
- The CDN must serve CORS-enabled JavaScript modules with the correct MIME type; the host does not proxy or cache CDN responses.

`tools/serve-host.mjs` implements this policy for local/self-host verification.

## Import maps

`createSession` requires `generator.imports` for `javascript-esm`. It must be
non-empty, and every value must be an absolute `https://` URL without
credentials. No specific keys are required: define every bare specifier the
generator imports, including `three` and any addons it uses. The map is limited
to 32 entries; keys are at most 256 characters and URLs at most 2048
characters. The host does not merge defaults and does not fall back to a local
runtime.

The sample embedder uses:

```json
{
  "three": "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/"
}
```

Show the resolved CDN origins in consent before the first run.

## Base path

Build and serve under a prefix with the same value:

```sh
TENON_BASE=/tenon/ TENON_OUT_DIR=dist-selfhost npm run build -w @tenon/host
TENON_HOST_DIR=apps/host/dist-selfhost TENON_BASE_PATH=/tenon/ TENON_PORT=4180 npm run serve:host
```

The host entry becomes `http://127.0.0.1:4180/tenon/v1/embed.html`. The
execution iframe and the fixed-name execution entry resolve under the same
prefix. `test:e2e:selfhost` builds and verifies a `/tenon/` deployment.

## Dedicated origin

Serve the host from its own origin. A path on the embedder origin or on a shared multi-app origin is not an isolation boundary; `localStorage` and cookies are origin-scoped, not path-scoped.

## Allowlist

For a beta, set `TENON_FRAME_ANCESTORS` to the embedder origins, or configure the equivalent header at the CDN. A public any-generator host is a code-execution endpoint; plan abuse controls before opening it broadly.

## Privacy

The host must not log, persist or transmit source, values, GLB or metadata, and must not use third-party analytics in the execution path. Static hosting/CDNs may still log IP, URL and referrer; document that in the operator's privacy policy.

Generators also load modules directly from the CDN origins in their import map.
The CDN origin sees the user's IP, the requested module URLs and any data a
malicious CDN module chooses to send over HTTPS. The host does not proxy those
requests and cannot verify CDN bytes.

## GitHub Pages deployment profile

`.github/workflows/pages.yml` builds the host and sample for a project Pages
path and deploys `_site/` with `actions/deploy-pages`. Enable Pages with
**Source: GitHub Actions** in the repository settings.

This uses `SPEC.md` §10.5:

- GitHub Pages cannot send CSP, `frame-ancestors`, `X-Content-Type-Options` or
  `Permissions-Policy` headers.
- Project Pages share `*.github.io`; the host is not on a dedicated origin.
- The host and execution documents carry meta CSPs for the enforceable
  directives; `sandbox` and `frame-ancestors` cannot be set in meta.
- The SDK/embedder sets `sandbox="allow-scripts"`; the host ignores top-level
  `host-init`.
- The deployment does not claim dedicated-origin or response-header isolation.
  Deployments that require those guarantees must use a header-capable origin.
- The deployment has no local runtime; it uses the same CDN import-map path as
  a header-capable deployment.

The workflow derives the Pages base path from `actions/configure-pages`; a
custom domain or a different base path changes the generated URLs and should be
verified with the same build commands locally.

## Verification

- `npm run test:e2e:sample` — sample embedder, UI preview, ConvexGeometry/CDN checks, isolation probes, 10/20-run series.
- `npm run test:e2e:selfhost` — `/tenon/` build, headers, CORS, no runtime directory and a real run.
- `npm run test:e2e:broker`, `npm run test:e2e:sdk`, `npm run test:e2e` — broker, SDK and execution suites.
