# Technical choices

**Status:** no implementation stack is chosen. The entries below are specification constraints or pinned choices, not implemented technology. Record the chosen stack, repository layout, hosting provider and package boundaries in the decision log before writing code (`AGENTS.md`).

**M0 spike tooling:** Node 24.22.1, Playwright 1.65.1 and three.js 0.180.0 under `spikes/m0/`. This is evidence tooling, not the production stack.

## Stack

- Language/runtime: `TBD` for the host implementation. v1 is a browser, client-side web application; generators are ECMAScript modules using format `javascript-esm`, format version `1` (`SPEC.md` §§3.1, 8.1).
- Frameworks/libraries: `TBD` for the host build. The v1 generator runtime is pinned to three.js `0.180.0`, revision `180`, ABI `tenon-generator-v1` (`SPEC.md` §8.2). Allowed generator imports: `three`, `three/addons/exporters/GLTFExporter.js`, `three/addons/geometries/ConvexGeometry.js`, `three/addons/utils/BufferGeometryUtils.js` (`SPEC.md` §8.4).
- Data/storage: none. The host is stateless and may use in-memory state and HTTP cache only; no cookies, `localStorage`, IndexedDB, CacheStorage or service workers (`SPEC.md` §7.2).
- Infrastructure/platform: static HTTPS site on a dedicated origin with response-header support; GitHub Pages is insufficient; the same build must be self-hostable under another HTTPS origin (`SPEC.md` §§10.1, 13). Hosting provider, domain and operator are `TBD` (`SPEC.md` §16.7).

## Commands

- Install: none — specification only.
- Build: none — specification only.
- Test all: none — specification only.
- Test one: none — specification only.
- Lint/typecheck: none — specification only.
- Run: none — specification only.
- M0 spike: `npm install && npm run m0:prepare && npm run m0` (`spikes/m0/README.md`).

## Conventions

- `SPEC.md` is authoritative for the host; `TENON_generator.md` is authoritative for the extension (`AGENTS.md`).
- Keep the specification and README consistent; update the decision log and affected sections when a decision changes (`AGENTS.md`).
- Keep `TENON_generator.md`, its schema and its example canonical here; consumers reference them (`AGENTS.md`).
- Mark decisions in the decision log as `Proposed` until the user accepts them; do not present proposed decisions as implemented (`AGENTS.md`, `SPEC.md` §17).
- Requirements use stable, non-numeric IDs; planned behaviour stays in `changes/` until implemented and verified (nanospec shared rules, `.opencode/skills/nsx-init/references/rules.md`).
- Include only allowlisted imports; a generator needing another library must bundle it into its source, and the bundle hash covers it (`SPEC.md` §8.4).

## Boundaries

- Always: keep the host on a dedicated origin; keep execution opaque-origin with no storage and no network; validate source and output; preserve the baked mesh as the extension fallback.
- Ask first: implementation, stack/hosting/provider choices, package boundaries, security-model changes, or any change to the deliberate exclusions in `AGENTS.md`.
- Never: add arbitrary library loading, service-side source fetching, browser storage or `allow-same-origin`; treat a source SHA-256 as trust; serve the host from a path on a shared origin; implement before M0 answers the open questions.
