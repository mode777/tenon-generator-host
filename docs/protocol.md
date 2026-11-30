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

Errors never include host paths, secrets, stack traces or raw source. `TenonError` exposes the code and retryable flag.

## Versioning

Protocol major is `1`. Hosts reject an unsupported major with `protocol-unsupported`. Unknown optional fields are ignored. Host paths are versioned and assets are content-hashed.

## Output

Successful results contain the transferred GLB, stats, `extensionsUsed`, `extensionsRequired`, warnings, runtime revision, source SHA-256 and output SHA-256. v1 allows core glTF 2.0 plus `KHR_materials_unlit`; other extensions, animations, extras, external URIs and TENON recursion are rejected.
