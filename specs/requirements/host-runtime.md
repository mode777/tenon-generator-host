# Host runtime requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `HOST-STATIC` — Ships as a static, client-side application; server-side/headless execution is operator-supplied.
  Rationale: Embedders need a public runtime without a trusted backend, static hosting enables self-hosting, and a server-side/headless runner is not part of the v1 deliverable (`SPEC.md` §§3.3, 10.1).
  The host shall be a static, client-side web application served over HTTPS.
  Fit: A production build can be served without server-side execution and the sample embedder completes a run (`SPEC.md` §14.1).

- `HOST-DEDICATED-ORIGIN` — Uses its own origin, not a path on a shared origin.
  Rationale: Origin-scoped storage and the same-origin policy only isolate the host when the origin is dedicated (`SPEC.md` §§5.3, 7.4).
  The host shall be served from a dedicated origin that it does not share with the embedder or unrelated applications.
  Fit: A review confirms a distinct origin, and the self-hosted build works under its own origin (`SPEC.md` §14.12).

- `HOST-SELF-SANDBOX` — Remains opaque even when the embedder omits `sandbox`.
  Rationale: An embedder mistake must not give generator code access to the host origin (`SPEC.md` §6.3).
  The host shall send a CSP `sandbox allow-scripts` response header and shall not grant `allow-same-origin`.
  Fit: The host remains opaque and execution is still blocked from storage when the iframe has no `sandbox` attribute (`SPEC.md` §14.8).

- `HOST-SESSION` — Creates a session without executing the generator.
  Rationale: The embedder owns consent and must be able to show metadata before the first run (`SPEC.md` §7.5).
  When the embedder sends `createSession`, the host shall verify source and runtime, store the descriptor in memory and return `sessionReady` metadata without executing the generator.
  Fit: `sessionReady` echoes the accepted source hash and runtime, and no execution occurs before `run` (`SPEC.md` §9.4).

- `HOST-FRESH-REALM` — Runs every invocation in a fresh nested realm.
  Rationale: Reusing a realm would let generator globals, module state, timers, import maps and memory leak into later runs (`SPEC.md` §6.2).
  The host shall execute every `run` in a fresh nested opaque-origin iframe, install the session import map before the first module resolution and destroy that iframe after completion, cancellation, timeout or error.
  Fit: Ten value sets in one session each use a new realm, resolve modules from the CDN and return a valid GLB (`SPEC.md` §14.2).

- `HOST-SOURCE-VERIFY` — Verifies source integrity before execution.
  Rationale: The embedder fetches and verifies source; the host must not trust the text or fetch the URL (`SPEC.md` §8.1; D-04).
  The host shall re-encode the received source as UTF-8, enforce the 2 MiB limit and verify the declared SHA-256 before execution, and shall not fetch the source URL.
  Fit: A source hash mismatch is rejected before execution (`SPEC.md` §14.3).

- `HOST-RUNTIME-PIN` — Uses the declared three.js version from the import map.
  Rationale: The map is generator-owned, so a generator may choose another compatible three.js `0.x.y` version (`SPEC.md` §8.2; D-05).
  The host shall accept a well-formed `three` `0.x.y` version, derive and report its revision, reject a non-`three` name or malformed version before execution, and advertise the reference profile without shipping local runtime files.
  Fit: A non-`three` or malformed runtime is rejected with a stable error; a `three@0.181.0` generator runs and reports revision `181` (`SPEC.md` §14.4).

- `HOST-IMPORTS` — Applies the generated import map before module resolution.
  Rationale: The generator's `three` and `three/addons/` modules must come from the CDN URLs the embedder supplied (`SPEC.md` §§8.4, 9.3; D-05).
  The host shall require `generator.imports` for `javascript-esm`, store it with the session and pass it to the fresh execution realm before the first module resolution.
  Fit: A generator importing `three/addons/geometries/ConvexGeometry.js` resolves it and its `ConvexHull.js` dependency from the CDN and runs (`SPEC.md` §14.15).

- `HOST-IMPORTS-VALIDATE` — Rejects unsafe import maps.
  Rationale: An import map is executable module resolution and must not admit non-HTTPS, relative, credentialed or oversized targets (`SPEC.md` §§7.7, 8.4).
  The host shall require a non-empty map with absolute `https://` values without credentials, bounded keys/values and a bounded entry count, and shall reject the session before execution when any check fails. It shall not require or hard-code specific specifier keys; the map is generator-owned.
  Fit: `http:`, relative, `data:`, `blob:`, `javascript:`, credentialed, empty and oversized maps return `protocol`; maps without `three` or `three/addons/` are accepted, and a missing required specifier fails at module load (`SPEC.md` §14.16).

- `HOST-CDN-IMPORT-ERROR` — Names failed module loads.
  Rationale: Without a local fallback, embedders need to identify a CDN or specifier failure (`SPEC.md` §§8.4, 9.5).
  If a runtime, addon or generator module fails to load, then the host shall return the stable `import` error and name the failed specifier or URL.
  Fit: An unresolvable addon returns `import` and names its CDN URL (`SPEC.md` §14.15).

- `HOST-CANCEL-TIMEOUT` — Terminates runs that exceed their budget or are cancelled.
  Rationale: JavaScript in a realm cannot be interrupted reliably, so the realm must be destroyed (`SPEC.md` §6.2).
  If a run exceeds its time limit or is cancelled, then the host shall destroy the execution realm, return `cancelled` or `timeout` and return the session to ready.
  Fit: A hung generator is terminated and the same session can run again (`SPEC.md` §14.7).

- `HOST-STATELESS` — Persists no user or generator data.
  Rationale: The host is a runtime, not a data controller; storage would add privacy and exfiltration risk (`SPEC.md` §§7.2, 10.4).
  The host shall not persist source, values, GLB, metadata, cookies or CDN module bytes and shall use only in-memory state and HTTP cache.
  Fit: Storage and network inspection after runs shows no source, values, GLB or metadata persisted by the host; CDN requests come directly from the execution realm (`SPEC.md` §§10.4, 14.10).

- `HOST-MEMORY-STABLE` — Does not accumulate memory across runs.
  Rationale: Long-lived embedder panels run many generations in one session (`SPEC.md` §12).
  The host shall keep memory stable across at least 20 consecutive runs in one session.
  Fit: A 20-run measurement shows no unbounded growth (`SPEC.md` §14.11).
