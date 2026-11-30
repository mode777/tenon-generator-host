# Project memory

Recurring, project-wide lessons only. Not a session log.

- When the execution import map changes, regenerate the execution-realm CSP SHA-256 in `SPEC.md` §§7.3 and 10.2 and the response header; `script-src 'self' blob:` alone blocks the inline map. Evidence: `spikes/m0/report.md`, D-14.
- The host document is opaque and CSP-connect-denied; it cannot fetch its own runtime manifest or source. Use bundled/imported runtime constants, not `fetch`. Evidence: `apps/host/src/host/main.ts`, `SPEC.md` §7.3.
- In a sandboxed execution realm, `window.open` can return a `WindowProxy` even when the popup is blocked. Test popup denial with browser popup events, not the return value. Evidence: `apps/sample-embedder/test/acceptance.mjs`.
- GitHub Pages cannot set `sandbox` or `frame-ancestors` headers. Use the §10.5 non-production demo profile (meta CSP plus embedder iframe sandbox) and never deploy the production/beta host there. Evidence: `.github/workflows/pages.yml`, `SPEC.md` §10.5.
