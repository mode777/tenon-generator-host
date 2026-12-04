# Protocol requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `PROTO-TRANSPORT` — Uses a private port bound to the parent.
  Rationale: The private `MessageChannel` is the security boundary, not `window.postMessage` target origin (`SPEC.md` §9.1).
  The embedder shall create the host iframe and transfer `port2` in `host-init`; the host shall verify `event.source === window.parent`, accept `host-init` once and use only the private port for run traffic.
  Fit: The sample embedder completes the handshake, and messages from other sources or ports are ignored (`SPEC.md` §14.1).

- `PROTO-HANDSHAKE` — Advertises host capability before any session.
  Rationale: The embedder must choose a supported runtime and enforce its own timeout (`SPEC.md` §9.2).
  The host shall reply `ready` with protocol version, nonce echo, host build version, runtime profiles, limits and features, and shall report `runtimeError` if its runtime cannot load. An advertised runtime profile carries no local-file claim.
  Fit: `ready` contains each required field and a host with a broken runtime still reports a structured failure (`SPEC.md` §9.2).

- `PROTO-IMPORTS` — Carries and validates the generator import map.
  Rationale: The import map is part of the generator descriptor and must be present before execution (`SPEC.md` §§8.4, 9.3; D-05).
  The `createSession.generator` message shall require `imports` for `javascript-esm`, with at least `three/addons/` and absolute HTTPS values without credentials, and the host shall reject an unsafe or oversized map before execution. A `three` entry is optional; a generator that imports `three` must declare it.
  Fit: A valid CDN map is accepted and echoed into the session; `http:`, relative, missing-`three/addons/` and oversized maps return `protocol`, while a map without `three` is accepted (`SPEC.md` §§14.15, 14.16).

- `PROTO-MESSAGES` — Validates every message and echoes request IDs.
  Rationale: Malformed or unknown traffic must not reach session or execution logic (`SPEC.md` §9.1).
  The protocol shall use the message set in `SPEC.md` §9.3, and the host shall reject unknown or malformed messages with a stable `protocol` error while echoing the request or run ID where present.
  Fit: Unknown types and malformed fields are rejected without changing session state (`SPEC.md` §§9.1, 9.5).

- `PROTO-VALUES` — Accepts only scalar, safely keyed values.
  Rationale: Values are inserted into the generator input object and must not enable prototype pollution or non-scalar data (`SPEC.md` §9.3).
  The host shall accept values only when keys match `^[A-Za-z_][A-Za-z0-9_.-]*$`, are at most 128 characters and unique, and each value is a string, finite number or boolean; it shall build a null-prototype input object.
  Fit: Invalid keys, duplicate keys, `null`, arrays and objects are rejected before execution (`SPEC.md` §9.3).

- `PROTO-CONCURRENCY` — Enforces one active run per session.
  Rationale: Two concurrent runs in one session would complicate cancellation and realm ownership (`SPEC.md` §9.4).
  The host shall allow one active run per session and return `busy` for a second run; `cancel` for an unknown or completed run shall be a no-op, and `dispose` shall be idempotent.
  Fit: A second run while busy returns `busy`, and repeated dispose/cancel calls leave a consistent state (`SPEC.md` §14.7).

- `PROTO-RESULT` — Transfers the GLB and its provenance.
  Rationale: Copying large buffers wastes memory, and the embedder needs hashes and stats for consent and validation (`SPEC.md` §9.3).
  The host shall transfer the GLB `ArrayBuffer` rather than copy it and shall return `stats`, `warnings`, `extensionsUsed`, `extensionsRequired`, `runtimeRevision`, `sourceSha256` and `outputSha256` on success.
  Fit: The embedder receives a transferred buffer and all metadata fields for a successful run (`SPEC.md` §9.3).

- `PROTO-ERRORS` — Returns stable, safe errors.
  Rationale: Embedders map errors to UI and must not receive host internals or source text (`SPEC.md` §9.5).
  The host shall use the documented error taxonomy and shall not include host paths, secrets, stack traces or raw source in an error. An `import` failure shall name the failed specifier or URL.
  Fit: Every documented failure mode maps to a listed code, an import failure names its module and the message is safe to display (`SPEC.md` §9.5).

- `PROTO-VERSIONING` — Keeps the protocol and assets versioned.
  Rationale: Embedders pin a host version and must detect an incompatible major (`SPEC.md` §9.6).
  The host shall implement protocol major `1`, reject an unsupported major with `protocol-unsupported`, ignore unknown optional fields, serve under a versioned path and keep immutable content-hashed assets.
  Fit: A mismatched major is rejected, and behaviour does not change under a pinned version path (`SPEC.md` §§9.6, 10.3).
