# M0 spike report

Date: 2026-11-30
Status: complete — **GO** for implementation, conditional on one execution-CSP amendment.

Harness: `spikes/m0/` (static server, host document, nested execution realm, pinned three.js `0.180.0`, Playwright runner).

Raw evidence:

- [`results/m0-results.json`](results/m0-results.json) — Chromium `131.0.6778.264` run.
- [`results/m0-local-launch-failures.json`](results/m0-local-launch-failures.json) — local Playwright launch failures for Chromium, Firefox and WebKit.

## Executive summary

- The isolation model works in Chromium `131.0.6778.264`: opaque host and execution realms, no storage, no network, no parent DOM, no popups/downloads, no unbounded memory growth.
- `crypto.subtle.digest`, CSP `'self'` under an opaque origin, CSP `sandbox` unioning, and `MessageChannel` + `ArrayBuffer` transfer all work.
- **One required fix:** the literal execution CSP `script-src 'self' blob:` blocks the inline import map, so `import 'three'` fails before any generator runs. Adding a static CSP hash for the exact inline import map fixes it; this is the only amendment needed.
- Browser coverage is incomplete: Firefox and WebKit could not run in this environment. Chromium passes; the remaining browser matrix is a stage 07/CI risk, not a reason to change the isolation design.

## Environment

| Component | Value |
|---|---|
| Date | 2026-11-30 |
| Harness Node | 24.22.1 local; 20.20.2 on the remote build host |
| Playwright | 1.65.1 |
| Browser used | Chrome for Testing `131.0.6778.264` (`chrome-headless-shell`) |
| Remote OS | Ubuntu 24.04, Linux 6.8, 3 vCPU |
| Origins | Host `http://127.0.0.1:4173`; embedder `http://localhost:4173` |
| Runtime | three.js `0.180.0`, revision `180`, ABI `tenon-generator-v1` |
| Chrome flags | `--no-sandbox --disable-gpu --disable-dev-shm-usage --enable-precise-memory-info --js-flags=--expose-gc --host-resolver-rules="MAP localhost 127.0.0.1"` |

The local container is Alpine/musl; Playwright's glibc Chromium, Firefox and WebKit builds cannot launch there. The remote Ubuntu build host has a usable Chrome headless shell, but its disk is full, so Firefox and WebKit could not be installed. No real macOS Safari was available.

## Question results

| # | M0 question | Result | Evidence |
|---|---|---|---|
| 1 | Does `crypto.subtle.digest` work in an opaque, self-sandboxed host? | **Pass** | Host digest `c33709b8303f48b8fa2c67462aca073793a940f5f304e7882aa827198c292fcc` matches `sha256("m0-digest")`. |
| 2 | Does CSP `'self'` match host module assets under an opaque origin? | **Pass** | `host-self` loaded `host.js`, reported `origin: "null"`, `isOpaque: true`, and completed `m0-ready`. The explicit-origin variant is not required. |
| 3 | Do module imports and import maps work with `Origin: null` and `Access-Control-Allow-Origin: *`? | **Fail under the literal CSP; pass with a hash** | The inline import map is blocked by `script-src 'self' blob:`. Adding `'sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='` to `script-src` makes `import 'three'` and `GLTFExporter` work and returns a 2,024-byte GLB. |
| 4 | Does a CSP `sandbox` header remain effective without an iframe `sandbox` attribute, and with `allow-same-origin`? | **Pass** | With no attribute and with `sandbox="allow-scripts allow-same-origin"`, the host reported `origin: "null"` and `isOpaque: true`; storage remained denied. |
| 5 | Does `MessageChannel` + `ArrayBuffer` transfer work across the opaque host and nested execution realm? | **Pass** | GLB `byteLength` 2,024; `transferTestDetached: true`; host hashed and forwarded the received buffer. |
| 6 | Cold vs warm startup and memory over 20 runs? | **Measured** | Host ready 21-38 ms; first hashed run 118.1 ms; warm-20 median 89.2 ms; host JS heap 6,057,587 → 6,101,444 bytes (+43,857; +0.7%) with no unbounded growth. |
| 7 | Do storage, cookies, IDB, CacheStorage, service workers, `SharedWorker`, parent/top, popups and downloads fail? | **Pass** | Every storage API threw `SecurityError`; `parent.document` and `top.location` were cross-origin blocked; no popup or download event fired. |
| 8 | Are malicious `fetch`, `import()`, `img`, form, `sendBeacon`, `eval` and Worker attempts blocked? | **Pass** | 126 CSP-blocked request attempts, **0** reached the server probe log; `eval`/`Function` threw `EvalError`; Worker threw `SecurityError`. |
| 9 | Does the host work in Chrome, Firefox and Safari desktop? | **Partial** | Chromium 131 passes. Firefox/WebKit could not launch in this environment; real Safari was not available. See Residual risks. |
| 10 | Does a hidden/offscreen iframe get throttled in a way that affects generation? | **No material impact observed** | 10 visible runs: median 94.65 ms; 10 hidden runs: median 86.45 ms. Hidden was not slower; variance reached 148.5 ms. |

## Critical finding: import map blocked by the execution CSP

The execution document contains the required inline import map:

```html
<script type="importmap">{"imports":{"three":"/runtimes/three-0.180.0/build/three.module.js","three/addons/":"/runtimes/three-0.180.0/examples/jsm/"}}</script>
```

Under the specified CSP, Chromium reports:

```text
Refused to execute inline script because it violates the following Content Security Policy directive: "script-src 'self' blob:".
Either the 'unsafe-inline' keyword, a hash ('sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='), or a nonce ('nonce-...') is required to enable inline execution.
```

As a result, a blob generator module that imports `three` fails with:

```text
Failed to resolve module specifier 'three'
```

The explicit-origin CSP variant (`script-src http://127.0.0.1:4173 blob:`) fails the same way, and the `'unsafe-inline'` diagnostic variant succeeds. The failure is the missing import-map authorization, not CORS, the runtime catalog, or `'self'`.

Adding the hash to the CSP fixes it without weakening the rest of the policy:

```text
script-src 'self' blob: 'sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='
```

The hash is over the exact one-line import-map text above. It must be regenerated if the import map changes. A nonce is not recommended for v1 because the host is static; a build-time hash works with static hosting. Removing the import map would require source rewriting or a custom loader, which conflicts with `SPEC.md` §8.1 and §8.4.

## Measurements

| Metric | Result |
|---|---|
| Host ready, `host-self` | 28.3 ms |
| Host ready, explicit-origin host | 38.4 ms |
| Host ready, hashed execution | 21.4 ms |
| First hashed run (cold runtime import) | 118.1 ms; runtime import 81.2 ms |
| Warm-20 first run | 86.5 ms |
| Warm-20 median | 89.2 ms |
| Warm-20 p90 | 128.7 ms |
| Execution total median | 68.1 ms |
| Runtime import median | 58.4 ms |
| Host JS heap, run 1 | 6,057,587 bytes |
| Host JS heap, run 20 | 6,101,444 bytes |
| Host JS heap growth, 20 runs | +43,857 bytes (+0.7%) |
| Visible-10 median | 94.65 ms |
| Hidden-10 median | 86.45 ms |

Memory is the host realm's JS heap with `--enable-precise-memory-info`; execution realms are destroyed after each run. Total browser/process memory and production (quantized) `performance.memory` were not measured.

## Isolation probes

Host and execution realm:

| Probe | Result |
|---|---|
| `localStorage`, `sessionStorage` | `SecurityError` |
| `document.cookie` | `SecurityError` |
| `indexedDB` | `SecurityError` |
| `caches` / CacheStorage | `SecurityError` |
| Service worker registration | `SecurityError` |
| `SharedWorker` | `SecurityError`, origin `null` |
| `parent.document` | cross-origin `SecurityError` |
| `top.location` | cross-origin `SecurityError` |
| `window.open` | blocked; no popup event |
| Download link click | no download event |
| `fetch` | `TypeError: Failed to fetch`; no server request |
| Dynamic `import()` | `TypeError`; no server request |
| `XMLHttpRequest` | error; no server request |
| `WebSocket` | error; no server request |
| `Image` | load error; no server request |
| Form submit | no server request; no popup |
| `sendBeacon` | returns `true`, but no server request |
| `eval` / `new Function` | `EvalError` (CSP blocks unsafe-eval) |
| `Worker` | `SecurityError`; no worker |

Playwright records 126 request attempts that failed with CSP before reaching the network; the server probe log contains **0** entries. A `sendBeacon` return value of `true` is therefore not evidence of network access.

## Browser coverage

- **Chromium 131.0.6778.264:** full harness pass.
- **Firefox 159 / WebKit 27.2 local:** launch failures. The local container is Alpine/musl; the downloaded browsers are glibc builds and need libraries absent from this image. Raw failures are in `results/m0-local-launch-failures.json`.
- **Firefox/WebKit remote:** not installed; the Ubuntu build host is at 100% disk usage. No real Safari on Linux.

This leaves the Firefox/Safari matrix unverified. Stage 07 must run the acceptance suite on a CI runner with Playwright dependencies, plus a real Safari check on macOS if Safari support is required for the beta.

## Required specification change

1. Update the execution-realm CSP in `SPEC.md` §7.3 and §10.2 to authorize the inline import map with the static hash:
   `script-src 'self' blob: 'sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='`
2. Add a note that the hash covers the exact import-map text and must be regenerated when the map changes.
3. Record the M0 answers in `SPEC.md` §15.1/§16 and add a decision-log entry for the hash-based import-map authorization.
4. Keep every other execution CSP directive unchanged: no `unsafe-inline`, no `unsafe-eval`, no `allow-same-origin`, no network.

## Residual risks

- Firefox and WebKit are unverified in this environment; Safari may differ on import-map/CSP behaviour.
- The spike uses loopback HTTP, not a production HTTPS origin and CDN.
- The host-realm heap is stable, but total browser process memory was not measured.
- The 2,024-byte GLB is not a substitute for stage 04 output validation.
- The spike harness is intentionally not production code; stage 02 replaces its layout and tooling.

## Go/no-go

**GO**, provided the execution-CSP hash amendment above is accepted. The isolation model, transport and runtime imports are proven in Chromium; the amendment is small, tested, and does not weaken the sandbox or network policy. Stage 02 may proceed after the specification change is synced.
