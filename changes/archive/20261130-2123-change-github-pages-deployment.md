# Change: github-pages-deployment

Status: synced
Created: 2026-11-30

## 1. Proposal

Add a GitHub Actions workflow that builds the host and sample embedder for a
project Pages path and deploys them to GitHub Pages. GitHub Pages cannot send
the production response headers, so the change records and implements the
GitHub Pages deployment profile (`SPEC.md` §10.5) using meta CSPs plus the
embedder iframe sandbox.

## 2. Goals & Non-Goals

- Goals:
  - One workflow that builds, uploads and deploys the host + sample to Pages.
  - Correct project Pages base path for host, sample, runtime and landing page.
  - Meta CSPs on host, execution and sample documents so the deployment still
    applies the execution restrictions and blocks unsupported workers/frames.
  - Relative sample-to-host URL so the same build works under the Pages path.
  - Documented header/origin limitations and no dedicated-origin/header claims.
- Non-Goals:
  - Replacing the production/beta header-capable profile.
  - Claiming dedicated-origin or response-header isolation on Pages.
  - A custom-domain or provider-specific Pages configuration.
  
## 3. Added / Changed / Removed Requirements

### Added
- `SPEC.md` §10.5 — GitHub Pages deployment profile.
- `SPEC.md` D-17 — meta CSP + embedder sandbox with documented header/origin limitations.

### Changed
- `SPEC.md` §7.1 and §10.1 now distinguish the header-capable profile from
  the GitHub Pages deployment.
- `AGENTS.md` keeps the dedicated-origin rule for production/beta and records
  the Pages exception.

### Removed
- None.

## 4. Architecture Changes

- `.github/workflows/pages.yml` builds packages, host and sample with the
  `configure-pages` base path, assembles `_site/`, uploads the artifact and
  deploys with `actions/deploy-pages`.
- Host and execution HTML carry meta CSPs; `sandbox` and `frame-ancestors` are
  omitted because meta CSP cannot enforce them.
- Sample Vite supports `TENON_BASE`, `TENON_OUT_DIR` and
  `VITE_TENON_HOST_URL`; production sample builds exclude test pages.
- `deploy/pages/index.html` is the landing/deployment notice.

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Header-dependent controls silently disappear on Pages | Explicit §10.5 profile, deployment notice and README/docs; the header-capable profile remains available. |
| Meta CSP blocks runtime imports | Pages-layout simulation with no CSP headers completed a real run. |
| Base path breaks sample/host URLs | Workflow derives the base path; sample uses `../v1/embed.html`; host uses Vite `BASE_URL`; relative import map. |
| Test pages ship to Pages | Sample production build excludes test pages; `build:test` opts in. |
| Workflow deploys unintended files | `_site` is assembled explicitly from host/sample production builds plus the landing page. |
| Pages enabled with the wrong source | Docs require **Source: GitHub Actions**. |

## 6. Acceptance Criteria & Validation

- [x] AC1 `WORKFLOW`: The workflow builds with the Pages base path, assembles host/sample/landing, uploads and deploys — validate: `watch .github/workflows/pages.yml`; local equivalent build.
- [x] AC2 `META-CSP`: Host/execution/sample meta CSPs are present; execution includes the import-map hash — validate: built HTML inspection.
- [x] AC3 `PAGES-RUN`: The Pages layout runs with no response headers and returns a valid GLB via meta CSP + iframe sandbox — validate: local Pages simulation.
- [x] AC4 `BASE-PATH`: Host, assets, runtime, sample and source fetch resolve under `/tenon-generator-host/` — validate: simulated Pages page run.
- [x] AC5 `SPEC`: §10.5, D-17 and the header-capable/Pages distinction are recorded — validate: `SPEC.md` review.
- [x] AC6 `GUIDANCE`: README, AGENTS, hosting docs and memory record the limitation — validate: review.
- [x] AC7 `FULL-REGRESSION`: Existing build/unit/typecheck and production header suites still pass — validate: commands below.

## 7. Questions & Decisions

- [x] Q1: Deploy host to Pages or only docs/sample? → Host + sample with explicit §10.5 limitations.
- [x] Q2: How to preserve network denial without headers? → Meta CSP on the execution document.
- [x] Q3: How to preserve the host sandbox? → SDK/embedder `sandbox="allow-scripts"` plus the host top-level guard; no claim of self-sandboxing on Pages.
- [x] Q4: Base path? → `actions/configure-pages` `base_path`; relative import map and `VITE_TENON_HOST_URL`.
- [x] Q5: Landing page? → `deploy/pages/index.html` with the deployment notice and sample link.

## 8. Implementation Plan

- [x] T1 Add meta CSPs and the Pages build variables — files: `apps/host/v1/*.html`, `apps/sample-embedder/index.html`, Vite configs — verify: built HTML.
- [x] T2 Add the Pages workflow and landing page — files: `.github/workflows/pages.yml`, `deploy/pages/index.html` — verify: local workflow-equivalent build.
- [x] T3 Simulate Pages without headers and run the sample — verify: GLB 2,012 bytes, 12 triangles, no page errors.
- [x] T4 Update SPEC/AGENTS/docs/memory — verify: review.
- [x] T5 Run regression commands and archive this change.

## 9. Results

- Workflow-equivalent build for `/tenon-generator-host/` produced host, sample,
  runtime, manifest and landing under `_site`.
- Local Pages simulation (static server with `Access-Control-Allow-Origin: *`,
  **no CSP or frame headers**) loaded the sample in Chromium `131.0.6778.264`,
  completed the host handshake/session/run and returned a 2,012-byte GLB with
  12 triangles and a working preview.
- Built execution HTML contains the import-map hash meta CSP; built host/sample
  HTML contain their meta CSPs.
- The deployment does not provide a dedicated origin, header sandbox or
  `frame-ancestors` allowlist.
