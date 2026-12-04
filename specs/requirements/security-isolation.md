# Security and isolation requirements

**Status:** specification only; none of these requirements is implemented yet (`SPEC.md`).

## Requirements

- `ISO-OPAQUE-REALM` — Executes generator code only in an opaque origin.
  Rationale: Generator source is untrusted and must not share the host or embedder origin (`SPEC.md` §5.2).
  The host shall create the execution realm with `sandbox="allow-scripts"` only and shall not include `allow-same-origin`, `allow-forms`, `allow-popups`, `allow-top-navigation`, `allow-downloads`, `allow-modals`, `allow-pointer-lock`, `allow-presentation` or storage-access tokens.
  Fit: A generator cannot reach the parent DOM, storage, popups, downloads or top navigation (`SPEC.md` §14.5).

- `ISO-NO-STORAGE` — Denies storage and parent-state access to the execution realm.
  Rationale: Storage is a persistence and exfiltration path across sessions and origins (`SPEC.md` §7.2).
  The execution realm shall have no access to `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, CacheStorage, service workers, `SharedWorker`, host/embedder `BroadcastChannel` channels or parent/top DOM and storage.
  Fit: A generator that attempts each API fails or is blocked, and no host or embedder storage is read or written (`SPEC.md` §14.5).

- `ISO-NO-NETWORK` — Limits execution-realm network egress to the import map.
  Rationale: CDN modules require HTTPS network access, but the realm must not gain general browsing, HTTP, storage or DOM access (`SPEC.md` §§7.3, 8.4; D-05, D-18).
  The execution realm shall load module scripts only from the validated import-map HTTPS URLs and `blob:` generator source, may fetch HTTPS URLs, and shall be blocked from HTTP, storage, parent DOM, workers, nested frames and forms; the host shall serve the CSPs in `SPEC.md` §7.3.
  Fit: CDN module requests succeed, no `/runtimes/` request is made, and HTTP fetch/import, storage and DOM probes are blocked (`SPEC.md` §§14.5, 14.10).

- `ISO-CONSENT` — Requires explicit embedder action and returns consent metadata.
  Rationale: The embedder owns the user relationship; the host cannot infer consent (`SPEC.md` §7.5).
  The host shall not execute a generator on load and shall require an explicit `createSession` or `run`; it shall return source hash, runtime, licence, provenance and warnings, and shall not claim that the hash makes the source trusted. The embedder should show the CDN origins from `generator.imports`.
  Fit: Loading the host alone executes nothing, `sessionReady`/`result` expose the metadata needed by the embedder's consent UI, and the sample shows the CDN origins (`SPEC.md` §§9.4, 14.15).

- `ISO-CDN-TRADEOFF` — Discloses unverified CDN modules.
  Rationale: CDN modules are not covered by the source hash and can change or exfiltrate data over HTTPS (`SPEC.md` §§7.3, 8.4; D-18).
  The host, SDK and documentation shall state that CDN modules are unverified, that `connect-src https: blob:` is deliberate (blob is for in-memory textures), and that the opaque sandbox, storage denial and output validation remain the boundary; consent should show the CDN origins and warn against secrets.
  Fit: Documentation, README and consent metadata disclose the tradeoff and do not describe a source hash as trust (`SPEC.md` §§7.5, 8.4, 14.14).

- `ISO-HASH-INTEGRITY` — Treats SHA-256 as integrity, not trust.
  Rationale: A valid hash only proves the text matches; it says nothing about the author's intent (`SPEC.md` §7.5).
  The host and SDK shall describe and use the source hash as an integrity check only and shall not present it as a trust or reputation signal.
  Fit: Documentation and consent metadata do not label a verified hash as trusted (`SPEC.md` §§7.5, 11).

- `ISO-ABUSE-CONTROL` — Supports deployment controls for a code-execution endpoint.
  Rationale: A public any-generator host executes arbitrary code and needs abuse controls before broad exposure (`SPEC.md` §7.6; D-13).
  The deployment should be able to restrict embedding with a `frame-ancestors` allowlist or generator registry, and the client SDK should coalesce runs to one active run per session.
  Fit: A beta deployment can enable an allowlist without changing the protocol, and static hosting is not expected to enforce quotas (`SPEC.md` §7.6).

- `ISO-THREAT-MODEL` — Documents the threats and their mitigations.
  Rationale: Implementers need a reviewable mapping from each threat to a control (`SPEC.md` §7.7).
  The specification shall document threats covering storage, parent DOM, HTTPS exfiltration, unsafe import maps, compromised or unavailable CDN modules, navigation, malicious GLB, a compromised host, a missing embedder sandbox, a shared origin, malformed messages and browser extensions.
  Fit: The threat table in `SPEC.md` §7.7 covers each threat and names a mitigation or an explicit exclusion.
