# TENON Generator Host — System Specification

**Status:** Draft 0.1
**Date:** 2026-11-30
**Repository:** <https://github.com/mode777/tenon-generator-host>
**Related:** `exo-gltf` D-17/D-19, `tenon` generator model,
`exo-polyfork` `TENON_generator` exporter; canonical extension specification:
[TENON_generator.md](TENON_generator.md)

## 1. Summary

The TENON Generator Host ("the host") is a standalone, publicly hostable web
application that executes a `TENON_generator` JavaScript ESM module with a
parameter object and returns a binary glTF (GLB). Embedders use it through an
invisible cross-origin iframe and a versioned `MessageChannel` protocol. A host
instance can run one generator once, or keep a session and run the same
generator with new parameter values repeatedly.

The host is a runtime, not an editor. It does not read or write workspaces,
does not own consent UI, does not persist data, and does not mutate glTF
documents. The Exo `exo-gltf` plugin is the first consumer.

The generator payload, parameter model and source reference are specified in the
canonical [TENON_generator extension specification](TENON_generator.md).

## 2. Motivation

- Reuse the generator runtime from any web app without each app bundling
  three.js, an exporter, a sandbox and a validator.
- Centralize the runtime profile, ABI and output validation.
- Avoid re-creating an iframe and re-importing the runtime for every parameter
  change.
- Keep untrusted generator code out of the embedder's origin.
- Preserve the security model: source is fetched and hash-verified by
  the trusted embedder; execution is opaque-origin with no storage or parent DOM
  access; CDN modules load over HTTPS from the supplied import map; output is
  validated before use.

## 3. Scope

### 3.1 In scope (v1)

- A static, client-side host app served from a dedicated HTTPS origin.
- Invisible iframe embedding with `sandbox="allow-scripts"` and a
  self-sandboxing CSP response header.
- A versioned protocol over a private `MessageChannel`.
- Session lifecycle: create, run, cancel, dispose.
- One runtime profile: three.js `0.180.0` with the TENON v1 ABI, loaded from
  the generator's CDN import map.
- Source text + SHA-256 from the embedder; the host re-verifies.
- GLB output with validation and metadata.
- A client SDK / Web Component that hides iframe and protocol details.
- Self-hosted deployment of the same static build.
- Exo `exo-gltf` integration as a consumer.

### 3.2 Out of scope (v1)

- A host-side library registry, source rewriting or local runtime fallback.
- Persistent storage, accounts, cookies, quotas.
- A visible editor/playground UI in embedded mode. A separate debug playground
  MAY exist.
- General geometry formats or non-three.js generators.
- Applying generated results to a document; the host returns data only.
- Workspace access, file reads/writes, Exo SDK use.
- A public registry of generators (considered later).
- Resident execution realms (considered later).
- Mobile-specific support; desktop browsers are the target.

### 3.3 Deployment caveat

The reference host in this repository is a static browser application.
Server-side and headless-browser execution are allowed by the generator
contract, but this repository does not ship a runner for them: an operator MAY
run the same source, runtime profile and output validation in such an
environment.

That deployment does not inherit the browser CSP/sandbox guarantees in §7. The
operator MUST supply equivalent process, network and resource isolation, and
MUST validate output before use. The protocol in §9 and the iframe topology in
§5.3 are browser-specific; a server-side/headless runner may reuse the generator
contract and validator without claiming host compatibility.

The host returns data only. Consumers decide whether to preview, apply, batch or
persist the result; the host does not own that lifecycle.

## 4. Terminology

| Term | Meaning |
|---|---|
| Embedder | The trusted web app that creates the iframe and owns consent. |
| Host / broker | The trusted static app served from the dedicated origin. |
| Execution realm | A nested opaque-origin iframe that imports and runs generator code. |
| Session | A host-side object holding one generator descriptor and its runtime profile; can run many times. |
| Run | One invocation of the generator with a values object, producing one GLB. |
| Runtime profile | An advertised library and ABI profile, e.g. `three@0.180.0` + `tenon-generator-v1`. |
| Import map | The authoritative `generator.imports` fragment supplied by the embedder; keys map specifiers to absolute HTTPS CDN URLs. |
| Source | The generator ESM text, plus its SHA-256 and optional URL/origin metadata. |
| Values | A parameter object containing only string, finite number or boolean values. |
| Result | A validated GLB plus stats, warnings and metadata. |

## 5. System context

### 5.1 Actors

- **Embedder app** (e.g. `exo-gltf`): owns the user, consent, source
  acquisition, and use of the result.
- **Host**: trusted runtime broker; validates protocol/source/output; owns
  execution isolation.
- **Execution realm**: untrusted; runs the generator; has no storage or parent
  DOM access. Its network is limited to HTTPS module loads and optional fetches.
- **CDN module origin** (e.g. jsDelivr): serves the `three`/`three/addons/`
  modules named by the session import map. It is outside the host's trust
  boundary and outside the host's control.
- **Generator author**: supplies source, metadata and the import map; not
  trusted by the host or the CDN.

### 5.2 Trust boundaries

```text
Trusted embedder
  |  MessageChannel (protocol)
  v
Trusted host (dedicated origin)
  |  postMessage / nested iframe
  v
Untrusted execution realm (opaque origin, HTTPS CDN modules, no storage)
```

- The embedder trusts the host origin to behave correctly and to validate
  output.
- The host does not trust the generator source or the embedder's values.
- The execution realm trusts nothing and receives only source/entry/values.
- The host never executes generator source in its own realm.

### 5.3 Deployment topology

```text
https://<host-origin>/v1/embed.html              host document (CSP sandbox)
https://<host-origin>/v1/execution.html          execution realm document
https://<host-origin>/v1/execution-bootstrap.js  classic import-map bootstrap
https://<host-origin>/v1/execution-main.js       execution entry (fixed name)
https://<host-origin>/v1/assets/...              immutable host JS/CSS
https://<cdn-origin>/...                          generator.imports CDN modules
```

- The host origin MUST be dedicated to the host; it MUST NOT share an origin
  with the embedder, the Exo plugin, or unrelated apps.
- A path on a shared origin is not sufficient isolation.
- The host build contains no three.js runtime files. Each session supplies the
  CDN origins it needs through `generator.imports`; the embedder SHOULD show
  those origins in consent.
- Self-hosted deployments use the same layout under their own origin.
- This is the reference browser topology. A server-side or headless-browser
  deployment is outside this layout and must supply equivalent isolation
  (§3.3).

## 6. Architecture

### 6.1 Components

- **Handshake/transport**: private `MessagePort`; protocol validation; request
  IDs.
- **Session manager**: creates/disposes sessions; enforces one active run per
  session; idle expiry.
- **Source verifier**: UTF-8 re-encoding, size, SHA-256; no fetching.
- **Execution supervisor**: creates a fresh execution realm per run; sends
  source/entry/values; enforces timeouts; destroys the realm on completion,
  cancel, timeout or error.
- **Import-map loader**: validates the session import map, forwards it to the
  execution realm before module resolution, and reports the advertised runtime
  profile/revision. It ships no runtime files and merges no defaults.
- **Output validator**: parses GLB container/JSON; rejects external URIs,
  unsupported extensions, animations, extras, TENON recursion, oversized
  structures; computes stats.
- **Result channel**: transfers the GLB `ArrayBuffer` and metadata.

### 6.2 Execution model

- The host document is warm and long-lived for a session.
- Each run MUST execute in a fresh nested iframe with an opaque origin. The host
  MUST destroy that iframe after the run.
- The realm document MUST install an import map built from the session
  descriptor before the first module resolution, then import the generator from
  its blob module URL.
- The host MUST NOT reuse a realm across runs in v1. This prevents generator
  globals, module state, timers, import maps and memory from leaking into later
  runs.
- A future `resident` mode MAY be added for trusted/hash-pinned generators; it
  is not v1.
- Cancellation and timeout MUST destroy the execution realm; JavaScript in a
  realm cannot be interrupted reliably.

### 6.3 Why a nested realm?

- The host origin may contain host code and static assets. Generator code must
  not share that origin.
- The embedder may forget to sandbox the host iframe. The host's own CSP
  `sandbox` header protects it; the nested realm is a second layer.
- Sandbox flags propagate to nested frames, so the execution realm cannot escape
  the host's sandbox.

## 7. Security and isolation

### 7.1 Opaque-origin execution

- The execution realm iframe MUST be created with `sandbox="allow-scripts"`.
- It MUST NOT include `allow-same-origin`.
- It MUST NOT include `allow-forms`, `allow-popups`, `allow-top-navigation`,
  `allow-downloads`, `allow-modals`, `allow-pointer-lock`,
  `allow-presentation`, or `allow-storage-access-by-user-activation`.
- The host document itself MUST be served with a CSP `sandbox allow-scripts`
  response header so it is opaque even if the embedder omits the `sandbox`
  attribute.
- The effective sandbox flags are the union of the CSP and iframe flags; an
  embedder MUST NOT be able to relax the host's CSP sandbox.
- The GitHub Pages deployment profile in §10.5 MAY omit the CSP `sandbox`
  header because Pages cannot send response headers. It MUST set
  `sandbox="allow-scripts"` on the embedder iframe, and the host MUST ignore
  top-level `host-init`. This profile does not claim response-header
  self-sandboxing, dedicated-origin isolation or `frame-ancestors` allowlisting.

### 7.2 Storage denial

The execution realm MUST NOT have access to:

- `localStorage`, `sessionStorage`
- `indexedDB`
- `document.cookie`
- CacheStorage / `caches`
- service workers
- `SharedWorker`
- the embedder's or host's `BroadcastChannel` channels
- the parent/top DOM or storage

The host MUST NOT grant `allow-same-origin` to obtain storage. The host MUST be
stateless: in-memory state and HTTP cache only.

### 7.3 Network denial

The host document and the execution realm MUST serve strict CSPs. The host CSP
MUST allow the nested execution realm, while the execution realm denies further
frames.

Host document (`/v1/embed.html`):

```text
default-src 'none';
script-src 'self' blob:;
img-src 'none';
style-src 'none';
connect-src 'none';
frame-src 'self' blob:;
worker-src 'none';
base-uri 'none';
form-action 'none';
object-src 'none';
media-src 'none';
font-src 'none';
sandbox allow-scripts;
frame-ancestors *;
```

Execution realm (`/v1/execution.html`):

```text
default-src 'none';
script-src 'self' blob: https: 'unsafe-inline';
img-src blob: data:;
style-src 'none';
connect-src https: blob:;
frame-src 'none';
worker-src 'none';
base-uri 'none';
form-action 'none';
object-src 'none';
media-src 'none';
font-src 'none';
sandbox allow-scripts;
```

- The execution-realm CSP MUST allow HTTPS module scripts from the supplied
  CDN origins and `blob:` for the generator source module. It MUST allow the
  inline import map, which is built from the descriptor at run time; v1 uses
  `'unsafe-inline'` for that map because static hosting cannot issue a per-run
  nonce. The map is inserted before the first module resolution.
- The execution realm MAY fetch HTTPS URLs (`connect-src https: blob:`) because CDN
  modules are executable code and can already exfiltrate over module requests.
  It also allows `blob:` so GLTFExporter can read in-memory embedded textures.
  This is a deliberate, documented tradeoff (D-18); the opaque sandbox, storage
  denial and output validation remain the security boundary.
- The host MUST NOT fetch generator source or CDN modules in v1. CDN requests
  go directly from the opaque execution realm to the import-map origins.
- The host MUST NOT load a runtime from a local catalog and MUST NOT merge
  defaults into the supplied map.
- The execution realm MUST NOT access storage, cookies, the parent DOM, HTTP
  URLs, workers, nested frames or forms.
- Sandbox is the storage/DOM boundary. The CSP narrows network and code loading
  but is not claimed to make CDN code trusted.

### 7.4 Dedicated origin

- The host MUST be served from a dedicated origin, e.g.
  `https://generator.example`.
- It MUST NOT be served from a path on the embedder's origin or on a shared
  multi-app origin such as `mode777.github.io`.
- The host SHOULD NOT set cookies, use authentication, or store user data.
- `localStorage` is per-origin, not per-path; a path is not an isolation
  boundary.

### 7.5 Consent

- The host MUST NOT execute a generator on load.
- The host MUST require an explicit `createSession`/`run` message from the
  embedder.
- The embedder owns the user consent UI. It SHOULD show source kind/origin,
  SHA-256, runtime, license, provenance and the CDN origins from
  `generator.imports` before the first run.
- The host MUST return session metadata (source hash, runtime, license,
  provenance, warnings) to help the embedder display consent.
- The host MUST NOT claim that a hash makes a generator trusted; the hash is
  integrity, not trust. It covers the generator source only, not CDN modules.
- The embedder SHOULD warn that CDN modules are unverified, can change over
  time and can exfiltrate source or values over HTTPS.

### 7.6 Resource limits and abuse

- The host MUST enforce source size, output size, values count, import-map
  entries/key/URL lengths and run timeout.
- The host MUST destroy the execution realm on timeout/cancel.
- The host cannot bound CDN module bytes or CDN availability; the load/run
  timeout and realm destruction are the bounds it controls.
- Browser iframes do not provide hard memory or CPU limits; the specification
  MUST document this. Hard limits require process-level isolation, such as a
  server-side sandbox; the browser host does not provide them (§3.3).
- A public any-generator host is a code-execution endpoint. For a beta, the
  operator SHOULD use an embedder allowlist (`frame-ancestors`) or a generator
  registry. Fully public access is a product decision.
- The host SHOULD coalesce runs at the client SDK level (one active run per
  session; latest-wins). Static hosting cannot enforce quotas; quotas require a
  backend and are not part of the static host.

### 7.7 Threat model

| Threat | Mitigation |
|---|---|
| Malicious generator reads host/embedder storage | Opaque origin; no `allow-same-origin`; no storage APIs |
| Malicious generator reads parent DOM | Opaque origin; cross-origin SOP; no parent access |
| Malicious generator exfiltrates data | Opaque origin and no storage/parent DOM; HTTPS network is allowed by design (CDN modules and optional fetch). Consent shows CDN origins; do not send secrets to untrusted generators |
| CDN module is compromised, changes or is unavailable | Treat CDN code as untrusted in the same sandbox; validate output; return a stable `import` error naming the URL; no local fallback |
| Import map points at unsafe or oversized URLs | Require absolute HTTPS values without credentials; bound entries, keys and URL length; reject before execution. No specific keys are hard-coded |
| Generator navigates top / opens popups / downloads | Sandbox without those tokens |
| Generator returns malicious GLB | Output validation; size/structure/URI/extension checks; embedder/SDK limits |
| Compromised host serves malicious code | Dedicated origin; no secrets; versioned static deploy; self-host option; client can pin a version |
| Embedder forgets sandbox | Host self-sandboxes via CSP `sandbox` header |
| Host shares origin with other apps | Dedicated origin requirement |
| Malicious embedder sends huge/malformed messages | Protocol validation; limits; timeout; no host storage |
| Browser extension bypasses sandbox | Out of scope; sandbox is a web-platform boundary, not an extension boundary |

## 8. Generator contract

### 8.1 Source

- Format: `javascript-esm`.
- Format version: `1`.
- Source is a UTF-8 string, at most 2 MiB in UTF-8 bytes.
- The embedder fetches or reads the source, decodes it as strict UTF-8, and
  computes SHA-256 over the exact UTF-8 bytes. The host receives the text and
  the lowercase SHA-256.
- The host MUST re-encode the text as UTF-8, verify the byte size, and verify
  the SHA-256 before execution. A text whose re-encoding does not reproduce the
  declared hash MUST be rejected.
- A URL is metadata for consent/display; the host MUST NOT fetch it in v1.
- Inline source and URL source are both supported as metadata; the text is
  authoritative.
- Source MUST be imported via a fresh blob module URL per run; it MUST NOT be
  interpolated into HTML. The host MUST revoke the blob URL after the run.

### 8.2 Runtime profile

- Reference profile: `three@0.180.0`, revision `180`, ABI
  `tenon-generator-v1`.
- The generator declares `runtime: {name: "three", version: "0.x.y"}`. The
  import map supplies the matching module URL; the host does not ship runtime
  files (D-05).
- The host MUST accept a well-formed `three` `0.x.y` version, derive the
  session revision from that version, and report it in
  `sessionReady`/`result`. The `ready.runtimes` list is the reference profile,
  not an exclusive allowlist; `features.importMapRuntimes` advertises this.
- The host MUST reject a non-`three` name or malformed version with a stable
  `runtime-unsupported` error before execution.
- The runtime profile is selected by the session; it is not chosen by the
  generator at runtime.
- The host advertises the reference profile but does not ship its files.
- Future ABI profiles are additive; the host advertises them in `ready`.

### 8.3 ABI

- The generator module exports the entry function by name (`entry`) or as
  `default`.
- The function receives one data object (null prototype) of scalar values and
  returns a three.js `Object3D` or a Promise of one.
- The return MUST NOT be a `Scene`.
- The object MUST NOT contain `ShaderMaterial`/`RawShaderMaterial`.
- The object MUST NOT contain animations.
- The object MUST NOT contain `extras`.
- The object MUST NOT contain `TENON_generator` (no recursion).
- The object MUST NOT reference external URIs.
- The host MUST clear `userData` on every object before export.
- The exported GLB MUST contain exactly one root node under the scene; the
  client preview expects one root.
- The exporter uses binary GLB, `trs: true`, `onlyVisible: false`,
  `includeCustomExtensions: false`, `maxTextureSize: 2048`.
- Generators SHOULD NOT create renderers or GPU resources; the host does not
  provide a rendering surface.
- The ABI is three.js-specific in v1. A renderer-agnostic ABI is out of scope.

### 8.4 Imports and libraries

- `generator.imports` is required for `javascript-esm` generators and is the
  authoritative HTML Import Maps `imports` fragment. The host MUST NOT merge
  local defaults into it and MUST NOT fall back to a vendored runtime.
- The map MUST be non-empty. No specific keys are required: the map is
  generator-owned and may use any library names or versions.
- Every key MUST be a non-empty bare specifier or specifier prefix of at most
  256 characters. Every value MUST be an absolute `https://` URL of at most
  2048 characters with no URL credentials. The map is limited to 32 entries.
- A key ending in `/` MUST map to a URL ending in `/`.
- The host MUST reject `http:`, relative, `data:`, `blob:`, `javascript:`,
  credentialed, empty-key/empty-value and oversized maps before execution.
- The map is passed to the fresh execution realm and installed before the first
  module resolution. Every bare specifier used by the generator or the host
  exporter MUST resolve through the supplied map; the host serves no
  `/runtimes/` copy and adds no defaults.
- The host's GLTF exporter is bundled host code; its bare `three` import is
  resolved by the same map. A map without `three` is accepted at session
  creation, but the run then fails with the stable `import` error naming
  `three`.
- The generator MUST NOT use relative or absolute-path imports, `import.meta`,
  dynamic `import()`, `eval` or `new Function`.
- Additional bare specifiers MAY be declared and load from their supplied HTTPS
  URLs. A generator that needs a library not in its map MUST bundle it into its
  source; the source hash covers the bundle.
- The host MUST NOT fetch, rewrite or proxy generator source or CDN modules
  beyond source size/SHA-256 verification.
- CDN modules are unverified: they can change over time, can differ from the
  generator source hash, and can exfiltrate source/values over HTTPS. The host
  MUST NOT claim otherwise, and the embedder SHOULD show the CDN origins in
  consent.
- If a module fails to load, the host MUST return the stable `import` error and
  name the failed specifier or URL. The supplier is responsible for CDN
  integrity/availability; there is no local fallback.

### 8.5 Output

- Output format: GLB (`model/gltf-binary`), glTF 2.0.
- Maximum GLB size: 8 MiB.
- The host MUST validate before returning:
  - GLB container and JSON chunk
  - JSON chunk size
  - `asset.version === "2.0"`
  - one buffer at most; the buffer MUST be the GLB BIN chunk, not a URI
  - no external buffer/image URIs; image `data:` URIs MAY be accepted only with
    PNG, JPEG, WebP or KTX2 MIME types, never SVG/HTML
  - supported extensions only; the v1 allowlist is core glTF 2.0 plus
    `KHR_materials_unlit`; no `TENON_generator`
  - no animations
  - no `extras`
  - node/mesh/primitive/triangle/material/texture/image/accessor limits
  - a valid scene
  - bounded JSON depth and no prototype-polluting keys
- The host MUST return `stats`, `warnings`, `extensionsUsed`,
  `extensionsRequired`, `runtimeRevision`, `sourceSha256`, and
  `outputSha256`.
- The host MUST NOT return HTML, JavaScript, SVG or arbitrary files. Only
  validated GLB.
- The embedder/SDK SHOULD enforce its own output limit and validate before
  parsing (defense in depth).

### 8.6 Limits

| Limit | v1 default |
|---|---|
| Source bytes | 2 MiB |
| GLB bytes | 8 MiB |
| Values entries | 256 |
| Value types | string, finite number, boolean |
| Import-map entries | 32 |
| Import-map key characters | 256 |
| Import-map URL characters | 2048 |
| Load timeout | 5 s |
| Run timeout | 12 s |
| Session idle timeout | 5 min (host may choose) |
| Active runs per session | 1 |
| Execution realm reuse | none (fresh per run) |
| JSON chunk | 2 MiB |
| Nodes | 20,000 |
| Meshes | 2,000 |
| Primitives | 10,000 |
| Triangles | 2,000,000 |
| Materials | 1,000 |
| Textures | 64 |
| Images | 64 |
| Accessors | 50,000 |

The host MAY enforce stricter limits; it MUST report its limits in `ready`.

## 9. Protocol

### 9.1 Transport

- The embedder creates the host iframe and waits for `load`.
- The embedder creates a `MessageChannel` and transfers `port2` to the host with
  an initial `host-init` message.
- The host MUST verify `event.source === window.parent` for `host-init`.
- The host MUST refuse `host-init` when `window.parent === window` unless a
  debug mode is explicitly enabled.
- The host MUST accept `host-init` only once.
- The embedder MAY use `*` as `targetOrigin` for `host-init`; the private port is
  the security boundary. If the host is not opaque, the embedder SHOULD use the
  host origin.
- The host MAY check `event.origin` against an embedder allowlist for
  `host-init`, but it MUST still verify `event.source === window.parent` and use
  the private port. Do not rely on origin alone.
- All subsequent messages use the private port. `window.postMessage` is not used
  for run traffic.
- The host MUST ignore messages from other sources/ports.
- The host MUST validate every message shape and reject unknown/malformed
  messages with a stable error.
- The protocol MUST use request IDs; results MUST echo the request/run ID.
- GLB buffers MUST be transferred, not copied. Source text is structured-cloned,
  not transferred; the embedder may reuse it.
- The handshake SHOULD include a nonce; the host MUST echo it in `ready`.

### 9.2 Handshake

```text
embedder -> host (window.postMessage, port2 transfer)
  { type: "host-init", protocol: 1, nonce: string }

host -> embedder (port)
  { type: "ready", protocol: 1, nonce: string, hostVersion, runtimes: [...],
    limits, features, runtimeError?: string }
```

- `ready` MUST include the host build version, protocol version, runtime
  profiles, limits and feature flags. An advertised runtime profile carries no
  local-file claim, and the list is the reference profile rather than an
  exclusive allowlist; `features.importMapRuntimes` indicates that sessions may
  select another `three` `0.x.y` version through their import map.
- If the host cannot load its runtime, it MUST still report `ready` with
  `runtimeError` or return a structured error.
- The embedder MUST time out the handshake and remove the iframe on failure.

### 9.3 Messages

| Direction | Type | Purpose |
|---|---|---|
| embedder -> host | `host-init` | Initial port transfer |
| host -> embedder | `ready` | Protocol/runtime/limits |
| embedder -> host | `createSession` | Create a session with source/runtime/metadata |
| host -> embedder | `sessionReady` | Session accepted; runtime revision/warnings |
| embedder -> host | `run` | Run with values |
| host -> embedder | `progress` | Optional phase update |
| host -> embedder | `result` | GLB + stats or error |
| embedder -> host | `cancel` | Cancel a run; destroy realm |
| embedder -> host | `dispose` | Dispose session |
| host -> embedder | `disposed` | Session disposed |
| host -> embedder | `error` | Protocol/session/host error |
| host -> embedder | `sessionExpired` | Idle timeout; client must recreate |

`createSession` fields:

```text
{
  type: "createSession",
  requestId: string,
  generator: {
    format: "javascript-esm",
    formatVersion: 1,
    entry: string,
    source: {
      text: string,
      sha256: string,
      kind: "inline" | "url",
      url?: string,
      origin?: string
    },
    runtime: { name: "three", version: "0.180.0" },
    imports: {
      "three": "https://cdn.example/three@0.180.0/build/three.module.js",
      "three/addons/": "https://cdn.example/three@0.180.0/examples/jsm/"
    },
    license?: { name, url?, notice?, spdx? },
    provenance?: { assetId?, title?, url?, metadata? },
    metadata?: object
  },
  options?: {
    isolation?: "fresh",     // v1 only
    idleTimeoutMs?: number
  }
}
```

`run` fields:

```text
{
  type: "run",
  sessionId: string,
  runId: string,
  values: Array<[string, string | number | boolean]>
}
```

`result` fields:

```text
{
  type: "result",
  runId: string,
  ok: true,
  glb: ArrayBuffer,
  stats: { nodes, meshes, primitives, triangles, materials, textures, images },
  extensionsUsed: string[],
  extensionsRequired: string[],
  warnings: string[],
  runtimeRevision: string,
  sourceSha256: string,
  outputSha256: string
}
```

or

```text
{ type: "result", runId, ok: false, error: { code, message, retryable } }
```

Values rules:

- Keys MUST match `^[A-Za-z_][A-Za-z0-9_.-]*$`, be at most 128 characters, and
  be unique.
- Values MUST be strings, finite numbers or booleans. No null, arrays, objects
  or `undefined`.
- The host MUST build the generator input object with a null prototype.
- Metadata strings MUST be bounded and rendered as text, never HTML.

### 9.4 Session lifecycle

```text
created -> ready -> running -> ready -> ... -> disposed
                    |
                    +-> run error (result ok:false; session returns to ready)
                    +-> expired (idle)
```

- `createSession` verifies source/runtime and returns `sessionReady`; it does
  not execute the generator.
- `sessionReady` MUST echo the accepted source SHA-256 and runtime profile, and
  SHOULD echo license/provenance for consent display.
- A session holds source text/hash, entry, runtime profile, import map and
  metadata in memory.
- `run` creates a fresh execution realm, installs the session import map,
  imports the module, calls the entry, exports/validates GLB, destroys the
  realm, returns `result`.
- One active run per session. A second `run` while busy MUST return `busy`; the
  client SDK SHOULD coalesce to latest values.
- `cancel` destroys the active realm and returns `cancelled`. A cancel for an
  unknown/completed run is a no-op.
- `dispose` destroys any active realm and clears source/metadata; idempotent.
- Idle sessions expire; the host sends `sessionExpired`; the client must
  recreate.
- A session ID is opaque and MUST NOT be reused after disposal.

### 9.5 Error taxonomy

| Code | Meaning |
|---|---|
| `protocol` | Malformed/unknown message |
| `protocol-unsupported` | Unsupported protocol major |
| `host-load` | Host iframe failed to load |
| `host-ready-timeout` | Handshake timeout |
| `session-unknown` | Unknown session ID |
| `session-expired` | Idle timeout |
| `session-disposed` | Session already disposed |
| `busy` | Run already active |
| `cancelled` | Run cancelled |
| `timeout` | Run exceeded its time limit |
| `source-missing` | No source text |
| `source-size` | Source exceeds limit |
| `source-hash` | SHA-256 mismatch |
| `runtime-unsupported` | Runtime profile unavailable |
| `runtime-load` | Execution realm or its host entry failed to load |
| `import` | Generator or CDN module failed to import; the message names the failed specifier/URL |
| `entry-missing` | Entry export missing/not a function |
| `generator` | Generator threw |
| `abi-output` | Returned value is not an Object3D |
| `abi-scene` | Returned a Scene |
| `material` | Unsupported ShaderMaterial |
| `export` | GLTFExporter failed |
| `output-size` | GLB exceeds limit |
| `output-invalid` | Invalid GLB/JSON |
| `output-uri` | External URI |
| `output-extension` | Unsupported extension |
| `output-animations` | Animations present |
| `output-extras` | Extras present |
| `output-structure` | Structure limit exceeded |
| `internal` | Host bug/unexpected failure |

Errors MUST be stable, documented, and safe to display. They MUST NOT include
host paths, stack traces with secrets, or raw source.

### 9.6 Versioning

- Protocol major: `1`. A host MUST reject an unsupported major.
- Minor additions are backward-compatible; clients MUST ignore unknown optional
  fields. This revision makes `generator.imports` required for
  `javascript-esm`, so hosts and clients that implement it must be updated
  together.
- ABI: `tenon-generator-v1`.
- Output: glTF 2.0 GLB.
- Runtime profiles are versioned independently.
- The host URL SHOULD be versioned (`/v1/`); assets are immutable and
  content-hashed.
- The host MUST report its build version and runtime revisions.

## 10. Hosting and deployment

### 10.1 Static hosting

- The v1 reference deployment is a static site and requires no server-side
  execution. A server-side or headless deployment is an operator-supplied
  option under §3.3; this repository does not ship one.
- The host MUST be served over HTTPS.
- A deployment that claims dedicated-origin isolation MUST serve the host from
  a dedicated origin. The GitHub Pages deployment profile (§10.5) documents
  that it does not provide that boundary.
- The build contains no three.js runtime assets. Generators require HTTPS
  access to the CDN origins in their `generator.imports` map; an operator MAY
  document an allowed CDN set, but the host MUST NOT add a local fallback.
- A deployment that claims response-header self-sandboxing or
  `frame-ancestors` MUST use a platform that supports those headers. The GitHub
  Pages deployment profile in §10.5 uses meta CSP plus the embedder iframe
  sandbox instead.
- A public deployment MAY use the GitHub Pages profile in §10.5.
- A self-hosted build MUST be possible from the same source.

### 10.2 Required headers

Host document:

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' blob:; img-src 'none'; style-src 'none'; connect-src 'none'; frame-src 'self' blob:; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; media-src 'none'; font-src 'none'; frame-ancestors *
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
```

Execution realm:

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' blob: https: 'unsafe-inline'; img-src blob: data:; style-src 'none'; connect-src https: blob:; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; media-src 'none'; font-src 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

- `frame-ancestors *` for a public host; an allowlist for a beta.
- The execution-realm CSP is deliberately wider than the host CSP:
  `script-src` allows HTTPS CDN modules, `blob:` for the generator source and
  `'unsafe-inline'` for the per-session import map. `connect-src https: blob:`
  allows generator fetches and in-memory texture reads. The opaque sandbox,
  storage denial and output validation remain the boundary; see §7.3 and D-18.
- `sandbox` and `frame-ancestors` are header-only; they are ignored in
  `<meta>`.
- The execution entry and its shared chunks SHOULD send
  `Access-Control-Allow-Origin: *` so module imports work from the opaque
  origin. CDN responses are controlled by the CDN and MUST support CORS for
  module loading.
- Host assets SHOULD send `Cross-Origin-Resource-Policy: cross-origin` if COEP
  is used by an embedder.

### 10.3 Caching and versions

- HTML: `no-cache` or short cache.
- Host assets under `assets/`: immutable, content-hashed, long cache.
- `v1/execution-main.js` has a fixed name for the classic bootstrap and MUST be
  served `no-cache`; `v1/execution-bootstrap.js` is no-cache as well.
- No service worker in embedded mode.
- Versioned paths (`/v1/`).
- A deployment MUST NOT change behavior under a pinned version path.
- The host SHOULD publish a build manifest/hash.

### 10.4 Privacy and observability

- The host MUST NOT log, persist or transmit generator source, values, GLB or
  metadata.
- The host MUST NOT use third-party analytics in the execution path.
- If aggregate metrics are collected, they MUST NOT include source/values.
- The host SHOULD document what the static host/CDN logs (IP, URL, referrer).
- The host SHOULD disclose that the execution realm requests CDN modules
  directly, so the CDN origin sees the user's IP, module URLs (including addon
  paths) and that CDN code can exfiltrate source/values over HTTPS.
- The host SHOULD provide a privacy policy and terms for public use.

### 10.5 GitHub Pages deployment profile

GitHub Pages cannot send response headers and project Pages share the
`*.github.io` origin. The GitHub Pages deployment MUST satisfy all of the
following:

- The host and execution documents carry meta CSPs equivalent to §7.3, except
  `sandbox` and `frame-ancestors`, which meta CSP cannot enforce.
- The embedder sets `sandbox="allow-scripts"` (the SDK does this) and the host
  ignores `host-init` when `window.parent === window`.
- The deployment documents that it does not provide a dedicated origin,
  `frame-ancestors` allowlisting or response-header self-sandboxing.
- The execution realm's meta CSP allows HTTPS CDN scripts and `connect-src
  https:` and denies storage-dependent workers and nested frames; the sandbox
  attribute supplies the storage/DOM boundary. The deployment has no local
  runtime and uses the same CDN import-map path.
- The deployment explains the CDN tradeoff and does not claim that the
  available meta CSP and iframe sandbox replace the header-capable profile.

Deployments that require response-header self-sandboxing MUST use §§10.1-10.2
headers and a dedicated origin. The GitHub Pages profile is implemented by
`.github/workflows/pages.yml` and `deploy/pages/index.html`.

## 11. Client SDK

- The public API is a small client SDK or `<tenon-generator>` Web Component, not
  raw `postMessage`.
- The SDK MUST:
  - create/remove the iframe,
  - set `sandbox="allow-scripts"`,
  - transfer the `MessagePort`,
  - perform the handshake with timeouts and nonce validation,
  - expose `createSession`, `run`, `cancel`, `dispose`,
  - coalesce runs to latest values,
  - transfer GLB buffers,
  - reject pending runs on dispose/iframe removal,
  - map host errors to typed errors,
  - expose consent metadata (source hash, runtime, license, provenance),
  - expose and validate the required `generator.imports` map and make its CDN
    origins available for consent display,
  - document CSP/`frame-src` requirements.
- The SDK SHOULD support a configurable `src` so the host can be self-hosted.
- The SDK SHOULD provide a debug mode that keeps the iframe visible/logs
  protocol events without exposing source/values by default.
- The SDK MUST NOT fetch source itself unless explicitly asked; source
  acquisition stays the embedder's responsibility.

## 12. Exo integration (first consumer)

- `exo-gltf` consumes the SDK from a versioned package or vendored build.
- The plugin keeps its consent UI; it discloses the host origin and that
  generator source/values are sent to it.
- The plugin discloses the CDN origins from `generator.imports` and that CDN
  modules are unverified and can change or exfiltrate data.
- The plugin fetches/verifies source as today (D-17) and sends text/hash plus
  the generator import map to the host.
- The plugin applies `parameters.presets` to the dependent controls when a
  preset selector changes before sending values; sending stale explicit colour
  values can override a `colorway` preset.
- The plugin validates output again before preview or apply; previews remain
  transient and application is an explicit consumer action (D-19, D-34).
- Sessions are scoped to the open generator panel; dispose on close/file
  change/disposal.
- The plugin respects the 20-handler-frame limit: no persistent host/execution
  iframe per open file.
- The plugin's manifest permissions/glob do not change.
- If the host is unavailable, the plugin shows a clear error and keeps the baked
  preview.
- A local/self-hosted host build MAY remain a fallback.
- Changing D-17's hosting/source-acquisition clauses requires a new decision
  entry in `exo-gltf` before implementation.

## 13. Self-hosted deployment

- The same static build MUST be deployable under any HTTPS origin.
- Configuration: base path, allowed embedder origins, limits, branding and an
  optional CDN-origin allowlist.
- Self-hosting MUST NOT require a backend for v1.
- The build MUST include a README/deployment guide with required headers and
  CORS. It contains no runtime catalog; the static host and CDN must be
  reachable over HTTPS.
- A self-hosted host is the recommended option for sensitive source/values, but
  CDN execution still sends module requests to the CDN origins in the import
  map. For air-gapped use, supply local HTTPS module URLs that satisfy the same
  import-map contract; the host does not add a local fallback.

## 14. Acceptance criteria (v1)

1. A sample embedder loads the host cross-origin, completes the handshake,
   creates a session, runs the synthetic box generator, receives a valid GLB,
   and previews it. It can also load a GLB URL with a `TENON_generator`
   extension, verify the embedded/fetched source, build controls from its
   parameter schema, apply `parameters.presets` when a preset selector changes
   and rebuild it.
2. The same session runs at least 10 different value sets without reloading the
   host; each run uses a fresh execution realm.
3. A source hash mismatch is rejected before execution.
4. A non-`three` or malformed runtime is rejected before execution. Other
   well-formed `three` `0.x.y` versions are accepted when the import map
   supplies them.
5. A generator that attempts `localStorage`, `document.cookie`, `indexedDB`,
   `parent.document`, `top.location`, `window.open`, an HTTP request, `eval` or
   a Worker fails or is blocked; no host/embedder storage is read or written.
   HTTPS CDN module loading and optional HTTPS `fetch` are allowed by design.
6. A generator that returns a Scene, ShaderMaterial, animation, extras,
   external URI, TENON recursion or an oversized GLB is rejected with a stable
   error.
7. A hung generator is cancelled/timed out; the execution realm is destroyed;
   the session can run again.
8. The host remains opaque when the embedder omits `sandbox` (CSP `sandbox`
   header works).
9. The host works in an embedder with a strict `frame-src` that allows only the
   host origin; it fails clearly when the host origin is not allowed.
10. No request is made to `/runtimes/`; every `three` and `three/addons/`
    module request goes to the CDN URLs in the supplied import map. The host
    makes no source or library fetches.
11. Memory is stable over 20 consecutive runs (no unbounded growth).
12. The self-hosted build works under a different origin and base path.
13. Chrome, Firefox and Safari desktop pass the isolation and protocol tests;
    mobile is best-effort.
14. Documentation covers embedding, CSP, headers, protocol, errors, limits,
    import maps and self-hosting.
15. A generator importing `three/addons/geometries/ConvexGeometry.js` resolves
    `ConvexGeometry` and its `math/ConvexHull.js` dependency from the supplied
    CDN and returns a validated GLB.
16. Import maps with non-HTTPS, relative, `data:`, `blob:`, `javascript:`,
    credentialed, empty or oversized entries are rejected before execution.
    No specific keys are required.

Criteria 8 and 9 describe the header-capable profile. The GitHub Pages
deployment profile in §10.5 does not claim them; it relies on the embedder
iframe sandbox and meta CSPs instead.

## 15. Roadmap

| Milestone | Outcome |
|---|---|
| M0 — Specification and spike | This spec; cross-origin sandbox/CSP/`MessageChannel` spike; measurements |
| M1 — Extract runtime | Shared runtime/validator/protocol packages; local iframe; `exo-gltf` consumes |
| M2 — Host broker | Session manager, execution supervisor, SDK; sample embedder |
| M3 — Hosted beta | Dedicated origin, headers, allowlist, security review, docs |
| M4 — Public/self-host | Public access or registry, self-host guide, playground |

M0 is this repository. M1 can start in `exo-gltf` or a shared package repo; M2+
live here.

### 15.1 M0 spike checklist

The spike must answer these before implementation:

- Does `crypto.subtle.digest` work in an opaque, self-sandboxed host document?
- Does CSP `'self'` match the host's module assets under an opaque origin?
- Do module imports and dynamically installed import maps work with
  `Origin: null`, CDN HTTPS URLs and `Access-Control-Allow-Origin: *`?
- Does a CSP `sandbox` response header remain effective when the iframe has no
  `sandbox` attribute, and when the iframe has `allow-same-origin`?
- Does `MessageChannel` + `ArrayBuffer` transfer work across the opaque host and
  nested execution realm?
- How long is cold vs. warm host/session startup, and how much memory does a
  session use over 20 runs?
- Do `localStorage`, cookies, IndexedDB, CacheStorage, service workers,
  `SharedWorker`, `parent.document`, `top.location`, popups and downloads fail
  as expected?
- Does a malicious generator's `fetch`, `import()`, `img`, `form` and
  `sendBeacon` get blocked by CSP?
- Does the host work in Chrome, Firefox and Safari desktop?
- Does a hidden/offscreen iframe get throttled in a way that affects generation?

### 15.2 M0 outcome (2026-11-30)

The harness and raw results are in [`spikes/m0/`](spikes/m0/), with the full
report in [`spikes/m0/report.md`](spikes/m0/report.md).

- Chromium `131.0.6778.264` passed the digest, CSP `'self'`, CSP-sandbox union,
  `MessageChannel`/`ArrayBuffer`, storage-denial and network-denial checks.
  Host ready was 21-38 ms; warm runs had an 89.2 ms median; host JS heap grew
  43,857 bytes over 20 runs; hidden iframes showed no material throttling.
- M0 found that the literal execution CSP blocked a static inline import map
  and fixed it with a build-time hash. That finding was for the earlier local
  runtime. The CDN import-map change supersedes it: the execution realm now
  installs a per-session map dynamically and uses `'unsafe-inline'` in
  `script-src`; the static hash and local runtime are removed.
- Firefox and WebKit were not available in the M0 environment. Chromium passed;
  cross-browser verification remains a v1 acceptance risk for the acceptance
  suite and hosted beta.

The result is **GO** for implementation. The import-map hash amendment is
superseded by D-05/D-18.

## 16. Open questions

1. Is the host a public any-generator service or a curated/allowlisted runtime?
   This changes abuse/security/ops.
2. Who are the first external consumers besides `exo-gltf`? Do they need a Web
   Component, an npm package, or both?
3. Which runtime versions must be supported, and for how long? Exact `0.180.0`
   only in v1? Which CDNs and optional integrity policy (e.g. SRI or a
   self-hosted CDN) should a production operator require?
4. Is a resident execution realm needed for performance, or is warm broker +
   fresh realm enough?
5. Should the host understand the full TENON payload/schema, or remain a thin
   `javascript-esm` runtime with TENON parsing in the client?
6. Which glTF extensions are allowed in output, and which decoders must
   consumers have?
7. Which hosting provider/domain? Who operates it and owns the privacy
   policy/terms?
8. Is a public generator registry/signing model desirable?
9. Is a visible playground needed for generator authors?
10. Should `exo-gltf` keep a local fallback or always use the host?

## 17. Decision log

| ID | Decision | Status |
|---|---|---|
| D-01 | Reference host is a static, client-side app; server-side/headless execution is an operator-supplied option, not a v1 exclusion | Proposed |
| D-02 | Dedicated origin, not a path on a shared origin | Proposed |
| D-03 | Opaque-origin execution; `sandbox="allow-scripts"`; CSP `sandbox allow-scripts`; no `allow-same-origin` | Proposed |
| D-04 | Embedder fetches/verifies source; host accepts text + SHA-256 and re-verifies; no host-side fetch | Proposed |
| D-05 | Embedder-supplied CDN import map is required and authoritative; the host validates it, ships no three.js runtime and has no local fallback | Proposed |
| D-06 | GLB output; no custom serialization in v1 | Proposed |
| D-07 | Warm broker + fresh execution realm per run; resident mode deferred | Proposed |
| D-08 | Client SDK/Web Component is the public API; iframe is implementation | Proposed |
| D-09 | No storage or DOM access in the execution realm; HTTPS network is allowed for CDN modules and optional generator fetch | Proposed |
| D-10 | Response-header self-sandboxing requires a header-capable host on a dedicated origin; the GitHub Pages deployment uses meta CSP plus the embedder iframe sandbox | Proposed |
| D-11 | Host returns data only; no document/workspace writes | Proposed |
| D-12 | Host validates output; client/SDK enforces its own limits too | Proposed |
| D-13 | Public beta may use embedder allowlist/registry before fully public | Proposed |
| D-14 | Superseded by D-05/D-18: the static local-runtime import map and its build-time CSP hash are removed | Superseded |
| D-15 | TypeScript npm workspace; `@tenon/protocol`, `@tenon/output-validator` and `@tenon/sdk`; tsc for libraries, Vite for browser apps | Proposed |
| D-16 | v1 output allowlist is core glTF 2.0 plus `KHR_materials_unlit`; other extensions are rejected | Proposed |
| D-17 | GitHub Pages deployment profile: meta CSP plus embedder iframe sandbox; no dedicated-origin/header/allowlist claims | Proposed |
| D-18 | CDN modules are unverified and may change or exfiltrate; the execution CSP allows HTTPS scripts, `blob:` source modules and `'unsafe-inline'` for the dynamic import map, while the opaque sandbox remains the boundary | Proposed |
| D-19 | The generator import map selects the three runtime version; the host accepts any well-formed `three` `0.x.y` version, derives/reports its revision, and treats `ready.runtimes` as the reference profile rather than an allowlist | Proposed |

D-14 was accepted for the M0 implementation on 2026-11-30. D-15 was accepted
for stage 02 and D-16 for stage 04 on 2026-11-30. D-17 was accepted for the
GitHub Pages deployment on 2026-11-30. They remain Proposed until the host
implementation lands.

D-01 was amended on 2026-12-03: server-side and headless-browser execution are
a deployment caveat (§3.3), not a scope exclusion.

D-05, D-09, D-14 and D-15 were amended on 2026-12-04 for the CDN import-map
change; D-14 is superseded and D-18 records the execution-CSP tradeoff.

D-17 was reworded on 2026-12-04: the GitHub Pages deployment is a supported
deployment profile with its documented header/origin limitations. D-19 was
added on 2026-12-04 for generator-selected three runtime versions.

## 18. References

- `exo-gltf` decision register D-17/D-19 and D-34: local sandbox, pinned
  runtime profile and CDN import map, host-owned source, preview/apply output.
- `exo-gltf` `plugin/public/tenon-sandbox.html`, `tenon-sandbox.js`.
- `exo-gltf` `plugin/src/tenon-sandbox.ts`, `tenon-source.ts`,
  `tenon-output.ts`.
- `tenon` `docs/technical-decisions.md` generator model.
- [TENON_generator extension specification](TENON_generator.md) and
  [JSON schema](TENON_generator.schema.json).
- `exo-polyfork` exporter:
  <https://github.com/mode777/exo-polyfork/blob/main/plugin/src/tenon.ts>.
- HTML Standard: iframe sandboxing and import maps.
- [TENON_generator import resolution](TENON_generator.md#import-resolution).
- CSP: `sandbox`, `frame-ancestors`.
- MDN: `<iframe>` sandbox, `Content-Security-Policy: sandbox`.
