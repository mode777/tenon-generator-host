# Multi-stage change: host-v1

Status: synced
Created: 2026-11-30

## 1. Proposal

Implement the v1 TENON Generator Host specified in `SPEC.md`: a static, dedicated-origin browser runtime that executes `TENON_generator` ESM modules in an opaque-origin sandbox and returns validated GLB output through a versioned `MessageChannel` protocol.

The repository is currently specification-only, and `AGENTS.md` forbids host implementation until the M0 spike answers the open security and browser questions in `SPEC.md` §15.1. The feature therefore starts with M0, then builds the protocol/runtime packages, execution realm, output validator, host broker, client SDK, sample embedder, acceptance suite and self-hostable deployment in dependency order.

## 2. Goals & Non-Goals

- Goals:
  - Answer every M0 question with a checked-in harness, measurements and a go/no-go report.
  - Build a static host that satisfies `SPEC.md` §§6-10 and acceptance criteria 1-14.
  - Keep generator execution opaque-origin, network-denied, storage-denied and fresh per run.
  - Provide a typed client SDK, a sample cross-origin embedder and a self-hostable production build.
  - Verify protocol, isolation, validation, cancellation, memory stability and cross-browser behaviour with automated tests.
- Non-goals:
  - Changing the `exo-gltf` plugin in this repository; its integration is a follow-up in `mode777/exo-gltf`.
  - Deploying, publishing or operating a public host.
  - Server-side/headless execution, a public generator registry, resident realms or hard CPU/memory isolation.
  - Changing the canonical `TENON_generator` extension specification, schema or example.
  - A visible editor/playground in embedded mode; the sample embedder is a test/acceptance surface only.

## Decisions

- **M0 before production code** — `AGENTS.md` and `SPEC.md` §15.1 require the spike to answer the security/compatibility questions first. If a core assumption fails, stop and propose a specification change; do not paper over it.
- **Stack: TypeScript + Vite + npm workspaces + Vitest + Playwright** — Node 24.22.1 and npm 11.12.1 are available; pnpm is not installed. Playwright 1.65.1 is available and covers Chromium, Firefox and WebKit. Exact versions are pinned in stage 02.
- **Layout: `apps/` and `packages/`** — `apps/host` (static host pages and broker), `apps/sample-embedder`, `packages/protocol`, `packages/output-validator`, `packages/runtime-three`, `packages/sdk`, `packages/test-generators`, `spikes/m0`, `tools/` and `docs/`.
- **Static, provider-neutral host** — no backend and no deployment in this feature. The build must run under any HTTPS origin/base path with configurable response headers; deployment examples are documentation, not an operated service.
- **SDK shape** — a typed TypeScript SDK plus a thin `<tenon-generator>` Web Component wrapper. The SDK is the public API; raw `postMessage` is not.
- **Conservative output allowlist** — stage 04 starts with core glTF 2.0 only and adds extensions only with a documented consumer requirement. Any extension allowlist change is a decision in that stage, not an implicit default.
- **Fresh realm per run** — v1 has no resident mode. The 20-run memory and fresh-realm checks are acceptance tests, not stretch goals.
- **Execution CSP hash** — the execution realm authorizes its inline import map with a build-time SHA-256; `script-src 'self' blob:` alone blocks it. The hash must be regenerated when the import map changes (`SPEC.md` §7.3, D-14; `spikes/m0/report.md`).
- **Approval gate** — this roadmap stays `draft` until the user approves it. After approval it becomes `ready`, and only stage 01 is detailed and implemented; later stages are detailed one at a time after their dependencies sync.

## Roadmap

- [x] 01-m0-spike: Answer every M0 question with a checked-in harness, measurements and a go/no-go report for the specified isolation model. — depends on: none
- [x] 02-workspace-protocol-runtime: Establish the npm workspace, TypeScript/Vite/Vitest/Playwright tooling, protocol package and pinned three.js `0.180.0` runtime catalog with passing build/test commands. — depends on: 01
- [x] 03-execution-realm: Run a blob-imported generator against the pinned runtime in a sandboxed execution document, call its entry and return a GLB or stable error. — depends on: 02
- [x] 04-output-validator: Validate GLB container/JSON/content limits, reject unsafe output and compute stats/hashes from fixtures. — depends on: 02
- [x] 05-host-broker: Provide the static host document with handshake, sessions, source verification, fresh-realm supervision, timeouts/cancel/dispose and validated result transfer. — depends on: 02, 03, 04
- [x] 06-client-sdk: Provide the typed SDK and Web Component with iframe/port lifecycle, run coalescing, consent metadata, typed errors, configurable `src` and cleanup. — depends on: 05
- [x] 07-acceptance-suite: Add the sample cross-origin embedder and automated acceptance tests for `SPEC.md` §14 AC1-AC11 and AC13 where the environment permits. — depends on: 06
- [x] 08-deployment-docs: Produce the self-hostable static build, required-header configuration, base-path/origin support, build manifest and embedding/protocol/error/limits/self-host documentation. — depends on: 07

Feature acceptance: `SPEC.md` §14 criteria 1-14. AC13's Safari coverage is best-effort through Playwright WebKit plus a documented real-Safari manual check; AC12 and AC14 are completed by stage 08. Each stage carries its own acceptance evidence and is synced before the next dependent stage is detailed.

**Final status:** all eight stages are synced and the folder is archived under `changes/archive/`.

## Approval

- [x] Approve the roadmap, stage split and decisions; move `Status` from `draft` to `ready`.
- [x] After approval, detail and implement only `01-m0-spike`.
- [x] Approve the execution-CSP import-map hash amendment before syncing stage 01.
