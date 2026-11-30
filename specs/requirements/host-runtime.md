# Host runtime requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `HOST-STATIC` — Runs as a static, client-side application with no server-side execution.
  Rationale: Embedders need a public runtime without a trusted backend, and static hosting enables self-hosting (`SPEC.md` §10.1).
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
  Rationale: Reusing a realm would let generator globals, module state, timers and memory leak into later runs (`SPEC.md` §6.2).
  The host shall execute every `run` in a fresh nested opaque-origin iframe and shall destroy that iframe after completion, cancellation, timeout or error.
  Fit: Ten value sets in one session each use a new realm and return a valid GLB (`SPEC.md` §14.2).

- `HOST-SOURCE-VERIFY` — Verifies source integrity before execution.
  Rationale: The embedder fetches and verifies source; the host must not trust the text or fetch the URL (`SPEC.md` §8.1; D-04).
  The host shall re-encode the received source as UTF-8, enforce the 2 MiB limit and verify the declared SHA-256 before execution, and shall not fetch the source URL.
  Fit: A source hash mismatch is rejected before execution (`SPEC.md` §14.3).

- `HOST-RUNTIME-PIN` — Uses only advertised runtime profiles.
  Rationale: A generator must not silently run against an incompatible runtime (`SPEC.md` §8.2; `TENON_generator.md` §Generator).
  The host shall accept only the runtime profiles it advertises and shall reject an unsupported runtime before execution.
  Fit: An unsupported runtime is rejected with a stable error before execution (`SPEC.md` §14.4).

- `HOST-CANCEL-TIMEOUT` — Terminates runs that exceed their budget or are cancelled.
  Rationale: JavaScript in a realm cannot be interrupted reliably, so the realm must be destroyed (`SPEC.md` §6.2).
  If a run exceeds its time limit or is cancelled, then the host shall destroy the execution realm, return `cancelled` or `timeout` and return the session to ready.
  Fit: A hung generator is terminated and the same session can run again (`SPEC.md` §14.7).

- `HOST-STATELESS` — Persists no user or generator data.
  Rationale: The host is a runtime, not a data controller; storage would add privacy and exfiltration risk (`SPEC.md` §§7.2, 10.4).
  The host shall not persist source, values, GLB, metadata or cookies and shall use only in-memory state and HTTP cache.
  Fit: Storage and network inspection after runs shows no source, values, GLB or metadata persisted or sent to a third party (`SPEC.md` §14.10).

- `HOST-MEMORY-STABLE` — Does not accumulate memory across runs.
  Rationale: Long-lived embedder panels run many generations in one session (`SPEC.md` §12).
  The host shall keep memory stable across at least 20 consecutive runs in one session.
  Fit: A 20-run measurement shows no unbounded growth (`SPEC.md` §14.11).
