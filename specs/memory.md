# Project memory

Recurring, project-wide lessons only. Not a session log.

- In a sandboxed (opaque-origin) execution realm, a dynamic `import()` from a
  classic bootstrap runs as a CORS-cross-origin script and resolves relative
  URLs against `about:blank`. Build the execution entry URL with
  `new URL(entry, document.currentScript.src)` before importing it. Evidence:
  `apps/host/public/v1/execution-bootstrap.js`, CDN import-map e2e.
- The host's GLTF exporter is bundled host code; only the bare `three` import is
  external so the generator's import map supplies the shared runtime instance.
  Do not externalize `three/addons/*` in the host build or load the exporter
  from the generator's map. Evidence: `apps/host/vite.config.ts`,
  `apps/host/src/execution/main.ts`, execution e2e `noAddons` case.
- The host document is opaque and CSP-connect-denied; it cannot fetch its own
  runtime manifest or source. Use bundled/imported runtime constants, not
  `fetch`. Evidence: `apps/host/src/host/main.ts`, `SPEC.md` §7.3.
- In a sandboxed execution realm, `window.open` can return a `WindowProxy` even when the popup is blocked. Test popup denial with browser popup events, not the return value. Evidence: `apps/sample-embedder/test/acceptance.mjs`.
- GitHub Pages cannot set `sandbox` or `frame-ancestors` headers. The §10.5 GitHub Pages deployment uses meta CSP plus the embedder iframe sandbox; do not claim dedicated-origin or response-header isolation there. Evidence: `.github/workflows/pages.yml`, `SPEC.md` §10.5.
