# Protocol

The normative protocol is `SPEC.md` §9. This page is a quick reference for embedders; the SDK implements it.

## Transport

The embedder creates the host iframe, waits for `load`, creates a `MessageChannel`, and transfers `port2` in `host-init`. The host verifies `event.source === window.parent`, accepts one init, and replies `ready` with protocol version, nonce echo, host version, runtimes, limits and features. Run traffic uses only the private port.

## Messages

| Direction | Type | Purpose |
|---|---|---|
| embedder → host | `host-init` | Initial port transfer |
| host → embedder | `ready` | Protocol/runtime/limits |
| embedder → host | `createSession` | Verify/store source and runtime |
| host → embedder | `sessionReady` | Session accepted |
| embedder → host | `run` | Run with scalar pairs |
| host → embedder | `progress` | Optional phase update |
| host → embedder | `result` | GLB and metadata, or error |
| embedder → host | `cancel` | Cancel active run |
| embedder → host | `dispose` | Dispose session |
| host → embedder | `disposed` | Session disposed |
| host → embedder | `error` | Protocol/session/host error |
| host → embedder | `sessionExpired` | Idle timeout |

## Generator descriptor

`createSession.generator` is a `javascript-esm` descriptor. `imports` is
required and is the authoritative import map:

```json
{
  "format": "javascript-esm",
  "formatVersion": 1,
  "entry": "entry",
  "source": { "text": "...", "sha256": "...", "kind": "inline" },
  "runtime": { "name": "three", "version": "0.180.0" },
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/"
  }
}
```

- No specific keys are required. The map is generator-owned and may use any
  library names or versions; the generator and the host exporter resolve their
  bare specifiers through it.
- Every value must be an absolute `https://` URL without credentials.
- The host rejects `http:`, relative, `data:`, `blob:`, `javascript:`,
  credentialed, empty and oversized maps before execution.
- The map is installed before the first module resolution. The host does not
  merge defaults or use a local runtime.

`runtime.version` is the generator's declared three.js version. The host accepts
any well-formed `three` `0.x.y` version and uses the import map for the modules;
`ready.runtimes` is the reference profile, not an exclusive allowlist. A
non-`three` name or malformed version is rejected with `runtime-unsupported`.

## Values

- Keys match `^[A-Za-z_][A-Za-z0-9_.-]*$`, are at most 128 characters and unique.
- Values are strings, finite numbers or booleans.
- The host builds a null-prototype input object.

## Limits (v1 defaults)

| Limit | Default |
|---|---|
| Source bytes | 2 MiB |
| GLB bytes | 8 MiB |
| Values entries | 256 |
| Import-map entries | 32 |
| Import-map key characters | 256 |
| Import-map URL characters | 2048 |
| Load timeout | 5 s |
| Run timeout | 12 s |
| Session idle | 5 min |
| Active runs per session | 1 |
| JSON chunk | 2 MiB |
| Nodes / meshes / primitives | 20,000 / 2,000 / 10,000 |
| Triangles | 2,000,000 |
| Materials / textures / images | 1,000 / 64 / 64 |
| Accessors | 50,000 |

The host reports its effective limits in `ready`; a self-host may use stricter limits.

## Errors

Stable codes include `protocol`, `protocol-unsupported`, `host-load`, `host-ready-timeout`, `session-unknown`, `session-expired`, `session-disposed`, `busy`, `cancelled`, `timeout`, `source-missing`, `source-size`, `source-hash`, `runtime-unsupported`, `runtime-load`, `import`, `entry-missing`, `generator`, `abi-output`, `abi-scene`, `material`, `export`, `output-size`, `output-invalid`, `output-uri`, `output-extension`, `output-animations`, `output-extras`, `output-structure` and `internal`.

`import` covers generator and CDN module-load failures; its message names the
failed specifier or URL. Errors never include host paths, secrets, stack traces
or raw source. `TenonError` exposes the code and retryable flag.

## Versioning

Protocol major is `1`. Hosts reject an unsupported major with `protocol-unsupported`. Unknown optional fields are ignored. `generator.imports` is required for `javascript-esm` in this revision; clients and hosts must be updated together. Host paths are versioned and hashed assets are immutable. `v1/execution-main.js` is fixed-name and served `no-cache`.

## Output

Successful results contain the transferred GLB, stats, `extensionsUsed`, `extensionsRequired`, warnings, runtime revision, source SHA-256 and output SHA-256. v1 allows core glTF 2.0 plus `KHR_materials_unlit`; other extensions, animations, extras, external URIs and TENON recursion are rejected.
